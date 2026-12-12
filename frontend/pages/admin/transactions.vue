<script setup lang="ts">
import type { LedgerTransaction, TransactionDetail } from '~/types/api';

definePageMeta({ middleware: 'admin' });

const PAGE_SIZE = 15;
const admin = useAdminStore();
const { downloadTransactionReceipt } = useReceiptDownload();
const loading = ref(true);
const errorMessage = ref('');
const selectedTransaction = ref<TransactionDetail | null>(null);
const detailsLoading = ref(false);
const detailsError = ref('');
const copyMessage = ref('');
const searchQuery = ref('');
const scopeFilter = ref<'all' | 'personal' | 'group'>('all');
const typeFilter = ref('all');
const statusFilter = ref<'all' | 'COMPLETED' | 'PENDING' | 'FAILED'>('all');
const currentPage = ref(1);

function transactionType(type: string) {
  const normalized = type.toLowerCase();
  if (['group_cash_out', 'group_withdrawal_credit', 'group_withdrawal', 'withdrawal'].includes(normalized)) {
    return 'Group Withdrawal';
  }
  const labels: Record<string, string> = {
    cash_in: 'Deposit',
    account_withdrawal: 'Withdrawal',
    cash_out: 'Withdrawal',
    deposit: 'Deposit',
    withdrawal: 'Withdrawal',
    contribution: 'Contribution',
    contribution_payment: 'Contribution',
    vault_deposit: 'Vault Deposit',
    vault_withdrawal: 'Vault Withdrawal',
    vault_interest: 'Vault Interest',
  };
  return labels[normalized] || type.replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function transactionStatus(transaction: LedgerTransaction) {
  const status = (transaction.paymentStatus || transaction.status).toLowerCase();
  if (status === 'completed' || status === 'success') return 'COMPLETED';
  if (status === 'pending') return 'PENDING';
  return 'FAILED';
}

function statusClass(status: string) {
  if (status === 'COMPLETED') return 'bg-green-100 text-green-800';
  if (status === 'PENDING') return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-800';
}

function userName(transaction: LedgerTransaction) {
  const user = transaction.account?.user;
  return user?.nickname ||
    [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
    user?.fullName ||
    '—';
}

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
  return admin.transactions.filter((transaction) => {
    const type = transactionType(transaction.type);
    const status = transactionStatus(transaction);
    const scope = transaction.groupId !== null && transaction.groupId !== undefined
      ? 'group'
      : 'personal';
    const matchesScope = scopeFilter.value === 'all' || scope === scopeFilter.value;
    const matchesType = typeFilter.value === 'all' || type === typeFilter.value;
    const matchesStatus = statusFilter.value === 'all' || status === statusFilter.value;
    const searchText = [
      transaction.referenceNo,
      transactionType(transaction.type),
      userName(transaction),
      transaction.group?.name,
      transaction.amount,
      formatPhp(transaction.amount),
      transaction.withdrawalRequest?.purpose,
      transaction.contribution?.title,
      status,
    ].filter(Boolean).join(' ').toLowerCase();
    return matchesScope && matchesType && matchesStatus && (!term || searchText.includes(term));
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
  () =>
    Boolean(searchQuery.value.trim()) ||
    scopeFilter.value !== 'all' ||
    typeFilter.value !== 'all' ||
    statusFilter.value !== 'all',
);

watch([searchQuery, scopeFilter, typeFilter, statusFilter], () => {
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
    await admin.fetchTransactions();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load transactions.';
  } finally {
    loading.value = false;
  }
}

async function showDetails(transactionId: number) {
  selectedTransaction.value = null;
  detailsError.value = '';
  detailsLoading.value = true;
  copyMessage.value = '';
  try {
    selectedTransaction.value = await admin.fetchTransactionDetail(transactionId);
  } catch (error) {
    detailsError.value = error instanceof Error ? error.message : 'Could not load transaction details.';
  } finally {
    detailsLoading.value = false;
  }
}

async function copyReference(value: string | null) {
  if (!value) return;
  copyMessage.value = '';
  try {
    await navigator.clipboard.writeText(value);
    copyMessage.value = 'Reference copied.';
  } catch {
    copyMessage.value = 'Could not copy the reference number.';
  }
}

function closeDetails() {
  selectedTransaction.value = null;
  detailsError.value = '';
  copyMessage.value = '';
}

function resetFilters() {
  searchQuery.value = '';
  scopeFilter.value = 'all';
  typeFilter.value = 'all';
  statusFilter.value = 'all';
  currentPage.value = 1;
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-7xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy">Transactions</h1>
        <p class="mt-2 text-sm text-slate-600">System-wide ledger inspection with associated user and group context.</p>
      </div>
      <button class="btn btn-secondary" :disabled="loading" type="button" @click="load">
        {{ loading ? 'Refreshing…' : 'Refresh' }}
      </button>
    </header>

    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ errorMessage }}
    </p>
    <section
      v-if="!loading"
      class="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_10rem_12rem_12rem_auto]"
      aria-label="Filter transactions"
    >
      <label class="relative block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Search transactions
        <input
          v-model="searchQuery"
          class="field mt-1 pr-10 normal-case tracking-normal"
          placeholder="Search reference, user, group, type, or amount..."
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
        Scope
        <select v-model="scopeFilter" class="field mt-1 normal-case tracking-normal">
          <option value="all">All scopes</option>
          <option value="personal">Personal</option>
          <option value="group">Group</option>
        </select>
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
          <option value="all">All statuses</option>
          <option value="COMPLETED">Completed</option>
          <option value="PENDING">Pending</option>
          <option value="FAILED">Failed</option>
        </select>
      </label>
      <div class="flex items-end">
        <button
          class="btn btn-secondary w-full"
          :disabled="!hasActiveFilters"
          type="button"
          @click="resetFilters"
        >
          Reset
        </button>
      </div>
    </section>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading transactions…</p>
    <div v-else-if="admin.transactions.length" class="panel overflow-hidden">
      <div v-if="pageTransactions.length" class="overflow-x-auto">
        <table class="min-w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th class="px-5 py-4">Date</th>
              <th class="px-5 py-4">Type</th>
              <th class="px-5 py-4">User</th>
              <th class="px-5 py-4">Group</th>
              <th class="px-5 py-4">Amount</th>
              <th class="px-5 py-4">Status</th>
              <th class="px-5 py-4">Reference</th>
              <th class="px-5 py-4">Details</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr v-for="transaction in pageTransactions" :key="transaction.id">
              <td class="whitespace-nowrap px-5 py-4 text-slate-600">{{ transaction.createdAt ? new Date(transaction.createdAt).toLocaleString() : '—' }}</td>
              <td class="whitespace-nowrap px-5 py-4 font-semibold text-navy">{{ transactionType(transaction.type) }}</td>
              <td class="px-5 py-4 text-slate-600">{{ userName(transaction) }}</td>
              <td class="px-5 py-4 text-slate-600">{{ transaction.group?.name || '—' }}</td>
              <td class="whitespace-nowrap px-5 py-4 font-semibold text-navy">{{ formatPhp(transaction.amount) }}</td>
              <td class="px-5 py-4"><span class="rounded-full px-2.5 py-1 text-xs font-bold" :class="statusClass(transactionStatus(transaction))">{{ transactionStatus(transaction) }}</span></td>
              <td class="px-5 py-4 text-slate-600">{{ transaction.referenceNo || '—' }}</td>
              <td class="px-5 py-4"><button class="btn btn-secondary whitespace-nowrap" type="button" @click="showDetails(transaction.id)">Details →</button></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="p-8 text-center text-slate-600">No transactions match the selected search and filters.</p>
      <TablePagination
        :current-page="currentPage"
        :page-size="PAGE_SIZE"
        :total-items="filteredTransactions.length"
        item-label="transactions"
        @page-change="currentPage = $event"
      />
    </div>
    <p v-else-if="!loading" class="panel p-8 text-center text-slate-600">No transactions found.</p>

    <div
      v-if="detailsLoading || detailsError || selectedTransaction"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      @click.self="closeDetails"
    >
      <section
        class="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        aria-labelledby="admin-transaction-title"
        aria-modal="true"
        role="dialog"
      >
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Ledger record</p>
            <h2 id="admin-transaction-title" class="mt-1 text-2xl font-bold text-navy">Transaction details</h2>
          </div>
          <button class="btn btn-secondary" type="button" @click="closeDetails">Close</button>
        </header>
        <p v-if="detailsLoading" class="py-8 text-slate-600">Loading transaction…</p>
        <p v-else-if="detailsError" class="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ detailsError }}
        </p>
        <dl v-else-if="selectedTransaction" class="mt-5 grid gap-4 sm:grid-cols-2">
          <div><dt class="text-xs font-bold uppercase text-slate-500">Type</dt><dd class="mt-1 font-semibold text-navy">{{ transactionType(selectedTransaction.type) }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Amount</dt><dd class="mt-1 font-semibold text-navy">{{ formatPhp(selectedTransaction.amount) }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Status</dt><dd class="mt-1"><span class="rounded-full px-2.5 py-1 text-xs font-bold" :class="statusClass(selectedTransaction.status)">{{ selectedTransaction.status }}</span></dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Scope</dt><dd class="mt-1 text-navy">{{ selectedTransaction.scope }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">User</dt><dd class="mt-1 text-navy">{{ selectedTransaction.userName || '—' }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Group wallet</dt><dd class="mt-1 text-navy">{{ selectedTransaction.groupName || '—' }}</dd></div>
          <div class="sm:col-span-2"><dt class="text-xs font-bold uppercase text-slate-500">Reference number</dt><dd class="mt-1 flex flex-wrap items-center gap-2 break-all text-navy"><span>{{ selectedTransaction.referenceNo || '—' }}</span><button v-if="selectedTransaction.referenceNo" class="text-sm font-semibold text-primary underline" type="button" @click="copyReference(selectedTransaction.referenceNo)">Copy</button></dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Account / wallet</dt><dd class="mt-1 text-navy">{{ selectedTransaction.accountOrWalletName || '—' }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Account number</dt><dd class="mt-1 text-navy">{{ selectedTransaction.accountNumber || '—' }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">Payment channel</dt><dd class="mt-1 text-navy">{{ selectedTransaction.paymentChannel || '—' }}</dd></div>
          <div><dt class="text-xs font-bold uppercase text-slate-500">External reference</dt><dd class="mt-1 break-all text-navy">{{ selectedTransaction.externalReference || '—' }}</dd></div>
          <div class="sm:col-span-2"><dt class="text-xs font-bold uppercase text-slate-500">Purpose / description</dt><dd class="mt-1 whitespace-pre-wrap text-navy">{{ selectedTransaction.purposeOrDescription || '—' }}</dd></div>
          <div v-if="selectedTransaction.statusNote" class="sm:col-span-2"><dt class="text-xs font-bold uppercase text-slate-500">Status note</dt><dd class="mt-1 text-navy">{{ selectedTransaction.statusNote }}</dd></div>
          <button class="button-primary sm:col-span-2" type="button" @click="downloadTransactionReceipt(selectedTransaction)">
            Download Receipt
          </button>
          <p v-if="copyMessage" class="text-sm text-slate-600 sm:col-span-2" role="status">{{ copyMessage }}</p>
        </dl>
      </section>
    </div>
  </section>
</template>
