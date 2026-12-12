<script setup lang="ts">
import type { LedgerTransaction, TransactionDetail } from '~/types/api';

definePageMeta({ middleware: 'auth' });

const PAGE_SIZE = 15;
const store = useTransactionsStore();
const { downloadTransactionReceipt } = useReceiptDownload();
const accountsStore = useAccountsStore();
const auth = useAuthStore();
const loading = ref(true);
const errorMessage = ref('');
const selectedId = ref<number | null>(null);
const detail = ref<TransactionDetail | null>(null);
const detailLoading = ref(false);
const detailError = ref('');
const copiedField = ref('');
const copyError = ref('');
const searchQuery = ref('');
const typeFilter = ref('all');
const statusFilter = ref<'all' | 'COMPLETED' | 'PENDING' | 'FAILED'>('all');
const currentPage = ref(1);
let requestSequence = 0;

const transactionTypes = computed(() => [
  'Deposit',
  'Withdrawal',
  'Vault Deposit',
  'Vault Withdrawal',
  'Vault Interest',
  'Contribution',
  'Contribution Payment',
  'Group Withdrawal',
]);

const filteredTransactions = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();

  return store.transactions.filter((transaction) => {
    const type = formatTransactionType(transaction.type);
    const status = getStatus(transaction);
    const matchesType = typeFilter.value === 'all' || type === typeFilter.value;
    const matchesStatus = statusFilter.value === 'all' || status === statusFilter.value;
    const user = transaction.account?.user;
    const searchText = [
      type,
      status,
      transaction.amount,
      formatPhp(transaction.amount),
      transaction.referenceNo,
      transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : '',
      transaction.group?.name,
      transaction.withdrawalRequest?.purpose,
      transaction.contribution?.title,
      user?.fullName,
      user?.firstName,
      user?.lastName,
      user?.nickname,
      user?.email,
    ].filter(Boolean).join(' ').toLowerCase();

    return matchesType && matchesStatus && (!term || searchText.includes(term));
  });
});
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredTransactions.value.length / PAGE_SIZE)),
);
const pageTransactions = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredTransactions.value.slice(start, start + PAGE_SIZE);
});

const hasActiveFilters = computed(
  () => Boolean(searchQuery.value.trim()) || typeFilter.value !== 'all' || statusFilter.value !== 'all',
);

watch([searchQuery, typeFilter, statusFilter], () => {
  currentPage.value = 1;
});
watch(totalPages, (pages) => {
  if (currentPage.value > pages) currentPage.value = pages;
});

async function load() {
  loading.value = true;
  currentPage.value = 1;
  errorMessage.value = '';
  try {
    if (auth.user?.role.toLowerCase() !== 'admin') {
      try {
        await accountsStore.reconcileCashOuts();
      } catch (error) {
        errorMessage.value =
          error instanceof Error
            ? `Could not reconcile pending withdrawals: ${error.message}`
            : 'Could not reconcile pending withdrawals.'
      }
    }
    await Promise.all([
      store.fetchTransactions(),
      accountsStore.fetchAccounts(),
    ]);
  } catch (error) {
    errorMessage.value ||= error instanceof Error
      ? error.message
      : 'Could not load transactions.';
  } finally {
    loading.value = false;
  }
}

async function openDetails(transaction: LedgerTransaction) {
  const sequence = ++requestSequence;
  selectedId.value = transaction.id;
  detail.value = null;
  detailError.value = '';
  copyError.value = '';
  detailLoading.value = true;
  try {
    const result = await store.fetchTransactionDetail(transaction.id);
    if (sequence === requestSequence) detail.value = result;
  } catch (error) {
    if (sequence === requestSequence) {
      detailError.value =
        error instanceof Error ? error.message : 'Could not load transaction details.';
    }
  } finally {
    if (sequence === requestSequence) detailLoading.value = false;
  }
}

function closeDetails() {
  requestSequence += 1;
  selectedId.value = null;
  detail.value = null;
  detailLoading.value = false;
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && selectedId.value !== null) closeDetails();
}

function getStatus(transaction: LedgerTransaction) {
  const status = (transaction.paymentStatus ?? transaction.status).toUpperCase();
  if (status === 'COMPLETED' || status === 'SUCCESS') return 'COMPLETED';
  if (status === 'PENDING') return 'PENDING';
  return 'FAILED';
}

function formatTransactionType(type: string) {
  const normalized = type.toLowerCase();
  const labels: Record<string, string> = {
    cash_in: 'Deposit',
    deposit: 'Deposit',
    cash_out: 'Withdrawal',
    account_withdrawal: 'Withdrawal',
    group_withdrawal_credit: 'Group Withdrawal',
    group_cash_out: 'Group Withdrawal',
    group_withdrawal: 'Group Withdrawal',
    withdrawal: 'Group Withdrawal',
    vault_deposit: 'Vault Deposit',
    vault_withdrawal: 'Vault Withdrawal',
    vault_interest: 'Vault Interest',
    contribution: 'Contribution',
    contribution_payment: 'Contribution Payment',
  };
  return labels[normalized] || type.replaceAll('_', ' ');
}

function statusClasses(status: string) {
  if (status === 'COMPLETED') return 'bg-green-100 text-green-800';
  if (status === 'PENDING') return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-800';
}

function resetFilters() {
  searchQuery.value = '';
  typeFilter.value = 'all';
  statusFilter.value = 'all';
}

async function copyValue(value: string | null, label: string) {
  if (!value) return;
  copyError.value = '';
  try {
    await navigator.clipboard.writeText(value);
    copiedField.value = label;
    window.setTimeout(() => {
      if (copiedField.value === label) copiedField.value = '';
    }, 1500);
  } catch {
    copyError.value = `Could not copy ${label.toLowerCase()}.`;
  }
}

onMounted(() => {
  document.addEventListener('keydown', handleKeydown);
  void load();
});

onBeforeUnmount(() => {
  document.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Account activity</p>
        <h1 class="text-3xl font-bold text-navy sm:text-4xl">Transactions</h1>
        <p class="mt-2 text-sm text-slate-600">Ledger activity for your personal accounts and group wallets.</p>
      </div>
      <button class="btn btn-secondary" type="button" @click="load">Refresh</button>
    </header>
    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ errorMessage }}
    </p>
    <section
      v-if="!loading"
      class="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_12rem_12rem_auto]"
      aria-label="Filter transactions"
    >
      <label class="relative block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Search transactions
        <input
          v-model="searchQuery"
          class="field mt-1 pr-10 normal-case tracking-normal"
          placeholder="Search by type, reference, amount, or group..."
          type="search"
        >
        <button
          v-if="searchQuery"
          class="absolute right-3 top-7 text-xl leading-none text-slate-400 hover:text-navy"
          aria-label="Clear search"
          type="button"
          @click="searchQuery = ''"
        >
          ×
        </button>
      </label>
      <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Type
        <select v-model="typeFilter" class="field mt-1 normal-case tracking-normal">
          <option value="all">All Types</option>
          <option v-for="type in transactionTypes" :key="type" :value="type">{{ type }}</option>
        </select>
      </label>
      <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Status
        <select v-model="statusFilter" class="field mt-1 normal-case tracking-normal">
          <option value="all">All Statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PENDING">Pending</option>
          <option value="FAILED">Failed</option>
        </select>
      </label>
      <div class="flex items-end">
        <button
          class="btn btn-secondary w-full"
          type="button"
          :disabled="!hasActiveFilters"
          @click="resetFilters"
        >
          Reset
        </button>
      </div>
      <p class="text-xs text-slate-500 sm:col-span-2 lg:col-span-4" aria-live="polite">
        Showing {{ filteredTransactions.length }} of {{ store.transactions.length }} transactions
      </p>
    </section>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading ledger transactions…</p>
    <div v-else-if="pageTransactions.length" class="panel overflow-hidden">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="px-5 py-4 font-semibold">Date</th>
              <th class="px-5 py-4 font-semibold">Type</th>
              <th class="px-5 py-4 font-semibold">Amount</th>
              <th class="px-5 py-4 font-semibold">Status</th>
              <th class="px-5 py-4 font-semibold">Reference</th>
              <th class="px-5 py-4 font-semibold"><span class="sr-only">Details</span></th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr
              v-for="transaction in pageTransactions"
              :key="transaction.id"
              class="cursor-pointer hover:bg-slate-50 focus:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary"
              tabindex="0"
              :aria-label="`View details for ${formatTransactionType(transaction.type)} transaction ${transaction.referenceNo ?? transaction.id}`"
              @click="openDetails(transaction)"
              @keydown.enter.prevent="openDetails(transaction)"
              @keydown.space.prevent="openDetails(transaction)"
            >
              <td class="whitespace-nowrap px-5 py-4 text-slate-600">
                {{ transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : '—' }}
              </td>
              <td class="px-5 py-4 font-medium capitalize text-navy">
                {{ formatTransactionType(transaction.type) }}
              </td>
              <td class="whitespace-nowrap px-5 py-4 font-semibold text-navy">
                {{ formatPhp(transaction.amount) }}
              </td>
              <td class="px-5 py-4">
                <span class="rounded-full px-2.5 py-1 text-xs font-semibold" :class="statusClasses(getStatus(transaction))">
                  {{ getStatus(transaction) }}
                </span>
              </td>
              <td class="px-5 py-4 text-slate-600">{{ transaction.referenceNo ?? '—' }}</td>
              <td class="whitespace-nowrap px-5 py-4 text-right text-xs font-semibold text-primary">
                Details →
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <TablePagination
        :current-page="currentPage"
        :page-size="PAGE_SIZE"
        :total-items="filteredTransactions.length"
        item-label="transactions"
        @page-change="currentPage = $event"
      />
    </div>
    <div v-else class="panel p-8 text-center text-slate-600">
      <p>{{ store.transactions.length ? 'No transactions match these filters.' : 'No transactions are available yet.' }}</p>
      <button
        v-if="store.transactions.length && hasActiveFilters"
        class="mt-3 text-sm font-semibold text-primary hover:underline"
        type="button"
        @click="resetFilters"
      >
        Clear filters
      </button>
    </div>

    <div
      v-if="selectedId !== null"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="presentation"
      @click.self="closeDetails"
    >
      <section
        class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-detail-title"
      >
        <header class="mb-5 flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">Transaction details</p>
            <h2 id="transaction-detail-title" class="mt-1 text-2xl font-bold text-navy">
              {{ detail ? formatTransactionType(detail.type) : 'Loading transaction…' }}
            </h2>
          </div>
          <button class="btn btn-secondary shrink-0" type="button" aria-label="Close details" @click="closeDetails">
            Close
          </button>
        </header>

        <p v-if="detailLoading" class="py-8 text-center text-slate-600" role="status">
          Loading transaction details…
        </p>
        <p v-else-if="detailError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ detailError }}
        </p>
        <div v-else-if="detail" class="space-y-5">
          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
            <p class="text-2xl font-bold text-navy">{{ formatPhp(detail.amount) }}</p>
            <span class="rounded-full px-3 py-1 text-sm font-semibold" :class="statusClasses(detail.status)">
              {{ detail.status }}
            </span>
          </div>

          <dl class="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Scope</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.scope }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Created</dt>
              <dd class="mt-1 text-sm text-navy">{{ new Date(detail.createdAt).toLocaleString() }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Account / Wallet</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.accountOrWalletName ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Account number</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.accountNumber ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Savings vault</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.vaultName ?? '—' }}</dd>
            </div>
            <div>
              <dt class="text-xs font-semibold uppercase text-slate-500">Payment channel</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.paymentChannel ?? '—' }}</dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-xs font-semibold uppercase text-slate-500">Purpose / Description</dt>
              <dd class="mt-1 text-sm text-navy">{{ detail.purposeOrDescription ?? '—' }}</dd>
            </div>
            <div class="sm:col-span-2">
              <dt class="text-xs font-semibold uppercase text-slate-500">Gateway reference</dt>
              <dd class="mt-1 break-all text-sm text-navy">{{ detail.externalReference ?? '—' }}</dd>
            </div>
            <div v-if="detail.statusNote" class="sm:col-span-2">
              <dt class="text-xs font-semibold uppercase text-slate-500">Status note</dt>
              <dd class="mt-1 text-sm text-red-700">{{ detail.statusNote }}</dd>
            </div>
          </dl>

          <div class="grid gap-3 sm:grid-cols-2">
            <div class="rounded-lg border border-slate-200 p-3">
              <p class="text-xs font-semibold uppercase text-slate-500">Reference No</p>
              <div class="mt-2 flex items-center justify-between gap-2">
                <span class="break-all text-sm text-navy">{{ detail.referenceNo ?? '—' }}</span>
                <button
                  v-if="detail.referenceNo"
                  class="shrink-0 text-xs font-semibold text-primary"
                  type="button"
                  @click="copyValue(detail.referenceNo, 'Reference No')"
                >
                  {{ copiedField === 'Reference No' ? 'Copied' : 'Copy' }}
                </button>
              </div>
            </div>
            <div class="rounded-lg border border-slate-200 p-3">
              <p class="text-xs font-semibold uppercase text-slate-500">Idempotency Key</p>
              <div class="mt-2 flex items-center justify-between gap-2">
                <span class="break-all text-sm text-navy">{{ detail.idempotencyKey ?? '—' }}</span>
                <button
                  v-if="detail.idempotencyKey"
                  class="shrink-0 text-xs font-semibold text-primary"
                  type="button"
                  @click="copyValue(detail.idempotencyKey, 'Idempotency Key')"
                >
                  {{ copiedField === 'Idempotency Key' ? 'Copied' : 'Copy' }}
                </button>
              </div>
            </div>
          </div>
          <button class="button-primary" type="button" @click="downloadTransactionReceipt(detail)">
            Download Receipt
          </button>
          <p v-if="copyError" class="text-sm text-red-700" role="alert">{{ copyError }}</p>
        </div>
      </section>
    </div>
  </section>
</template>
