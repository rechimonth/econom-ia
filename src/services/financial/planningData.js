import { getSupabaseClient } from '../supabase/client';

async function getAuthenticatedClient() {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) throw new Error('Tu sesión no está disponible. Iniciá sesión nuevamente.');
  return supabase;
}

export async function listFinancialBudgets() {
  const supabase = await getAuthenticatedClient();
  const { data, error } = await supabase
    .from('budgets')
    .select('id, name, category, period_start, limit_amount, currency, created_at, updated_at')
    .order('period_start', { ascending: false })
    .order('category', { ascending: true });
  if (error) throw new Error('No se pudieron cargar tus presupuestos.');
  return (data || []).map((row) => ({ ...row, limit_amount: Number(row.limit_amount) }));
}

export async function saveFinancialBudget(budgetId, budget) {
  const supabase = await getAuthenticatedClient();
  const payload = {
    name: String(budget.name || '').trim().slice(0, 80),
    category: String(budget.category || 'General').trim().slice(0, 60) || 'General',
    period_start: budget.period_start,
    limit_amount: Number(budget.limit_amount),
    currency: 'ARS',
  };
  if (payload.name.length < 2 || !Number.isFinite(payload.limit_amount) || payload.limit_amount <= 0) {
    throw new Error('Completá el nombre, la categoría y un límite mayor que cero.');
  }
  const query = budgetId
    ? supabase.from('budgets').update(payload).eq('id', budgetId)
    : supabase.from('budgets').insert(payload);
  const { data, error } = await query
    .select('id, name, category, period_start, limit_amount, currency, created_at, updated_at')
    .single();
  if (error) throw new Error(error.code === '23505'
    ? 'Ya existe un presupuesto para esa categoría y ese mes.'
    : 'No se pudo guardar el presupuesto.');
  return { ...data, limit_amount: Number(data.limit_amount) };
}

export async function deleteFinancialBudget(budgetId) {
  const supabase = await getAuthenticatedClient();
  const { data, error } = await supabase.from('budgets').delete().eq('id', budgetId).select('id').maybeSingle();
  if (error) throw new Error('No se pudo eliminar el presupuesto.');
  if (!data) throw new Error('El presupuesto no existe o no tenés permiso para eliminarlo.');
  return data.id;
}

export async function listFinancialGoals() {
  const supabase = await getAuthenticatedClient();
  const { data, error } = await supabase
    .from('financial_goals')
    .select('id, name, description, target_amount, current_amount, currency, target_date, status, created_at, updated_at')
    .order('created_at', { ascending: false });
  if (error) throw new Error('No se pudieron cargar tus metas financieras.');
  return (data || []).map((row) => ({
    ...row,
    target_amount: Number(row.target_amount),
    current_amount: Number(row.current_amount),
  }));
}

export async function saveFinancialGoal(goalId, goal) {
  const supabase = await getAuthenticatedClient();
  const payload = {
    name: String(goal.name || '').trim().slice(0, 100),
    description: String(goal.description || '').trim().slice(0, 500),
    target_amount: Number(goal.target_amount),
    current_amount: Number(goal.current_amount || 0),
    currency: 'ARS',
    target_date: goal.target_date || null,
    status: ['active', 'paused', 'completed'].includes(goal.status) ? goal.status : 'active',
  };
  if (payload.name.length < 2 || !Number.isFinite(payload.target_amount) || payload.target_amount <= 0
    || !Number.isFinite(payload.current_amount) || payload.current_amount < 0) {
    throw new Error('Completá el nombre y los importes válidos de la meta.');
  }
  const query = goalId
    ? supabase.from('financial_goals').update(payload).eq('id', goalId)
    : supabase.from('financial_goals').insert(payload);
  const { data, error } = await query
    .select('id, name, description, target_amount, current_amount, currency, target_date, status, created_at, updated_at')
    .single();
  if (error) throw new Error('No se pudo guardar la meta financiera.');
  return { ...data, target_amount: Number(data.target_amount), current_amount: Number(data.current_amount) };
}

export async function deleteFinancialGoal(goalId) {
  const supabase = await getAuthenticatedClient();
  const { data, error } = await supabase.from('financial_goals').delete().eq('id', goalId).select('id').maybeSingle();
  if (error) throw new Error('No se pudo eliminar la meta financiera.');
  if (!data) throw new Error('La meta no existe o no tenés permiso para eliminarla.');
  return data.id;
}
