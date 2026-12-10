<script setup lang="ts">
definePageMeta({ middleware: 'admin' });

const admin = useAdminStore();
const loading = ref(true);
const errorMessage = ref('');
const chainVerification = ref<unknown>(null);

async function load() {
  loading.value = true;
  errorMessage.value = '';
  try {
    await Promise.all([
      admin.fetchUsers(),
      admin.fetchGroups(),
      admin.fetchTransactions(),
      admin.fetchAuditLogs(),
    ]);
    chainVerification.value = await admin.verifyAuditChain();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load administrative data.';
  } finally {
    loading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7">
      <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p>
      <h1 class="text-3xl font-bold text-navy sm:text-4xl">System overview</h1>
      <p class="mt-2 text-sm text-slate-600">Read-only platform oversight. Only user activation status can be changed here.</p>
    </header>
    <p v-if="errorMessage" class="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading system summary…</p>
    <template v-else>
      <div class="grid gap-4 sm:grid-cols-4">
        <article class="panel p-5"><p class="text-sm text-slate-600">Users</p><p class="mt-1 text-3xl font-bold text-navy">{{ admin.users.length }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Group wallets</p><p class="mt-1 text-3xl font-bold text-navy">{{ admin.groups.length }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Ledger transactions</p><p class="mt-1 text-3xl font-bold text-navy">{{ admin.transactions.length }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Audit records</p><p class="mt-1 text-3xl font-bold text-navy">{{ admin.auditLogs.length }}</p></article>
      </div>
      <section class="panel mt-5 p-6">
        <h2 class="font-bold text-navy">Audit chain verification</h2>
        <pre class="mt-3 overflow-x-auto rounded-lg bg-slate-50 p-4 text-sm text-slate-700">{{ JSON.stringify(chainVerification, null, 2) }}</pre>
      </section>
      <nav class="mt-6 flex flex-wrap gap-3" aria-label="Administration">
        <NuxtLink class="btn" to="/admin/users">Users</NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/admin/groups">Groups</NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/admin/transactions">Transactions</NuxtLink>
        <NuxtLink class="btn btn-secondary" to="/admin/audit-logs">Audit logs</NuxtLink>
      </nav>
    </template>
  </section>
</template>
