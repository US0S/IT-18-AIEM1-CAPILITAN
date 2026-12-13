import type { LedgerTransaction, TransactionDetail } from '~/types/api';
import { transactionItems } from '~/utils/transaction-response';

export const useTransactionsStore = defineStore('transactions', () => {
  const api = useApi();
  const transactions = ref<LedgerTransaction[]>([]);
  const loading = ref(false);

  async function fetchTransactions() {
    loading.value = true;
    try {
      const response = await api<unknown>('/transactions');
      transactions.value = transactionItems(response);
      return transactions.value;
    } finally {
      loading.value = false;
    }
  }

  async function fetchTransactionDetail(id: number) {
    return await api<TransactionDetail>(`/transactions/${id}`);
  }

  async function contribute(input: {
    amount: number;
    accountId: number;
    groupId: number;
  }) {
    const transaction = await api<LedgerTransaction>('/transactions', {
      method: 'POST',
      body: { ...input, type: 'contribution' },
    });
    transactions.value = [transaction, ...transactions.value];
    return transaction;
  }

  return {
    transactions,
    loading,
    fetchTransactions,
    fetchTransactionDetail,
    contribute,
  };
});
