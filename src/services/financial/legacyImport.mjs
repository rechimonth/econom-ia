const PROFILE_COLUMNS = ['name', 'email', 'provincia', 'ciudad', 'barrio', 'integrantesHogar', 'hijos'];
const LEGACY_PROFILE_KEYS = ['name', 'provincia', 'ciudad', 'barrio', 'integrantesHogar', 'hijos', 'sueldoNeto', 'ingresosExtra', 'alquiler', 'expensasServicios', 'vehiculoGasto', 'educacionSalud', 'tarjetaCreditoPromedio', 'gastosFijosTotal', 'gastoSupermercadoMensual'];

export function hasLegacyProfileData(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
  return LEGACY_PROFILE_KEYS.some((key) => {
    const value = profile[key];
    return value !== undefined && value !== null && value !== '' && value !== 0;
  });
}

export function remoteProfileHasUserChanges(row, user) {
  if (!row) return false;
  const defaultName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Usuario';
  const profileData = row.profile_data && typeof row.profile_data === 'object' ? row.profile_data : {};
  return Boolean(
    (row.full_name && row.full_name !== defaultName && row.full_name !== 'Usuario')
    || row.province || row.city || row.neighborhood
    || Number(row.household_members || 1) !== 1
    || Number(row.children || 0) !== 0
    || Object.keys(profileData).length > 0
  );
}

export function toProfilePayload(profile, userId) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) throw new Error('El perfil antiguo no tiene un formato válido.');
  if (typeof userId !== 'string' || !userId.trim()) throw new Error('No se pudo identificar la cuenta autenticada.');
  const safeProfile = { ...profile };
  delete safeProfile.email;
  return {
    user_id: userId,
    full_name: String(safeProfile.name || '').trim().slice(0, 120),
    country: 'Argentina',
    province: String(safeProfile.provincia || '').trim().slice(0, 100),
    city: String(safeProfile.ciudad || '').trim().slice(0, 100),
    neighborhood: String(safeProfile.barrio || '').trim().slice(0, 100),
    household_members: Math.max(1, Math.min(30, Number(safeProfile.integrantesHogar) || 1)),
    children: Math.max(0, Math.min(30, Number(safeProfile.hijos) || 0)),
    profile_data: Object.fromEntries(Object.entries(safeProfile).filter(([key]) => !PROFILE_COLUMNS.includes(key))),
  };
}

function localDateString() {
  const now = new Date();
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
}

export function isValidLegacyIsoDate(value, today = localDateString()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value <= today;
}

export function normalizeFinancialTransaction(transaction, today = localDateString()) {
  if (!transaction || !['income', 'expense'].includes(transaction.type)) {
    throw new Error('El tipo de movimiento no es válido.');
  }
  const description = String(transaction.description || '').trim();
  if (description.length < 2 || description.length > 100) {
    throw new Error('La descripción debe tener entre 2 y 100 caracteres.');
  }
  const amount = Number(transaction.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999999999999.99) {
    throw new Error('El monto ingresado no es válido.');
  }
  const date = String(transaction.date || '');
  if (!isValidLegacyIsoDate(date, today)) {
    throw new Error('La fecha del movimiento no es válida.');
  }
  return {
    type: transaction.type,
    description,
    amount,
    currency: 'ARS',
    category: String(transaction.category || 'General').trim().slice(0, 60) || 'General',
    transaction_date: date,
  };
}

export function normalizeLegacyTicket(ticket, index = 0) {
  const source = ticket && typeof ticket === 'object' && !Array.isArray(ticket) ? ticket : {};
  const items = Array.isArray(source.items) ? source.items.map((item) => ({
    description: String(item?.descripcion || item?.description || item?.nombre || '').trim(),
    quantity: Number(item?.cantidad ?? item?.quantity ?? 1),
    unitPrice: Number(item?.precioUnitario ?? item?.unitPrice ?? item?.unit_price ?? 0),
    lineTotal: Number(item?.total ?? item?.lineTotal ?? item?.line_total ?? 0),
  })) : [];
  const confidenceValue = source.confianzaOCR ?? source.confidence;
  const confidenceNumber = confidenceValue === null || confidenceValue === undefined || confidenceValue === '' ? null : Number(confidenceValue);
  return {
    legacyId: String(source.id ?? 'legacy-ticket-' + index).trim().slice(0, 160),
    merchant: String(source.comercio || source.merchant || 'Comercio no identificado').trim().slice(0, 120),
    merchantType: String(source.tipoComercio || source.merchantType || '').trim().slice(0, 60),
    date: String(source.fecha || source.date || '').trim().slice(0, 10),
    total: Number(source.total),
    currency: 'ARS',
    confidence: Number.isFinite(confidenceNumber) ? Math.max(0, Math.min(100, confidenceNumber)) : null,
    source: 'legacy',
    items,
  };
}

export function isImportableLegacyTicket(ticket, today = localDateString()) {
  if (!ticket || typeof ticket !== 'object' || Array.isArray(ticket)) return false;
  if (typeof ticket.legacyId !== 'string' || ticket.legacyId.length < 1 || ticket.legacyId.length > 160) return false;
  if (typeof ticket.merchant !== 'string' || ticket.merchant.trim().length < 2 || ticket.merchant.length > 120) return false;
  if (!isValidLegacyIsoDate(ticket.date, today)) return false;
  if (!Number.isFinite(Number(ticket.total)) || Number(ticket.total) <= 0 || Number(ticket.total) > 999999999999.99) return false;
  if (!Array.isArray(ticket.items) || ticket.items.length > 100) return false;
  return ticket.items.every((item) => (
    typeof item.description === 'string' && item.description.trim().length >= 2 && item.description.length <= 160
    && Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0
    && Number.isFinite(Number(item.unitPrice)) && Number(item.unitPrice) >= 0
    && Number.isFinite(Number(item.lineTotal)) && Number(item.lineTotal) >= 0
  ));
}
