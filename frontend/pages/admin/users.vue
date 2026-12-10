<script setup lang="ts">
definePageMeta({ middleware: 'admin' });
import type { AuthUser } from '~/types/auth';

const admin = useAdminStore();
const loading = ref(true);
const savingUserId = ref<number | null>(null);
const errorMessage = ref('');

async function load() {
  loading.value = true;
  errorMessage.value = '';
  try {
    await admin.fetchUsers();
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not load users.';
  } finally {
    loading.value = false;
  }
}

async function toggle(user: AuthUser) {
  savingUserId.value = user.id;
  errorMessage.value = '';
  try {
    await admin.setUserActive(user.id, !user.isActive);
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Could not update user status.';
  } finally {
    savingUserId.value = null;
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7"><p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Administration</p><h1 class="text-3xl font-bold text-navy">Users</h1><p class="mt-2 text-sm text-slate-600">Inspect users and activate or deactivate access.</p></header>
    <p v-if="errorMessage" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ errorMessage }}</p>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading users…</p>
    <div v-else class="panel overflow-x-auto">
      <table class="min-w-full text-left text-sm">
        <thead class="bg-slate-50 text-xs uppercase text-slate-500"><tr><th class="px-5 py-4">Name</th><th class="px-5 py-4">Email</th><th class="px-5 py-4">Role</th><th class="px-5 py-4">Status</th><th class="px-5 py-4">Action</th></tr></thead>
        <tbody class="divide-y divide-slate-200">
          <tr v-for="user in admin.users" :key="user.id">
            <td class="px-5 py-4 font-semibold text-navy">{{ user.nickname || user.fullName || user.firstName || '—' }}</td>
            <td class="px-5 py-4 text-slate-600">{{ user.email }}</td>
            <td class="px-5 py-4 capitalize text-slate-600">{{ user.role }}</td>
            <td class="px-5 py-4"><span :class="user.isActive ? 'text-green-700' : 'text-red-700'">{{ user.isActive ? 'Active' : 'Inactive' }}</span></td>
            <td class="px-5 py-4"><button class="btn" :disabled="savingUserId === user.id" type="button" @click="toggle(user)">{{ user.isActive ? 'Deactivate' : 'Activate' }}</button></td>
          </tr>
        </tbody>
      </table>
      <p v-if="!admin.users.length" class="p-6 text-center text-slate-600">No users found.</p>
    </div>
  </section>
</template>
