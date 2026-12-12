import type { Account, PaymentResult } from '~/types/api';

interface CashInInput {
  amount: number;
  paymentMethod: 'GCASH' | 'PAYMAYA' | 'QRPH' | 'ALL';
}

interface CashOutInput {
  amount: number;
  channelCode: 'PH_GCASH' | 'PH_PAYMAYA' | 'PH_BDO' | 'PH_BPI';
  accountHolderName: string;
  destinationType?: 'NEXUS_ACCOUNT' | 'EXTERNAL';
  channel?: 'PH_GCASH' | 'PH_PAYMAYA' | 'PH_BDO' | 'PH_BPI';
  recipientIdentifier?: string;
  note?: string;
}

interface WithdrawalConfirmationInput extends CashOutInput {
  otp: string;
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
    return await api<PaymentResult>('/accounts/me/deposit', {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function deposit(input: CashInInput) {
    return cashIn(input);
  }

  async function syncCashIn(referenceNo: string) {
    return await api<PaymentResult>(
      `/accounts/me/deposit/${encodeURIComponent(referenceNo)}/sync`,
      { method: 'POST' },
    );
  }

  async function syncDeposit(referenceNo: string) {
    return syncCashIn(referenceNo);
  }

  async function cashOut(accountId: number, input: CashOutInput) {
    const idempotencyKey = globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) {
      throw new Error('Secure UUID generation is not available in this runtime');
    }

    return await api<PaymentResult>(`/accounts/${accountId}/withdraw`, {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function withdraw(accountId: number, input: CashOutInput) {
    const idempotencyKey = globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) throw new Error('Secure UUID generation is not available in this runtime');
    return await api<PaymentResult>(`/accounts/${accountId}/withdraw`, {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function requestWithdrawalOtp(accountId: number | null, input: CashOutInput) {
    const path = accountId ? `/accounts/${accountId}/withdraw/otp` : '/accounts/me/withdraw/otp';
    return await api<{ message: string; expiresAt: string; devOtp?: string }>(path, {
      method: 'POST',
      body: input,
    });
  }

  async function confirmWithdrawal(accountId: number, input: WithdrawalConfirmationInput) {
    const idempotencyKey = globalThis.crypto?.randomUUID?.();
    if (!idempotencyKey) throw new Error('Secure UUID generation is not available in this runtime');
    return await api<PaymentResult>(`/accounts/${accountId}/withdraw`, {
      method: 'POST',
      body: input,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  }

  async function reconcileCashOuts() {
    return await api<{ reconciled: number; pending: number; sandboxAutoSettle: boolean }>(
      '/accounts/me/withdraw/reconcile',
      { method: 'POST' },
    );
  }

  async function reconcileWithdrawals() {
    return reconcileCashOuts();
  }

  return {
    accounts,
    activeAccount,
    loading,
    fetchAccounts,
    cashIn,
    deposit,
    syncCashIn,
    syncDeposit,
    cashOut,
    withdraw,
    requestWithdrawalOtp,
    confirmWithdrawal,
    reconcileCashOuts,
    reconcileWithdrawals,
  };
});
