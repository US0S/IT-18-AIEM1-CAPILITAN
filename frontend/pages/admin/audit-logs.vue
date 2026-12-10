<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
import type { AuditLog } from '~/types/api';

const admin = useAdminStore();
const verified = ref<unknown>(null);
const loading = ref(true);
const verifying = ref(false);
const errorMessage = ref('');

async function load() {
  loading.value = true;
  errorMessage.value = '';
  try {
    await admin.fetchAuditLogs();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load audit logs.';
  } finally {
    loading.value = false;
  }
}

async function verify() {
  verifying.value = true;
  errorMessage.value = '';
  try {
    verified.value = await admin.verifyAuditChain();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not verify the audit chain.';
  } finally {
    verifying.value = false;
  }
}

const logs = computed<AuditLog[]>(() => admin.auditLogs);
onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
        <h1 class="text-3xl font-bold text-navy sm:text-4xl">Audit logs</h1>
      </div>
      <button class="btn" :disabled="verifying" type="button" @click="verify">
        {{ verifying ? 'Verifying…' : 'Verify hash chain' }}
      </button>
    </header>
    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
    <pre v-if="verified !== null" class="mb-4 overflow-x-auto rounded-lg bg-primary-soft p-4 text-sm text-navy">{{ JSON.stringify(verified, null, 2) }}</pre>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading audit records…</p>
    <div v-else-if="logs.length" class="panel overflow-hidden">
      <div class="overflow-x-auto">
        <table class="min-w-full divide-y divide-slate-200 text-left text-sm">
          <thead class="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr><th class="px-5 py-4">Time</th><th class="px-5 py-4">Action</th><th class="px-5 py-4">Entity</th><th class="px-5 py-4">Details</th></tr>
          </thead>
          <tbody class="divide-y divide-slate-200">
            <tr v-for="log in logs" :key="log.id">
              <td class="whitespace-nowrap px-5 py-4 text-slate-600">{{ log.createdAt ? new Date(log.createdAt).toLocaleString() : '—' }}</td>
              <td class="px-5 py-4 font-semibold text-navy">{{ log.action }}</td>
              <td class="px-5 py-4 text-slate-600">{{ log.entityType ?? '—' }} {{ log.entityId ?? '' }}</td>
              <td class="max-w-md break-words px-5 py-4 text-slate-600">{{ JSON.stringify(log.details ?? {}) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
    <p v-else class="panel p-8 text-center text-slate-600">No audit records are available.</p>
  </section>
</template>
