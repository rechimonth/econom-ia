import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Goal, Pencil, Plus, Save, Trash2 } from 'lucide-react';
import { deleteFinancialGoal, listFinancialGoals, saveFinancialGoal } from '../../services/financial/planningData';

const money = (value) => new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
}).format(Number(value) || 0);

const EMPTY_FORM = { name: '', description: '', target_amount: '', current_amount: '0', target_date: '', status: 'active' };

export default function FinancialGoals() {
  const [goals, setGoals] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    setLoading(true);
    setError('');
    try { setGoals(await listFinancialGoals()); }
    catch (loadError) { setError(loadError.message || 'No se pudieron cargar tus metas.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, []);

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const saved = await saveFinancialGoal(editingId, form);
      setGoals((current) => editingId
        ? current.map((goal) => goal.id === saved.id ? saved : goal)
        : [saved, ...current]);
      setEditingId(null);
      setForm(EMPTY_FORM);
    } catch (saveError) {
      setError(saveError.message || 'No se pudo guardar la meta.');
    } finally {
      setSaving(false);
    }
  };

  const edit = (goal) => {
    setEditingId(goal.id);
    setForm({
      name: goal.name,
      description: goal.description,
      target_amount: String(goal.target_amount),
      current_amount: String(goal.current_amount),
      target_date: goal.target_date || '',
      status: goal.status,
    });
  };

  const remove = async (id) => {
    if (!window.confirm('¿Eliminar esta meta financiera?')) return;
    try {
      await deleteFinancialGoal(id);
      setGoals((current) => current.filter((goal) => goal.id !== id));
    } catch (removeError) {
      setError(removeError.message || 'No se pudo eliminar la meta.');
    }
  };

  return (
    <section className="space-y-6">
      <header className="rounded-2xl border border-sky-500/20 bg-gradient-to-br from-slate-900 to-sky-950/30 p-5">
        <div className="flex items-center gap-2 text-sky-300"><Goal className="h-5 w-5" /><span className="text-xs font-bold uppercase tracking-wider">Progreso personal</span></div>
        <h1 className="mt-2 text-2xl font-extrabold text-white">Metas financieras</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-400">Transformá objetivos en metas medibles. Registrá el monto acumulado y seguí el progreso desde tu cuenta.</p>
      </header>

      <form onSubmit={submit} className="grid gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 md:grid-cols-2">
        <label className="text-xs text-slate-400">Nombre de la meta
          <input required minLength="2" maxLength="100" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Fondo de emergencia" />
        </label>
        <label className="text-xs text-slate-400">Fecha objetivo
          <input type="date" value={form.target_date} onChange={(event) => setForm({ ...form, target_date: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
        </label>
        <label className="text-xs text-slate-400">Monto objetivo (ARS)
          <input required type="number" min="1" step="0.01" value={form.target_amount} onChange={(event) => setForm({ ...form, target_amount: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="1000000" />
        </label>
        <label className="text-xs text-slate-400">Monto acumulado (ARS)
          <input required type="number" min="0" step="0.01" value={form.current_amount} onChange={(event) => setForm({ ...form, current_amount: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="0" />
        </label>
        <label className="text-xs text-slate-400 md:col-span-2">Descripción
          <textarea maxLength="500" rows="2" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" placeholder="Para qué querés alcanzar este objetivo…" />
        </label>
        <div className="flex items-end gap-2 md:col-span-2">
          <button type="submit" disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-sky-400 px-4 py-2.5 text-sm font-bold text-slate-950 disabled:opacity-60"><Save className="h-4 w-4" />{saving ? 'Guardando…' : editingId ? 'Actualizar meta' : 'Crear meta'}</button>
          {editingId && <button type="button" onClick={() => { setEditingId(null); setForm(EMPTY_FORM); }} className="rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-300">Cancelar</button>}
        </div>
      </form>

      {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
      {loading ? <p className="text-sm text-slate-400">Cargando metas…</p> : goals.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 p-8 text-center"><Goal className="mx-auto h-8 w-8 text-slate-500" /><h2 className="mt-3 font-bold text-white">Todavía no tenés metas creadas</h2><p className="mt-1 text-sm text-slate-400">Podés empezar con un fondo de emergencia, un viaje o una compra importante.</p></div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => {
            const progress = Math.min(100, Math.round((goal.current_amount / goal.target_amount) * 100));
            const completed = goal.current_amount >= goal.target_amount;
            return (
              <article key={goal.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
                <div className="flex items-start justify-between gap-3"><div><div className="flex items-center gap-2">{completed && <CheckCircle2 className="h-4 w-4 text-emerald-400" />}<h2 className="font-bold text-white">{goal.name}</h2></div><p className="mt-1 text-xs text-slate-400">{goal.target_date ? `Objetivo: ${goal.target_date}` : 'Sin fecha objetivo'}</p></div><div className="flex gap-1"><button type="button" onClick={() => edit(goal)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white" aria-label="Editar meta"><Pencil className="h-4 w-4" /></button><button type="button" onClick={() => remove(goal.id)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" aria-label="Eliminar meta"><Trash2 className="h-4 w-4" /></button></div></div>
                {goal.description && <p className="mt-3 text-xs text-slate-400">{goal.description}</p>}
                <div className="mt-4 flex items-end justify-between gap-2"><div><p className="text-xs text-slate-400">Acumulado</p><p className="text-xl font-extrabold text-white">{money(goal.current_amount)}</p></div><div className="text-right"><p className="text-xs text-slate-400">Objetivo</p><p className="font-bold text-slate-200">{money(goal.target_amount)}</p></div></div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-emerald-400" style={{ width: `${progress}%` }} /></div>
                <p className="mt-2 text-xs font-semibold text-emerald-300">{completed ? 'Objetivo alcanzado' : `${progress}% completado · Faltan ${money(goal.target_amount - goal.current_amount)}`}</p>
              </article>
            );
          })}
        </div>
      )}
      <p className="text-xs text-slate-500">El monto acumulado es autodeclarado en esta versión. No se realizan transferencias ni movimientos bancarios automáticos.</p>
    </section>
  );
}
