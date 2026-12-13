import { useCallback, useEffect, useState } from 'react';
import {
  createFinancialTransaction,
  deleteFinancialTransaction,
  listFinancialTransactions,
  updateFinancialTransaction,
} from '../services/financial/financialData';

export function useTransactions() {
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const records = await listFinancialTransactions();
      setTransactions(records);
      return records;
    } catch (loadError) {
      setError(loadError.message || 'No se pudieron cargar los movimientos.');
      throw loadError;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    listFinancialTransactions()
      .then((records) => {
        if (active) {
          setTransactions(records);
          setError('');
        }
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'No se pudieron cargar los movimientos.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, []);

  const create = useCallback(async (transaction) => {
    const saved = await createFinancialTransaction(transaction);
    setTransactions((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
    setError('');
    return saved;
  }, []);

  const update = useCallback(async (transactionId, updates) => {
    const saved = await updateFinancialTransaction(transactionId, updates);
    setTransactions((current) => current.map((item) => item.id === transactionId ? saved : item));
    setError('');
    return saved;
  }, []);

  const remove = useCallback(async (transactionId) => {
    await deleteFinancialTransaction(transactionId);
    setTransactions((current) => current.filter((item) => item.id !== transactionId));
    setError('');
  }, []);

  return { transactions, loading, error, refresh, create, update, remove };
}
