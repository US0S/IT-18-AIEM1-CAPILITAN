<script setup lang="ts">
import type { AdminGroupOverview } from '~/types/api';

definePageMeta({ middleware: 'admin' });

const PAGE_SIZE = 15;
const admin = useAdminStore();
const { downloadGroupWalletReceipt } = useReceiptDownload();
const loading = ref(true);
const errorMessage = ref('');
const selectedGroup = ref<AdminGroupOverview | null>(null);
const detailsLoading = ref(false);
const detailsError = ref('');
const searchQuery = ref('');
const statusFilter = ref<'all' | 'active' | 'archived'>('all');
const currentPage = ref(1);

const filteredGroups = computed(() => {
  const term = searchQuery.value.trim().toLowerCase();
  return admin.groups.filter((group) => {
    const matchesSearch =
      !term ||
      [group.name, group.ownerName, group.inviteCode]
        .filter((value): value is string => Boolean(value))
        .some((value) => value.toLowerCase().includes(term));
    const matchesStatus =
      statusFilter.value === 'all' ||
      group.status.toLowerCase() === statusFilter.value;
    return matchesSearch && matchesStatus;
  });
});
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredGroups.value.length / PAGE_SIZE)),
);
const pageGroups = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredGroups.value.slice(start, start + PAGE_SIZE);
});
const hasActiveFilters = computed(
  () => Boolean(searchQuery.value.trim()) || statusFilter.value !== 'all',
);

watch([searchQuery, statusFilter], () => {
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
    await admin.fetchGroups();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load group wallets.';
  } finally {
    loading.value = false;
  }
}

async function showDetails(groupId: number) {
  selectedGroup.value = null;
  detailsError.value = '';
  detailsLoading.value = true;
  try {
    selectedGroup.value = await admin.fetchGroupOverview(groupId);
  } catch (error) {
    detailsError.value = error instanceof Error ? error.message : 'Could not load group details.';
  } finally {
    detailsLoading.value = false;
  }
}

function closeDetails() {
  selectedGroup.value = null;
  detailsError.value = '';
}

function resetFilters() {
  searchQuery.value = '';
  statusFilter.value = 'all';
  currentPage.value = 1;
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy">Group wallets</h1>
        <p class="mt-2 text-sm text-slate-600">Inspect wallet balances, membership, contributions, withdrawals, and recent activity.</p>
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
      class="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_12rem_auto]"
      aria-label="Filter group wallets"
    >
      <label class="relative block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Search group wallets
        <input
          v-model="searchQuery"
          class="field mt-1 pr-10 normal-case tracking-normal"
          placeholder="Search group name, owner, or invite code..."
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
        Status
        <select v-model="statusFilter" class="field mt-1 normal-case tracking-normal">
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="archived">Archived</option>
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
    <p v-if="loading" class="panel p-8 text-slate-600">Loading group wallets…</p>
    <div v-else-if="admin.groups.length" class="panel overflow-hidden">
      <div v-if="pageGroups.length" class="overflow-x-auto">
        <table class="min-w-full text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th class="px-5 py-4">Wallet</th>
              <th class="px-5 py-4">Owner</th>
              <th class="px-5 py-4">Members</th>
              <th class="px-5 py-4">Balance</th>
              <th class="px-5 py-4">Status</th>
              <th class="px-5 py-4">Details</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr v-for="group in pageGroups" :key="group.id">
              <td class="px-5 py-4 font-semibold text-navy">{{ group.name }}</td>
              <td class="px-5 py-4 text-slate-600">{{ group.ownerName || '—' }}</td>
              <td class="px-5 py-4 text-slate-600">{{ group.totalMembers ?? group.members.length }}</td>
              <td class="px-5 py-4 font-semibold text-navy">{{ formatPhp(group.balance) }}</td>
              <td class="px-5 py-4 capitalize text-slate-600">{{ group.status }}</td>
              <td class="px-5 py-4">
                <button class="btn btn-secondary" type="button" @click="showDetails(group.id)">Inspect wallet</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="p-8 text-center text-slate-600">No wallets match the selected search and filters.</p>
      <TablePagination
        :current-page="currentPage"
        :page-size="PAGE_SIZE"
        :total-items="filteredGroups.length"
        item-label="groups"
        @page-change="currentPage = $event"
      />
    </div>
    <p v-else-if="!loading" class="panel p-8 text-center text-slate-600">No group wallets found.</p>

    <div
      v-if="detailsLoading || detailsError || selectedGroup"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      @click.self="closeDetails"
    >
      <section
        class="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
        aria-labelledby="admin-group-title"
        aria-modal="true"
        role="dialog"
      >
        <header class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Administrator inspection</p>
            <h2 id="admin-group-title" class="mt-1 text-2xl font-bold text-navy">{{ selectedGroup?.name || 'Group wallet' }}</h2>
          </div>
          <div class="flex gap-2">
            <button
              v-if="selectedGroup"
              class="button-primary"
              type="button"
              @click="downloadGroupWalletReceipt(selectedGroup)"
            >
              Download Receipt
            </button>
            <button class="btn btn-secondary" type="button" @click="closeDetails">Close</button>
          </div>
        </header>
        <p v-if="detailsLoading" class="py-8 text-slate-600">Loading wallet details…</p>
        <p v-else-if="detailsError" class="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ detailsError }}
        </p>
        <template v-else-if="selectedGroup">
          <dl class="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div class="rounded-xl bg-slate-50 p-3"><dt class="text-xs uppercase text-slate-500">Owner</dt><dd class="mt-1 font-semibold text-navy">{{ selectedGroup.ownerName }}</dd></div>
            <div class="rounded-xl bg-slate-50 p-3"><dt class="text-xs uppercase text-slate-500">Balance</dt><dd class="mt-1 font-semibold text-navy">{{ formatPhp(selectedGroup.balance) }}</dd></div>
            <div class="rounded-xl bg-slate-50 p-3"><dt class="text-xs uppercase text-slate-500">Contributions</dt><dd class="mt-1 font-semibold text-navy">{{ formatPhp(selectedGroup.totalContributions) }}</dd></div>
            <div class="rounded-xl bg-slate-50 p-3"><dt class="text-xs uppercase text-slate-500">Withdrawals</dt><dd class="mt-1 font-semibold text-navy">{{ formatPhp(selectedGroup.totalWithdrawals) }}</dd></div>
          </dl>

          <section class="mt-6">
            <h3 class="font-bold text-navy">Member roster ({{ selectedGroup.totalMembers }})</h3>
            <div v-if="selectedGroup.members.length" class="mt-3 overflow-x-auto rounded-xl border border-slate-200">
              <table class="min-w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="px-4 py-3">Member</th><th class="px-4 py-3">Email</th><th class="px-4 py-3">Role</th><th class="px-4 py-3">Account status</th></tr></thead>
                <tbody class="divide-y divide-slate-200">
                  <tr v-for="member in selectedGroup.members" :key="member.id">
                    <td class="px-4 py-3 font-medium text-navy">{{ member.user?.nickname || member.user?.fullName || '—' }}</td>
                    <td class="px-4 py-3 text-slate-600">{{ member.user?.email || '—' }}</td>
                    <td class="px-4 py-3 capitalize text-slate-600">{{ member.role }}</td>
                    <td class="px-4 py-3 text-slate-600">{{ member.user?.isActive ? 'Active' : 'Inactive' }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="mt-2 text-sm text-slate-600">No members found.</p>
          </section>

          <section class="mt-6">
            <h3 class="font-bold text-navy">Recent group transactions</h3>
            <div v-if="selectedGroup.groupTransactions.length" class="mt-3 overflow-x-auto rounded-xl border border-slate-200">
              <table class="min-w-full text-left text-sm">
                <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="px-4 py-3">Date</th><th class="px-4 py-3">Type / purpose</th><th class="px-4 py-3">Member</th><th class="px-4 py-3">Amount</th><th class="px-4 py-3">Status</th></tr></thead>
                <tbody class="divide-y divide-slate-200">
                  <tr v-for="transaction in selectedGroup.groupTransactions" :key="transaction.id">
                    <td class="whitespace-nowrap px-4 py-3 text-slate-600">{{ new Date(transaction.createdAt).toLocaleString() }}</td>
                    <td class="px-4 py-3"><span class="font-semibold capitalize text-navy">{{ transaction.type.replaceAll('_', ' ') }}</span><span v-if="transaction.purposeOrDescription" class="mt-1 block text-xs text-slate-500">{{ transaction.purposeOrDescription }}</span></td>
                    <td class="px-4 py-3 text-slate-600">{{ transaction.userName || '—' }}</td>
                    <td class="whitespace-nowrap px-4 py-3 font-semibold text-navy">{{ formatPhp(transaction.amount) }}</td>
                    <td class="px-4 py-3 capitalize text-slate-600">{{ transaction.status }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p v-else class="mt-2 text-sm text-slate-600">No group transactions found.</p>
          </section>
        </template>
      </section>
    </div>
  </section>
</template>
