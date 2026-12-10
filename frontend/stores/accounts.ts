import type { Account, PaymentResult } from '~/types/api';

interface CashInInput {
  amount: number;
  paymentMethod: 'GCASH' | 'PAYMAYA' | 'QRPH' | 'ALL';
}

interface CashOutInput {
  amount: number;
  channelCode: 'PH_GCASH' | 'PH_PAYMAYA' | 'PH_BDO' | 'PH_BPI';
  accountHolderName: string;
}

export const useAccountsStore = defineStore('accounts', () => {
  const api = useApi();
  const accounts = ref<Account[]>([]);
  const loading = ref(false);

  const activeAccount = computed(
    () => accounts.value.find((account) => account.status === 'active') ?? accounts.value[0] ?? null,
  );

  async function fetchAccounts() {
    loading.value = true;
    try {
      accounts.value = await api<Account[]>('/accounts');
      return accounts.value;
    } finally {
      loading.value = false;
    }
  }

  async function cashIn(input: CashInInput) {
    const idempotencyKey = globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) {
      throw new Error('Secure UUID generation is not available in this runtime');
    }
    return await api<PaymentResult>('/accounts/me/cash-in', {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function syncCashIn(referenceNo: string) {
    return await api<PaymentResult>(
      `/accounts/me/cash-in/${encodeURIComponent(referenceNo)}/sync`,
      { method: 'POST' },
    );
  }

  async function cashOut(accountId: number, input: CashOutInput) {
    const idempotencyKey = globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) {
      throw new Error('Secure UUID generation is not available in this runtime');
    }
    return await api<PaymentResult>(`/accounts/${accountId}/cash-out`, {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function reconcileCashOuts() {
    return await api<{ reconciled: number; pending: number; sandboxAutoSettle: boolean }>(
      '/accounts/me/cash-out/reconcile',
      { method: 'POST' },
    );
  }

  return {
    accounts,
    activeAccount,
    loading,
    fetchAccounts,
    cashIn,
    syncCashIn,
    cashOut,
    reconcileCashOuts,
  };
});
