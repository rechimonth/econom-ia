import { getSupabaseClient } from '../supabase/client';

const PROFILE_COLUMNS = [
  'name',
  'email',
  'provincia',
  'ciudad',
  'barrio',
  'integrantesHogar',
  'hijos',
  'sueldoNeto',
  'ingresosExtra',
  'alquiler',
  'expensasServicios',
  'vehiculoGasto',
  'educacionSalud',
  'tarjetaCreditoPromedio',
  'gastosFijosTotal',
  'gastoSupermercadoMensual',
];

function normalizeProfile(row, user) {
  const stored = row.profile_data && typeof row.profile_data === 'object'
    ? row.profile_data
    : {};

  return {
    ...stored,
    name: row.full_name || stored.name || user.email?.split('@')[0] || 'Usuario',
    email: user.email || '',
    provincia: row.province || stored.provincia || '',
    ciudad: row.city || stored.ciudad || '',
    barrio: row.neighborhood || stored.barrio || '',
    integrantesHogar: Number(row.household_members || stored.integrantesHogar || 1),
    hijos: Number(row.children ?? stored.hijos ?? 0),
  };
}

function toProfilePayload(profile, userId) {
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
    profile_data: Object.fromEntries(
      Object.entries(safeProfile).filter(([key]) => !PROFILE_COLUMNS.includes(key)),
    ),
  };
}

async function getAuthenticatedUser() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getUser();

  if (error || !data?.user) {
    throw new Error('Tu sesión no está disponible. Iniciá sesión nuevamente.');
  }

  return { supabase, user: data.user };
}

export async function getFinancialProfile() {
  const { supabase, user } = await getAuthenticatedUser();
  const { data, error } = await supabase
    .from('profiles')
    .select('user_id, full_name, province, city, neighborhood, household_members, children, profile_data')
    .eq('user_id', user.id)
    .maybeSingle();

  if (error) throw new Error('No se pudo cargar tu perfil financiero.');

  if (data) return normalizeProfile(data, user);

  const initialProfile = toProfilePayload({
    name: user.user_metadata?.full_name || user.email?.split('@')[0] || 'Usuario',
  }, user.id);

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert(initialProfile)
    .select('user_id, full_name, province, city, neighborhood, household_members, children, profile_data')
    .single();

  if (insertError) throw new Error('No se pudo crear tu perfil financiero.');
  return normalizeProfile(created, user);
}

export async function saveFinancialProfile(profile) {
  const { supabase, user } = await getAuthenticatedUser();
  const payload = toProfilePayload(profile, user.id);
  const { data, error } = await supabase
    .from('profiles')
    .upsert(payload, { onConflict: 'user_id' })
    .select('user_id, full_name, province, city, neighborhood, household_members, children, profile_data')
    .single();

  if (error) throw new Error('No se pudo guardar tu perfil. Tus cambios no fueron confirmados.');
  return normalizeProfile(data, user);
}

function toAppTransaction(row) {
  return {
    id: row.id,
    type: row.type,
    description: row.description,
    amount: Number(row.amount),
    currency: row.currency,
    date: row.transaction_date,
    category: row.category,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function validateTransaction(transaction) {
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
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(date) || date > new Date().toLocaleDateString('en-CA')) {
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

export async function listFinancialTransactions() {
  const { supabase } = await getAuthenticatedUser();
  const { data, error } = await supabase
    .from('transactions')
    .select('id, type, description, amount, currency, category, transaction_date, created_at, updated_at')
    .order('transaction_date', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) throw new Error('No se pudieron cargar tus movimientos financieros.');
  return (data || []).map(toAppTransaction);
}

export async function createFinancialTransaction(transaction) {
  const { supabase } = await getAuthenticatedUser();
  const payload = validateTransaction(transaction);
  const { data, error } = await supabase
    .from('transactions')
    .insert(payload)
    .select('id, type, description, amount, currency, category, transaction_date, created_at, updated_at')
    .single();

  if (error) throw new Error('No se pudo guardar el movimiento en tu cuenta.');
  return toAppTransaction(data);
}

export async function updateFinancialTransaction(transactionId, updates) {
  const { supabase } = await getAuthenticatedUser();
  const payload = validateTransaction(updates);
  const { data, error } = await supabase
    .from('transactions')
    .update(payload)
    .eq('id', transactionId)
    .select('id, type, description, amount, currency, category, transaction_date, created_at, updated_at')
    .maybeSingle();

  if (error) throw new Error('No se pudo actualizar el movimiento.');
  if (!data) throw new Error('El movimiento no existe o no tenés permiso para modificarlo.');
  return toAppTransaction(data);
}

export async function deleteFinancialTransaction(transactionId) {
  const { supabase } = await getAuthenticatedUser();
  const { data, error } = await supabase
    .from('transactions')
    .delete()
    .eq('id', transactionId)
    .select('id')
    .maybeSingle();

  if (error) throw new Error('No se pudo eliminar el movimiento.');
  if (!data) throw new Error('El movimiento no existe o no tenés permiso para eliminarlo.');
  return data.id;
}
