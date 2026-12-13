import { getSupabaseClient } from '../supabase/client';
import { getRecentTickets } from '../storage';

const LEGACY_TICKET_OWNER_KEY = 'economia_tickets_import_owner';
const LEGACY_TICKET_COMPLETED_KEY = 'economia_tickets_import_completed_owner';
const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;

async function getAuthenticatedUser() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw new Error('Tu sesión no está disponible. Iniciá sesión nuevamente.');
  return { supabase, user: data.user };
}

function toAppTicket(row, items = []) {
  return {
    id: row.id,
    merchant: row.merchant,
    merchantType: row.merchant_type || '',
    date: row.purchase_date,
    total: Number(row.total),
    currency: row.currency || 'ARS',
    confidence: row.ocr_confidence === null ? null : Number(row.ocr_confidence),
    source: row.source,
    rawText: row.ocr_text || '',
    items: items.map((item) => ({
      id: item.id,
      description: item.description,
      quantity: Number(item.quantity),
      unitPrice: Number(item.unit_price),
      lineTotal: Number(item.line_total),
    })),
    createdAt: row.created_at,
  };
}

function validateTicket(ticket) {
  const merchant = String(ticket?.merchant || '').trim();
  const total = Number(ticket?.total);
  const date = String(ticket?.date || '');
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');

  if (merchant.length < 2 || merchant.length > 120) throw new Error('Ingresá el nombre del comercio.');
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00.000Z') : null;
  const isRealDate = parsedDate && Number.isFinite(parsedDate.getTime())
    && parsedDate.toISOString().slice(0, 10) === date;
  if (!isRealDate || date > today) throw new Error('La fecha del ticket no es válida.');
  if (!Number.isFinite(total) || total <= 0 || total > 999999999999.99) throw new Error('El total del ticket no es válido.');

  const items = Array.isArray(ticket.items) ? ticket.items.slice(0, 100).map((item) => {
    const description = String(item?.description || '').trim().slice(0, 160);
    const quantity = Number(item?.quantity || 1);
    const unitPrice = Number(item?.unitPrice ?? item?.unit_price);
    const lineTotal = Number(item?.lineTotal ?? item?.line_total);
    if (!description || !Number.isFinite(quantity) || quantity <= 0
      || !Number.isFinite(unitPrice) || unitPrice < 0
      || !Number.isFinite(lineTotal) || lineTotal < 0) {
      throw new Error('Revisá la descripción, cantidad y precios de los productos.');
    }
    return { description, quantity, unit_price: unitPrice, line_total: lineTotal };
  }) : [];

  return {
    legacy_id: ticket.legacyId ? String(ticket.legacyId).slice(0, 160) : null,
    merchant,
    merchant_type: String(ticket.merchantType || '').slice(0, 60),
    purchase_date: date,
    total,
    currency: /^[A-Z]{3}$/.test(String(ticket.currency || 'ARS').toUpperCase())
      ? String(ticket.currency || 'ARS').toUpperCase()
      : 'ARS',
    ocr_text: '', // Minimize receipt data retention; raw text can include payment or loyalty identifiers.
    ocr_confidence: ticket.confidence !== null && ticket.confidence !== undefined && Number.isFinite(Number(ticket.confidence)) ? Math.max(0, Math.min(100, Number(ticket.confidence))) : null,
    source: ['ocr', 'manual', 'legacy'].includes(ticket.source) ? ticket.source : 'manual',
    items,
  };
}

export async function listFinancialTickets() {
  const { supabase } = await getAuthenticatedUser();
  const { data: rows, error } = await supabase
    .from('tickets')
    .select('id, merchant, merchant_type, purchase_date, total, currency, ocr_text, ocr_confidence, source, created_at')
    .order('purchase_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new Error('No se pudo cargar el historial de tickets.');
  if (!rows?.length) return [];

  const { data: itemRows, error: itemsError } = await supabase
    .from('ticket_items')
    .select('id, ticket_id, description, quantity, unit_price, line_total')
    .in('ticket_id', rows.map((row) => row.id));

  if (itemsError) throw new Error('No se pudieron cargar los productos de tus tickets.');

  const grouped = new Map();
  for (const item of itemRows || []) {
    if (!grouped.has(item.ticket_id)) grouped.set(item.ticket_id, []);
    grouped.get(item.ticket_id).push(item);
  }

  return rows.map((row) => toAppTicket(row, grouped.get(row.id) || []));
}

export async function createFinancialTicket(ticket) {
  const { supabase } = await getAuthenticatedUser();
  const payload = validateTicket(ticket);
  const { items, ...ticketPayload } = payload;

  const { data: ticketId, error } = await supabase.rpc('create_ticket_with_items', {
    p_ticket: ticketPayload,
    p_items: items,
  });

  if (error) {
    if (error.code === '23505') throw new Error('Este ticket ya fue importado a tu cuenta.');
    throw new Error('No se pudo guardar el ticket y sus productos. No se confirmó ningún registro.');
  }

  const records = await listFinancialTickets();
  const saved = records.find((record) => record.id === ticketId);
  if (!saved) throw new Error('El ticket se guardó, pero no pudimos confirmar su lectura. Actualizá el historial.');
  return saved;
}

export async function deleteFinancialTicket(ticketId) {
  const { supabase } = await getAuthenticatedUser();
  const { data, error } = await supabase
    .from('tickets')
    .delete()
    .eq('id', ticketId)
    .select('id')
    .maybeSingle();

  if (error) throw new Error('No se pudo eliminar el ticket.');
  if (!data) throw new Error('El ticket no existe o no tenés permiso para eliminarlo.');
  return data.id;
}

function normalizeLegacyTicket(ticket, index) {
  const items = Array.isArray(ticket?.items) ? ticket.items.map((item) => ({
    description: item.descripcion || item.description || item.nombre || '',
    quantity: Number(item.cantidad ?? item.quantity ?? 1),
    unitPrice: Number(item.precioUnitario ?? item.unitPrice ?? item.unit_price ?? 0),
    lineTotal: Number(item.total ?? item.lineTotal ?? item.line_total ?? 0),
  })) : [];

  return {
    legacyId: String(ticket?.id ?? `legacy-ticket-${index}`),
    merchant: ticket?.comercio || ticket?.merchant || 'Comercio no identificado',
    merchantType: ticket?.tipoComercio || ticket?.merchantType || '',
    date: String(ticket?.fecha || ticket?.date || '').slice(0, 10),
    total: Number(ticket?.total),
    currency: 'ARS',
    confidence: Number(ticket?.confianzaOCR ?? ticket?.confidence),
    source: 'legacy',
    items,
  };
}

export async function getLegacyTicketImportPreview() {
  const { user } = await getAuthenticatedUser();
  const legacyTickets = getRecentTickets();
  let ownerId = null;
  let completedOwnerId = null;
  try {
    ownerId = window.localStorage.getItem(LEGACY_TICKET_OWNER_KEY);
    completedOwnerId = window.localStorage.getItem(LEGACY_TICKET_COMPLETED_KEY);
  } catch {
    // Supabase remains the source of truth.
  }

  const blockedByOtherUser = Boolean(ownerId && ownerId !== user.id);
  const alreadyImported = completedOwnerId === user.id;
  const candidates = Array.isArray(legacyTickets)
    ? legacyTickets.map(normalizeLegacyTicket).filter((ticket) => (
        ticket.legacyId && ticket.merchant.length >= 2 && Number.isFinite(ticket.total)
        && ticket.total > 0 && /^\d{4}-\d{2}-\d{2}$/.test(ticket.date)
      ))
    : [];

  return {
    tickets: blockedByOtherUser || alreadyImported ? [] : candidates,
    blockedByOtherUser,
    alreadyImported,
    invalidCount: Array.isArray(legacyTickets) ? legacyTickets.length - candidates.length : 0,
  };
}

export async function importLegacyFinancialTickets(legacyTickets) {
  if (!Array.isArray(legacyTickets)) throw new Error('No se pudo leer el historial antiguo de tickets.');
  const { user } = await getAuthenticatedUser();
  let ownerId = null;
  try {
    ownerId = window.localStorage.getItem(LEGACY_TICKET_OWNER_KEY);
  } catch {
    // Unique user+legacy_id constraint still prevents duplicate imports.
  }
  if (ownerId && ownerId !== user.id) {
    throw new Error('Los tickets antiguos de este navegador están asociados a otra cuenta. No se importaron.');
  }

  try {
    window.localStorage.setItem(LEGACY_TICKET_OWNER_KEY, user.id);
  } catch {
    // The server-side owner and unique key remain authoritative.
  }

  let imported = 0;
  let skipped = 0;
  for (const ticket of legacyTickets) {
    try {
      await createFinancialTicket(ticket);
      imported += 1;
    } catch (error) {
      if (String(error?.message || '').includes('ya fue importado')) {
        skipped += 1;
        continue;
      }
      throw new Error('La importación se detuvo. Los tickets locales se conservaron y podés reintentar.');
    }
  }

  try {
    window.localStorage.setItem(LEGACY_TICKET_COMPLETED_KEY, user.id);
  } catch {
    // Database uniqueness protects retries.
  }
  return { imported, skipped, total: legacyTickets.length };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.onload = () => resolve(String(reader.result || ''));
    reader.readAsDataURL(file);
  });
}

function getOcrEndpoint() {
  const configured = import.meta.env.VITE_TICKET_OCR_API_URL;
  if (configured) return configured;

  const aiEndpoint = import.meta.env.VITE_AI_API_URL;
  if (aiEndpoint && typeof window !== 'undefined') {
    const url = new URL(aiEndpoint, window.location.origin);
    url.pathname = '/api/tickets/ocr';
    url.search = '';
    url.hash = '';
    return url.toString();
  }

  return '/api/tickets/ocr';
}

export async function scanTicketImage(file) {
  if (!(file instanceof File) || !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Elegí una imagen JPG, PNG o WebP.');
  }
  if (file.size <= 0 || file.size > MAX_RECEIPT_BYTES) {
    throw new Error('La imagen debe pesar menos de 4 MB.');
  }

  const { supabase } = await getAuthenticatedUser();
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session?.access_token) throw new Error('Tu sesión expiró. Iniciá sesión nuevamente.');

  const imageDataUrl = await readFileAsDataUrl(file);
  const response = await fetch(getOcrEndpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${session.access_token}`,
    },
    body: JSON.stringify({ imageDataUrl }),
  });

  let result = null;
  try { result = await response.json(); } catch { result = null; }
  if (!response.ok) throw new Error(result?.message || 'No se pudo procesar la imagen.');

  return {
    merchant: result.merchant || '',
    merchantType: result.merchant_type || '',
    date: result.purchase_date || '',
    total: Number(result.total),
    currency: result.currency || 'ARS',
    confidence: Number(result.confidence) || 0,
    rawText: '',
    source: 'ocr',
    items: Array.isArray(result.items) ? result.items.map((item) => ({
      description: item.description || '',
      quantity: Number(item.quantity) || 1,
      unitPrice: Number(item.unit_price) || 0,
      lineTotal: Number(item.line_total) || 0,
    })) : [],
  };
}
