import React, { useEffect, useState } from 'react';
import ConfirmModal from '../../components/ui/ConfirmModal';
import { useToast } from '../../components/feedback/ToastProvider';
import { useTransactions } from '../../hooks/useTransactions';
import { getLegacyTransactionImportPreview, importLegacyTransactions } from '../../services/financial/financialData';
import TransactionForm from './TransactionForm';
import TransactionList from './TransactionList';
import TransactionSummary from './TransactionSummary';

export default function TransactionManager() {
  const { transactions, loading, error, refresh, create, update, remove } = useTransactions();
  const { pushToast } = useToast();
  const [editingId, setEditingId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [legacyPreview, setLegacyPreview] = useState(null);
  const [legacyImporting, setLegacyImporting] = useState(false);

  useEffect(() => {
    let active = true;
    getLegacyTransactionImportPreview()
      .then((preview) => {
        if (active) setLegacyPreview(preview);
      })
      .catch((previewError) => {
        console.warn('[finance] Legacy import preview unavailable:', previewError);
      });
    return () => { active = false; };
  }, []);

  const handleLegacyImport = async () => {
    if (!legacyPreview?.transactions?.length || legacyImporting) return;
    setLegacyImporting(true);
    try {
      const result = await importLegacyTransactions(legacyPreview.transactions);
      await refresh();
      setLegacyPreview({ transactions: [], blockedByOtherUser: false, alreadyImported: true });
      pushToast({
        title: 'Importación finalizada',
        message: `${result.imported} movimientos importados; ${result.skipped} omitidos o duplicados. La copia local se conservó.`,
      });
    } catch (importError) {
      console.error('[finance] Legacy transaction import failed:', importError);
      pushToast({
        type: 'error',
        title: 'No se pudo completar la importación',
        message: importError.message || 'Los datos locales siguen conservados. Podés volver a intentarlo.',
      });
    } finally {
      setLegacyImporting(false);
    }
  };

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
      {legacyPreview?.blockedByOtherUser && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-100" role="status">
          <p className="font-bold">Hay movimientos locales asociados a otra cuenta.</p>
          <p className="mt-1">Por privacidad, no vamos a importarlos en esta cuenta. Los registros originales permanecen en este navegador.</p>
        </div>
      )}

      {legacyPreview?.transactions?.length > 0 && !legacyPreview.blockedByOtherUser && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-4 text-sm text-sky-100">
          <p className="font-bold">Encontramos {legacyPreview.transactions.length} movimientos guardados anteriormente en este navegador.</p>
          <p className="mt-1">Podés importarlos a la cuenta que tenés abierta. Se comprobarán duplicados y la copia local no se eliminará.</p>
          <button
            type="button"
            onClick={handleLegacyImport}
            disabled={legacyImporting}
            className="mt-3 rounded-lg bg-sky-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-sky-300 disabled:cursor-wait disabled:opacity-60"
          >
            {legacyImporting ? 'Importando…' : `Importar ${legacyPreview.transactions.length} movimientos a esta cuenta`}
          </button>
        </div>
      )}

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
