import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChartNoAxesCombined, Pencil, Plus, Save, Trash2, Wallet } from 'lucide-react';
import { listFinancialTransactions } from '../../services/financial/financialData';
import {
  deleteFinancialBudget,
  listFinancialBudgets,
  saveFinancialBudget,
} from '../../services/financial/planningData';

const money = (value) => new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

function currentMonthStart() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

function getMonthEnd(start) {
  const [year, month] = String(start).split('-').map(Number);
  return new Date(year, month, 0).toISOString().slice(0, 10);
}

export default function BudgetManager() {
  const [budgets, setBudgets] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [form, setForm] = useState({ name: '', category: 'Alimentos', period_start: currentMonthStart(), limit_amount: '' });
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const [nextBudgets, nextTransactions] = await Promise.all([
        listFinancialBudgets(),
        listFinancialTransactions(),
      ]);
      setBudgets(nextBudgets);
      setTransactions(nextTransactions);
    } catch (loadError) {
      setError(loadError.message || 'No se pudieron cargar tus datos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  const totalsByBudget = useMemo(() => budgets.map((budget) => {
    const end = getMonthEnd(budget.period_start);
    const spent = transactions
      .filter((transaction) => transaction.type === 'expense'
        && String(transaction.category || '').toLowerCase() === String(budget.category || '').toLowerCase()
        && transaction.date >= budget.period_start
        && transaction.date <= end)
      .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
    return { ...budget, spent, remaining: budget.limit_amount - spent };
  }), [budgets, transactions]);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await saveFinancialBudget(editingId, form);
      setBudgets((current) => editingId
        ? current.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...current]);
      setEditingId(null);
      setForm({ name: '', category: 'Alimentos', period_start: currentMonthStart(), limit_amount: '' });
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar el presupuesto.');
    } finally {
      setSaving(false);
    }
  };

  const beginEdit = (budget) => {
    setEditingId(budget.id);
    setForm({
      name: budget.name,
      category: budget.category,
      period_start: budget.period_start,
      limit_amount: String(budget.limit_amount),
    });
  };

  const remove = async (budgetId) => {
    if (!window.confirm('¿Eliminar este presupuesto? Tus movimientos no se modificarán.')) return;
    try {
      await deleteFinancialBudget(budgetId);
      setBudgets((current) => current.filter((item) => item.id !== budgetId));
    } catch (deleteError) {
      setError(deleteError.message || 'No se pudo eliminar.');
    }
  };

  return (
    <section className="space-y-6">
      <header className="rounded-2xl border border-emerald-500/20 bg-gradient-to-br from-slate-900 to-emerald-950/30 p-5">
        <div className="flex items-center gap-2 text-emerald-300"><Wallet className="h-5 w-5" /><span className="text-xs font-bold uppercase tracking-wider">Planificación familiar</span></div>
        <h1 className="mt-2 text-2xl font-extrabold text-white">Presupuestos mensuales</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">Definí límites por categoría y compará el gasto registrado con tu presupuesto. Los cálculos usan tus movimientos confirmados.</p>
      </header>

      <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 md:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs text-slate-400">Nombre del presupuesto
          <input required minLength="2" maxLength="80" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Compra del hogar" />
        </label>
        <label className="text-xs text-slate-400">Categoría
          <input required maxLength="60" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Alimentos" />
        </label>
        <label className="text-xs text-slate-400">Mes
          <input required type="month" value={form.period_start.slice(0, 7)} onChange={(event) => setForm({ ...form, period_start: event.target.value ? `${event.target.value}-01` : currentMonthStart() })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
        </label>
        <label className="text-xs text-slate-400">Límite (ARS)
          <input required min="1" step="0.01" type="number" value={form.limit_amount} onChange={(event) => setForm({ ...form, limit_amount: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="250000" />
        </label>
        <div className="flex items-end gap-2 md:col-span-2 lg:col-span-4">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-60"><Save className="h-4 w-4" />{saving ? 'Guardando…' : editingId ? 'Actualizar presupuesto' : 'Crear presupuesto'}</button>
          {editingId && <button type="button" onClick={() => { setEditingId(null); setForm({ name: '', category: 'Alimentos', period_start: currentMonthStart(), limit_amount: '' }); }} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancelar</button>}
        </div>
      </form>

      {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
      {loading ? <p className="text-sm text-slate-400">Cargando presupuestos…</p> : totalsByBudget.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center"><ChartNoAxesCombined className="mx-auto h-8 w-8 text-slate-500" /><h2 className="mt-3 font-bold text-white">Todavía no creaste presupuestos</h2><p className="mt-1 text-sm text-slate-400">Empezá por una categoría importante para tu hogar.</p></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {totalsByBudget.map((budget) => {
            const percent = Math.min(100, Math.round((budget.spent / budget.limit_amount) * 100));
            const over = budget.remaining < 0;
            return (
              <article key={budget.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-start justify-between gap-3"><div><p className="text-xs text-slate-400">{budget.category} · {budget.period_start.slice(0, 7)}</p><h2 className="mt-1 font-bold text-white">{budget.name}</h2></div><div className="flex gap-1"><button type="button" onClick={() => beginEdit(budget)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Editar presupuesto"><Pencil className="h-4 w-4" /></button><button type="button" onClick={() => remove(budget.id)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" aria-label="Eliminar presupuesto"><Trash2 className="h-4 w-4" /></button></div></div>
                <div className="mt-4 flex items-end justify-between gap-2"><div><p className="text-xs text-slate-400">Gastado</p><p className="text-xl font-extrabold text-white">{money(budget.spent)}</p></div><div className="text-right"><p className="text-xs text-slate-400">Límite</p><p className="font-bold text-slate-200">{money(budget.limit_amount)}</p></div></div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div className={`h-full rounded-full ${over ? 'bg-rose-400' : percent >= 80 ? 'bg-amber-400' : 'bg-emerald-400'}`} style={{ width: `${percent}%` }} /></div>
                <p className={`mt-2 text-xs font-semibold ${over ? 'text-rose-300' : 'text-emerald-300'}`}>{over ? `Excedido por ${money(Math.abs(budget.remaining))}` : `Disponible: ${money(budget.remaining)} · ${percent}% utilizado`}</p>
              </article>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-500">Nota: el gasto se agrupa por coincidencia exacta de categoría con tus movimientos. Los tickets OCR no generan gastos automáticamente; primero debés confirmarlos y registrarlos.</p>
    </section>
  );
}
