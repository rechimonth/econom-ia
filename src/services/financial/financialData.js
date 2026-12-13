import { getSupabaseClient } from '../supabase/client';
import { getTransactions, getUserProfile } from '../storage';

const PROFILE_COLUMNS = [
  'name',
  'email',
  'provincia',
  'ciudad',
  'barrio',
  'integrantesHogar',
  'hijos',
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
  const now = new Date();
  const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T00:00:00.000Z') : null;
  const isRealDate = parsedDate && Number.isFinite(parsedDate.getTime())
    && parsedDate.toISOString().slice(0, 10) === date;
  if (!isRealDate || date > today) {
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


const LEGACY_IMPORT_OWNER_KEY = 'economia_transactions_import_owner';
const LEGACY_IMPORT_COMPLETED_KEY = 'economia_transactions_import_completed_owner';

/**
 * Returns browser-local transactions for an explicit, user-confirmed import.
 * Nothing is removed from localStorage by this function. A browser marker
 * prevents the same local dataset from being reassigned to another account.
 */
export async function getLegacyTransactionImportPreview() {
  const { user } = await getAuthenticatedUser();
  const legacy = getTransactions();
  let ownerId = null;
  let completedOwnerId = null;

  try {
    ownerId = window.localStorage.getItem(LEGACY_IMPORT_OWNER_KEY);
    completedOwnerId = window.localStorage.getItem(LEGACY_IMPORT_COMPLETED_KEY);
  } catch {
    // The actual transaction read already degrades to an empty list when
    // browser storage is unavailable.
  }

  const blockedByOtherUser = Boolean(ownerId && ownerId !== user.id);
  const alreadyImported = completedOwnerId === user.id;

  return {
    transactions: blockedByOtherUser || alreadyImported
      ? []
      : (Array.isArray(legacy) ? legacy.filter((transaction) =>
          transaction && typeof transaction === 'object' && transaction.id !== undefined && transaction.id !== null
        ) : []),
    blockedByOtherUser,
    alreadyImported,
  };
}

/**
 * Import a user's old browser-local transactions into their currently
 * authenticated account. Per-user legacy_id uniqueness makes retries safe.
 */
export async function importLegacyTransactions(legacyTransactions) {
  if (!Array.isArray(legacyTransactions)) {
    throw new Error('No se pudo leer el historial local para importar.');
  }

  const { supabase, user } = await getAuthenticatedUser();
  let existingBrowserOwner = null;
  try {
    existingBrowserOwner = window.localStorage.getItem(LEGACY_IMPORT_OWNER_KEY);
  } catch {
    // Continue; Supabase remains the source of truth.
  }
  if (existingBrowserOwner && existingBrowserOwner !== user.id) {
    throw new Error('Los movimientos locales de este navegador ya están asociados a otra cuenta. No se importaron para proteger la privacidad.');
  }

  const candidates = [];
  let invalid = 0;

  for (const legacy of legacyTransactions) {
    try {
      const legacyId = String(legacy?.id ?? '').trim();
      if (!legacyId || legacyId.length > 160) {
        invalid += 1;
        continue;
      }

      const payload = validateTransaction(legacy);
      candidates.push({ ...payload, user_id: user.id, legacy_id: legacyId });
    } catch {
      invalid += 1;
    }
  }

  if (candidates.length === 0) {
    if (legacyTransactions.length > 0) {
      try {
        window.localStorage.setItem(LEGACY_IMPORT_OWNER_KEY, user.id);
        window.localStorage.setItem(LEGACY_IMPORT_COMPLETED_KEY, user.id);
      } catch {}
    }
    return { imported: 0, skipped: invalid, total: legacyTransactions.length };
  }

  const legacyIds = [...new Set(candidates.map((item) => item.legacy_id))];
  const { data: existing, error: lookupError } = await supabase
    .from('transactions')
    .select('legacy_id')
    .eq('user_id', user.id)
    .in('legacy_id', legacyIds);

  if (lookupError) {
    throw new Error('No se pudo comprobar qué movimientos locales ya fueron importados.');
  }

  const existingIds = new Set((existing || []).map((row) => row.legacy_id));
  // Bind the legacy browser dataset to this account before the first insert.
  // If a later row fails, the user can retry with the same account, but a
  // different signed-in account cannot claim the remaining local records.
  try {
    window.localStorage.setItem(LEGACY_IMPORT_OWNER_KEY, user.id);
  } catch {
    // Per-record legacy_id uniqueness remains the database-side safeguard.
  }

  let imported = 0;
  let skipped = invalid;

  for (const candidate of candidates) {
    if (existingIds.has(candidate.legacy_id)) {
      skipped += 1;
      continue;
    }

    const { error } = await supabase
      .from('transactions')
      .insert(candidate);

    if (!error) {
      imported += 1;
      existingIds.add(candidate.legacy_id);
      continue;
    }

    // A concurrent import may have inserted this same record after the
    // initial lookup. Treat only the per-user idempotency conflict as skipped.
    if (error.code === '23505') {
      skipped += 1;
      existingIds.add(candidate.legacy_id);
      continue;
    }

    throw new Error('La importación se detuvo porque no se pudo guardar un movimiento. Los registros locales se conservaron.');
  }

  if (candidates.length > 0) {
    try {
      window.localStorage.setItem(LEGACY_IMPORT_COMPLETED_KEY, user.id);
    } catch {
      // Database-side legacy_id uniqueness still protects same-account retries.
    }
  }

  return { imported, skipped, total: legacyTransactions.length };
}


const LEGACY_PROFILE_IMPORT_OWNER_KEY = 'economia_profile_import_owner';
const LEGACY_PROFILE_IMPORT_COMPLETED_KEY = 'economia_profile_import_completed_owner';

function hasLegacyProfileData(profile) {
  if (!profile || typeof profile !== 'object' || Array.isArray(profile)) return false;
  const relevantKeys = [
    'name', 'provincia', 'ciudad', 'barrio', 'integrantesHogar', 'hijos',
    'sueldoNeto', 'ingresosExtra', 'alquiler', 'expensasServicios',
    'vehiculoGasto', 'educacionSalud', 'tarjetaCreditoPromedio',
    'gastosFijosTotal', 'gastoSupermercadoMensual',
  ];
  return relevantKeys.some((key) => {
    const value = profile[key];
    return value !== undefined && value !== null && value !== '' && value !== 0;
  });
}

/**
 * The legacy browser record is shown to the signed-in user for explicit consent.
 * It is never deleted, and it cannot be silently assigned to another account.
 */
export async function getLegacyFinancialProfileImportPreview() {
  const { user } = await getAuthenticatedUser();
  const profile = getUserProfile(null);
  let ownerId = null;
  let completedOwnerId = null;

  try {
    ownerId = window.localStorage.getItem(LEGACY_PROFILE_IMPORT_OWNER_KEY);
    completedOwnerId = window.localStorage.getItem(LEGACY_PROFILE_IMPORT_COMPLETED_KEY);
  } catch {
    // The database remains authoritative when browser storage is unavailable.
  }

  const blockedByOtherUser = Boolean(ownerId && ownerId !== user.id);
  const alreadyImported = completedOwnerId === user.id;

  return {
    profile: blockedByOtherUser || alreadyImported || !hasLegacyProfileData(profile) ? null : profile,
    blockedByOtherUser,
    alreadyImported,
  };
}

function remoteProfileHasUserChanges(row, user) {
  if (!row) return false;
  const defaultName = user.user_metadata?.full_name || user.email?.split('@')[0] || 'Usuario';
  const profileData = row.profile_data && typeof row.profile_data === 'object'
    ? row.profile_data
    : {};

  return Boolean(
    (row.full_name && row.full_name !== defaultName && row.full_name !== 'Usuario')
    || row.province
    || row.city
    || row.neighborhood
    || Number(row.household_members || 1) !== 1
    || Number(row.children || 0) !== 0
    || Object.keys(profileData).length > 0
  );
}

/**
 * Import only when the remote profile is still at its generated defaults.
 * This prevents an old browser copy from overwriting newer server-side edits.
 */
export async function importLegacyFinancialProfile(legacyProfile) {
  if (!hasLegacyProfileData(legacyProfile)) {
    throw new Error('No encontramos un perfil financiero antiguo válido para importar.');
  }

  const { supabase, user } = await getAuthenticatedUser();
  let ownerId = null;
  try {
    ownerId = window.localStorage.getItem(LEGACY_PROFILE_IMPORT_OWNER_KEY);
  } catch {
    // If storage is blocked, database-side pristine checks still prevent overwrites.
  }

  if (ownerId && ownerId !== user.id) {
    throw new Error('El perfil antiguo de este navegador está asociado a otra cuenta. No se importó.');
  }

  const { data: current, error: readError } = await supabase
    .from('profiles')
    .select('user_id, full_name, province, city, neighborhood, household_members, children, profile_data, updated_at')
    .eq('user_id', user.id)
    .maybeSingle();

  if (readError) throw new Error('No pudimos comprobar el estado de tu perfil en la nube.');
  if (remoteProfileHasUserChanges(current, user)) {
    throw new Error('Tu perfil en la nube ya contiene datos. No lo sobrescribimos; copiá los datos antiguos manualmente si necesitás combinar información.');
  }

  const payload = toProfilePayload(legacyProfile, user.id);
  const profileSelect = 'user_id, full_name, province, city, neighborhood, household_members, children, profile_data, updated_at';
  // Optimistic concurrency: update only the exact version inspected above.
  // A simultaneous edit from another tab/session must win over this import.
  const writeQuery = current
    ? supabase.from('profiles')
      .update(payload)
      .eq('user_id', user.id)
      .eq('updated_at', current.updated_at)
    : supabase.from('profiles').insert(payload);
  const { data, error } = await writeQuery.select(profileSelect).maybeSingle();

  if (error || !data) {
    throw new Error('Tu perfil cambió o no se pudo importar. No sobrescribimos datos recientes; actualizá la pantalla y revisá el perfil.');
  }

  try {
    window.localStorage.setItem(LEGACY_PROFILE_IMPORT_OWNER_KEY, user.id);
    window.localStorage.setItem(LEGACY_PROFILE_IMPORT_COMPLETED_KEY, user.id);
  } catch {
    // No local data is removed; repeat imports are blocked by remote profile checks.
  }

  return normalizeProfile(data, user);
}
