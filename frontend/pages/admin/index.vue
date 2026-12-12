<script setup lang="ts">
import type { AdminOverview } from '~/types/api';

definePageMeta({ middleware: 'admin' });

const admin = useAdminStore();
const loading = ref(true);
const errorMessage = ref('');

async function load() {
  loading.value = true;
  errorMessage.value = '';
  try {
    await admin.fetchOverview();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load system statistics.';
  } finally {
    loading.value = false;
  }
}

const overview = computed<AdminOverview | null>(() => admin.overview);
const completionRate = computed(() => {
  const total = overview.value?.transactions.total ?? 0;
  return total
    ? Math.round((overview.value!.transactions.statuses.completed.count / total) * 100)
    : 0;
});

const fundBreakdown = computed(() => {
  const funds = overview.value?.funds;
  const total = Number(funds?.totalSystemFunds ?? 0);
  return [
    { label: 'Personal accounts', amount: funds?.personalAccountBalances ?? '0.00', color: 'bg-blue-600' },
    { label: 'Savings vaults', amount: funds?.savingsVaultBalances ?? '0.00', color: 'bg-sky-400' },
    { label: 'Group wallets', amount: funds?.groupWalletBalances ?? '0.00', color: 'bg-indigo-400' },
  ].map((fund) => ({
    ...fund,
    percent: total > 0 ? Math.min(100, (Number(fund.amount) / total) * 100) : 0,
  }));
});

const transactionStatuses = computed(() => {
  const stats = overview.value?.transactions;
  const total = stats?.total ?? 0;
  return [
    { label: 'Completed', value: stats?.statuses.completed, color: 'bg-green-500' },
    { label: 'Pending', value: stats?.statuses.pending, color: 'bg-amber-400' },
    { label: 'Failed', value: stats?.statuses.failed, color: 'bg-red-500' },
  ].map((status) => ({
    ...status,
    count: status.value?.count ?? 0,
    volume: status.value?.volume ?? '0.00',
    percent: total ? Math.min(100, ((status.value?.count ?? 0) / total) * 100) : 0,
  }));
});

const transactionCategories = computed(() => {
  const categories = overview.value?.transactions.categories;
  return [
    { label: 'Deposits', value: categories?.deposits ?? categories?.cashIn },
    { label: 'Withdrawals', value: categories?.withdrawals ?? categories?.cashOut },
    { label: 'Group Contributions', value: categories?.groupContributions },
    { label: 'Group Withdrawals', value: categories?.groupWithdrawals },
    { label: 'Savings Vault Activity', value: categories?.savingsVaultActivity },
  ].map((category) => ({
    label: category.label,
    count: category.value?.count ?? 0,
    volume: category.value?.volume ?? '0.00',
  }));
});

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-7xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy sm:text-4xl">System overview</h1>
        <p class="mt-2 text-sm text-slate-600">Read-only platform-wide financial, activity, and governance statistics.</p>
      </div>
      <button class="btn btn-secondary" :disabled="loading" type="button" @click="load">
        {{ loading ? 'Refreshing…' : 'Refresh statistics' }}
      </button>
    </header>

    <p v-if="errorMessage" class="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading overall system statistics…</p>
    <template v-else-if="overview">
      <h2 class="sr-only">Overall system statistics</h2>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article class="panel border-t-4 border-blue-600 p-5">
          <p class="text-sm font-semibold text-slate-600">Total Users</p>
          <p class="mt-2 text-3xl font-extrabold text-navy">{{ overview.users.total.toLocaleString() }}</p>
          <p class="mt-2 text-xs text-slate-500">{{ overview.users.total - overview.users.deactivatedAccounts }} active accounts · {{ overview.users.deactivatedAccounts }} deactivated</p>
        </article>
        <article class="panel border-t-4 border-sky-500 p-5">
          <p class="text-sm font-semibold text-slate-600">Group Wallets</p>
          <p class="mt-2 text-3xl font-extrabold text-navy">{{ overview.governance.totalGroupWallets.toLocaleString() }}</p>
          <p class="mt-2 text-xs text-slate-500">{{ overview.governance.activeGroupWallets }} active · {{ overview.governance.archivedGroupWallets }} archived / closed</p>
        </article>
        <article class="panel border-t-4 border-indigo-500 p-5">
          <p class="text-sm font-semibold text-slate-600">Total System Funds</p>
          <p class="mt-2 text-2xl font-extrabold text-navy">{{ formatPhp(overview.funds.totalSystemFunds) }}</p>
          <p class="mt-2 text-xs text-slate-500">Accounts, savings vaults, and group wallets</p>
        </article>
        <article class="panel border-t-4 border-green-500 p-5">
          <p class="text-sm font-semibold text-slate-600">Ledger Transactions</p>
          <p class="mt-2 text-3xl font-extrabold text-navy">{{ overview.transactions.total.toLocaleString() }}</p>
          <p class="mt-2 text-xs text-slate-500">{{ completionRate }}% completed</p>
        </article>
      </div>

      <div class="mt-5 grid gap-5 xl:grid-cols-2">
        <section class="panel p-6">
          <header class="mb-5">
            <p class="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Liquidity</p>
            <h2 class="mt-1 text-xl font-bold text-navy">System funds distribution</h2>
            <p class="mt-1 text-sm text-slate-500">Combined system balances: {{ formatPhp(overview.funds.totalSystemFunds) }}</p>
          </header>
          <div class="space-y-5">
            <div v-for="fund in fundBreakdown" :key="fund.label">
              <div class="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span class="font-semibold text-navy">{{ fund.label }}</span>
                <span class="font-bold text-slate-700">{{ formatPhp(fund.amount) }} <span class="font-normal text-slate-500">({{ fund.percent.toFixed(1) }}%)</span></span>
              </div>
              <div class="h-2.5 overflow-hidden rounded-full bg-slate-100" role="img" :aria-label="`${fund.label}: ${fund.percent.toFixed(1)} percent of funds`">
                <div class="h-full rounded-full transition-all" :class="fund.color" :style="{ width: `${fund.percent}%` }" />
              </div>
              <p v-if="fund.label === 'Savings vaults'" class="mt-1 text-xs text-slate-500">Savings vault rate: 0.0625% p.a.</p>
            </div>
          </div>
        </section>

        <section class="panel p-6">
          <header class="mb-5">
            <p class="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Ledger activity</p>
            <h2 class="mt-1 text-xl font-bold text-navy">Transaction status &amp; categories</h2>
          </header>
          <div class="grid gap-6 lg:grid-cols-2">
            <div>
              <h3 class="mb-3 text-sm font-bold text-navy">Status distribution</h3>
              <div class="space-y-4">
                <div v-for="status in transactionStatuses" :key="status.label">
                  <div class="mb-1 flex justify-between gap-2 text-sm">
                    <span class="font-medium text-slate-700">{{ status.label }}</span>
                    <span class="text-slate-600">{{ status.count }} · {{ status.percent.toFixed(1) }}%</span>
                  </div>
                  <div class="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div class="h-full rounded-full" :class="status.color" :style="{ width: `${status.percent}%` }" />
                  </div>
                  <p class="mt-1 text-xs text-slate-500">{{ formatPhp(status.volume) }} volume</p>
                </div>
              </div>
            </div>
            <div>
              <h3 class="mb-3 text-sm font-bold text-navy">Category volumes</h3>
              <dl class="space-y-3">
                <div v-for="category in transactionCategories" :key="category.label" class="flex items-start justify-between gap-3 border-b border-slate-100 pb-2 last:border-0">
                  <div>
                    <dt class="text-sm font-medium text-slate-700">{{ category.label }}</dt>
                    <dd class="text-xs text-slate-500">{{ category.count }} transactions</dd>
                  </div>
                  <dd class="whitespace-nowrap text-sm font-bold text-navy">{{ formatPhp(category.volume) }}</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </div>

      <section class="panel mt-5 p-6">
        <header class="mb-5">
          <p class="text-xs font-bold uppercase tracking-[0.16em] text-blue-600">Platform governance</p>
          <h2 class="mt-1 text-xl font-bold text-navy">Governance &amp; contribution compliance</h2>
        </header>
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article class="rounded-xl bg-slate-50 p-4">
            <h3 class="text-sm font-semibold text-slate-700">User access</h3>
            <p class="mt-2 text-2xl font-bold text-navy">{{ overview.users.activeMembers }}</p>
            <p class="text-xs text-slate-500">Active members</p>
            <p class="mt-2 text-sm font-semibold text-slate-700">{{ overview.users.deactivatedAccounts }} deactivated · {{ overview.users.administrators }} administrators</p>
          </article>
          <article class="rounded-xl bg-slate-50 p-4">
            <h3 class="text-sm font-semibold text-slate-700">Mandatory dues</h3>
            <p class="mt-2 text-2xl font-bold text-green-700">{{ overview.contributions.paid }} <span class="text-sm font-semibold">paid</span></p>
            <p class="text-sm font-semibold text-amber-700">{{ overview.contributions.pending }} pending · {{ overview.contributions.overdue }} overdue</p>
            <p class="mt-1 text-xs text-slate-500">{{ overview.contributions.total }} member obligations</p>
          </article>
          <article class="rounded-xl bg-slate-50 p-4">
            <h3 class="text-sm font-semibold text-slate-700">Group governance</h3>
            <p class="mt-2 text-2xl font-bold text-navy">{{ overview.governance.averageMembersPerGroup.toFixed(2) }}</p>
            <p class="text-xs text-slate-500">Average members per wallet</p>
            <p class="mt-2 text-sm font-semibold text-amber-700">{{ overview.governance.pendingWithdrawalRequests }} pending withdrawals</p>
          </article>
          <article class="rounded-xl bg-slate-50 p-4">
            <h3 class="text-sm font-semibold text-slate-700">Audit trail</h3>
            <p class="mt-2 text-2xl font-bold text-navy">{{ overview.governance.totalAuditEvents.toLocaleString() }}</p>
            <p class="text-xs text-slate-500">Total recorded audit events</p>
          </article>
        </div>
      </section>
    </template>
  </section>
</template>
