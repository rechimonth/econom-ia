import React, { useState } from 'react';
import ConfirmModal from '../../components/ui/ConfirmModal';
import { useToast } from '../../components/feedback/ToastProvider';
import { useTransactions } from '../../hooks/useTransactions';
import TransactionForm from './TransactionForm';
import TransactionList from './TransactionList';
import TransactionSummary from './TransactionSummary';

export default function TransactionManager() {
  const { transactions, loading, error, refresh, create, update, remove } = useTransactions();
  const { pushToast } = useToast();
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const editingTransaction = transactions.find((transaction) => transaction.id === editingId) || null;

  const handleSave = async (payload) => {
    if (editingId) {
      await update(editingId, payload);
      pushToast({ title: 'Movimiento actualizado', message: 'El cambio quedó guardado en tu cuenta.' });
      setEditingId(null);
      return;
    }

    await create(payload);
    pushToast({ title: 'Movimiento guardado', message: 'Tu movimiento quedó guardado en tu cuenta.' });
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;

    try {
      await remove(deleteTarget.id);
      pushToast({ title: 'Movimiento eliminado', message: 'El registro fue eliminado de tu cuenta.' });
      setDeleteTarget(null);

      if (editingId === deleteTarget.id) setEditingId(null);
    } catch (deleteError) {
      console.error(deleteError);
      pushToast({ type: 'error', title: 'No se pudo eliminar', message: deleteError.message || 'Intentá nuevamente.' });
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-200" role="alert">
          <p className="font-bold">No se pudo sincronizar tu información financiera.</p>
          <p className="mt-1">{error}</p>
          <button type="button" onClick={() => refresh().catch(() => {})} className="mt-3 rounded-lg border border-rose-400/40 px-3 py-1.5 text-xs font-bold hover:bg-rose-500/10">
            Reintentar
          </button>
        </div>
      )}

      <TransactionSummary transactions={transactions} />

      <TransactionForm
        editingTransaction={editingTransaction}
        onSubmit={handleSave}
        onCancelEdit={() => setEditingId(null)}
      />

      <TransactionList
        transactions={transactions}
        loading={loading}
        onEdit={(transaction) => setEditingId(transaction.id)}
        onDelete={setDeleteTarget}
        onCreateFirst={() => document.getElementById('transaction-description')?.focus()}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="¿Eliminar movimiento?"
        description={deleteTarget ? `Se eliminará “${deleteTarget.description}”. Esta acción no se puede deshacer.` : ''}
        confirmLabel="Sí, eliminar"
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
