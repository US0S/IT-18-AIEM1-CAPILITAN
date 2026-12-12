<script setup lang="ts">
import type { AuditLog } from '~/types/api';

definePageMeta({ middleware: 'admin' });

const PAGE_SIZE = 15;
const admin = useAdminStore();
const loading = ref(true);
const errorMessage = ref('');
const search = ref('');
const actionFilter = ref('');
const entityFilter = ref('');
const currentPage = ref(1);

async function load() {
  loading.value = true;
  currentPage.value = 1;
  errorMessage.value = '';
  try {
    await admin.fetchAuditLogs();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load audit logs.';
  } finally {
    loading.value = false;
  }
}

function actionLabel(action: string) {
  return action
    .toLowerCase()
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function displayName(log: AuditLog) {
  const user = log.user;
  if (!user) return `User #${log.userId ?? '—'}`;
  return user.nickname ||
    [user.firstName, user.lastName].filter(Boolean).join(' ') ||
    user.fullName;
}

const logs = computed<AuditLog[]>(() => admin.auditLogs);
const actions = computed(() => [...new Set(logs.value.map((log) => log.action))].sort());
const entityTypes = computed(() =>
  [...new Set(logs.value.map((log) => log.entityType).filter((value): value is string => Boolean(value)))].sort(),
);
const filteredLogs = computed(() => {
  const term = search.value.trim().toLowerCase();
  return logs.value.filter((log) => {
    const matchesAction = !actionFilter.value || log.action === actionFilter.value;
    const matchesEntity = !entityFilter.value || log.entityType === entityFilter.value;
    const actor = displayName(log);
    const matchesSearch =
      !term ||
      actor.toLowerCase().includes(term) ||
      log.action.toLowerCase().includes(term) ||
      (log.entityType ?? '').toLowerCase().includes(term) ||
      String(log.entityId ?? '').includes(term);
    return matchesAction && matchesEntity && matchesSearch;
  });
});
const totalPages = computed(() =>
  Math.max(1, Math.ceil(filteredLogs.value.length / PAGE_SIZE)),
);
const pageLogs = computed(() => {
  const start = (currentPage.value - 1) * PAGE_SIZE;
  return filteredLogs.value.slice(start, start + PAGE_SIZE);
});

watch([search, actionFilter, entityFilter], () => {
  currentPage.value = 1;
});
watch(totalPages, (pages) => {
  if (currentPage.value > pages) currentPage.value = pages;
});

function resetFilters() {
  search.value = '';
  actionFilter.value = '';
  entityFilter.value = '';
  currentPage.value = 1;
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-7xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy sm:text-4xl">Audit logs</h1>
        <p class="mt-2 text-sm text-slate-600">
          A readable, immutable trail of account and financial activity. Password reset requests and completions appear here as
          <strong>Password Reset Requested</strong> and <strong>Password Reset Completed</strong>.
        </p>
      </div>
      <button class="btn btn-secondary" :disabled="loading" type="button" @click="load">
        {{ loading ? 'Refreshing…' : 'Refresh logs' }}
      </button>
    </header>

    <div class="panel mb-5 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[minmax(16rem,1fr)_12rem_12rem_auto]">
      <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500 sm:col-span-1">
        Search audit logs
        <input
          v-model="search"
          class="field mt-1 normal-case tracking-normal"
          placeholder="Search actor, action, entity, or ID..."
          type="search"
        >
      </label>
      <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Filter by action
        <select v-model="actionFilter" class="field mt-1 normal-case tracking-normal">
          <option value="">All actions</option>
          <option v-for="action in actions" :key="action" :value="action">{{ actionLabel(action) }}</option>
        </select>
      </label>
      <label class="block space-y-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
        Filter by entity type
        <select v-model="entityFilter" class="field mt-1 normal-case tracking-normal">
          <option value="">All entity types</option>
          <option v-for="entity in entityTypes" :key="entity" :value="entity">{{ entity }}</option>
        </select>
      </label>
      <div class="flex items-end">
        <button class="btn btn-secondary w-full" type="button" @click="resetFilters">
          Reset
        </button>
      </div>
      <p class="text-xs text-slate-500 sm:col-span-2 lg:col-span-4" aria-live="polite">
        Showing {{ filteredLogs.length }} matching audit logs
      </p>
    </div>

    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ errorMessage }}
    </p>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading audit records…</p>
    <div v-else-if="logs.length" class="panel overflow-hidden">
      <div v-if="pageLogs.length" class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th class="px-5 py-4">Timestamp</th>
              <th class="px-5 py-4">Performed by</th>
              <th class="px-5 py-4">Action</th>
              <th class="px-5 py-4">Target entity</th>
              <th class="px-5 py-4">Record integrity</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr v-for="log in pageLogs" :key="log.id" class="hover:bg-slate-50/70">
              <td class="whitespace-nowrap px-5 py-4 text-slate-600">
                {{ log.createdAt ? new Date(log.createdAt).toLocaleString() : '—' }}
              </td>
              <td class="px-5 py-4">
                <p class="font-semibold text-navy">{{ displayName(log) }}</p>
                <p class="mt-0.5 text-xs capitalize text-slate-500">{{ log.user?.role || 'Unknown role' }}</p>
              </td>
              <td class="px-5 py-4 font-semibold text-navy">{{ actionLabel(log.action) }}</td>
              <td class="px-5 py-4 text-slate-600">
                <span class="font-medium text-navy">{{ log.entityType || '—' }}</span>
                <span v-if="log.entityId !== null && log.entityId !== undefined" class="ml-1 text-slate-500">#{{ log.entityId }}</span>
              </td>
              <td class="px-5 py-4">
                <span class="rounded-full bg-green-100 px-2.5 py-1 text-xs font-bold text-green-800">Recorded</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="p-8 text-center text-slate-600">No audit records match the selected filters.</p>
      <TablePagination
        :current-page="currentPage"
        :page-size="PAGE_SIZE"
        :total-items="filteredLogs.length"
        item-label="audit logs"
        @page-change="currentPage = $event"
      />
    </div>
    <p v-else-if="!loading" class="panel p-8 text-center text-slate-600">
      No audit records are available.
    </p>
  </section>
</template>
