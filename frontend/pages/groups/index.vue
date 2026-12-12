<script setup lang="ts">
definePageMeta({ middleware: 'auth' });
import type { GroupWallet } from '~/types/api';

const groupsStore = useGroupsStore();
const groupName = ref('');
const approvalsRequired = ref(2);
const inviteCode = ref('');
const loading = ref(true);
const submitting = ref(false);
const joining = ref(false);
const loadError = ref('');
const createError = ref('');
const joinError = ref('');
const joinSuccess = ref<GroupWallet | null>(null);

async function load() {
  loading.value = true;
  loadError.value = '';
  try {
    await groupsStore.fetchGroups();
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Could not load group wallets.';
  } finally {
    loading.value = false;
  }
}

async function createGroup() {
  submitting.value = true;
  createError.value = '';
  try {
    const group: GroupWallet = await groupsStore.createGroup({
      name: groupName.value.trim(),
      approvalsRequired: approvalsRequired.value,
    });
    groupName.value = '';
    await navigateTo(`/groups/${group.id}`);
  } catch (error) {
    createError.value = error instanceof Error ? error.message : 'Could not create the group wallet.';
  } finally {
    submitting.value = false;
  }
}

async function joinGroup() {
  joining.value = true;
  joinError.value = '';
  joinSuccess.value = null;
  try {
    const group = await groupsStore.joinGroup(inviteCode.value);
    inviteCode.value = '';
    joinSuccess.value = group;
    try {
      await groupsStore.fetchGroups();
    } catch (error) {
      joinError.value = error instanceof Error
        ? `You joined ${group.name}, but the group list could not refresh: ${error.message}`
        : `You joined ${group.name}, but the group list could not refresh.`;
    }
  } catch (error) {
    joinError.value = error instanceof Error ? error.message : 'Could not join this group wallet.';
  } finally {
    joining.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <header class="mb-7 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Shared funds</p>
        <h1 class="text-3xl font-bold tracking-tight text-navy sm:text-4xl">Group wallets</h1>
        <p class="mt-2 text-sm leading-6 text-slate-600">Create a wallet or review groups you belong to.</p>
      </div>
      <button class="btn btn-secondary" type="button" @click="load">Refresh</button>
    </header>

    <div class="mb-7 grid gap-5 md:grid-cols-2">
      <form class="panel grid gap-4 p-6 sm:grid-cols-[1fr_10rem_auto] sm:items-end" @submit.prevent="createGroup">
        <div class="sm:col-span-3">
          <h2 class="text-lg font-bold text-navy">Create a group</h2>
          <p class="mt-1 text-sm text-slate-600">Start a shared wallet and invite your groupmates.</p>
        </div>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          New group name
          <input v-model.trim="groupName" class="field" maxlength="100" required>
        </label>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Required approvals
          <input v-model.number="approvalsRequired" class="field" min="1" required type="number">
        </label>
        <button class="button-primary" :disabled="submitting" type="submit">
          {{ submitting ? 'Creating…' : 'Create group' }}
        </button>
        <p v-if="createError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700 sm:col-span-3" role="alert">
          {{ createError }}
        </p>
      </form>

      <form class="panel space-y-4 p-6" @submit.prevent="joinGroup">
        <div>
          <h2 class="text-lg font-bold text-navy">Join with an invitation code</h2>
          <p class="mt-1 text-sm text-slate-600">Enter a code shared by a group wallet member.</p>
        </div>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Invitation code
          <input
            v-model.trim="inviteCode"
            class="field"
            maxlength="50"
            placeholder="Enter invite code, e.g. NB-GRP-8X4K2P"
            required
          >
        </label>
        <p v-if="joinError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ joinError }}</p>
        <p v-if="joinSuccess" class="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">
          You joined {{ joinSuccess.name }}.
          <NuxtLink class="font-semibold underline" :to="`/groups/${joinSuccess.id}`">Open group wallet</NuxtLink>
        </p>
        <button class="button-primary" :disabled="joining || !inviteCode.trim()" type="submit">
          {{ joining ? 'Joining…' : 'Join group' }}
        </button>
      </form>
    </div>
    <p v-if="loadError" class="mb-5 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
      {{ loadError }}
    </p>
    <p v-if="loading" class="panel p-8 text-sm text-slate-600">Loading your group wallets…</p>
    <div v-else-if="groupsStore.groups.length" class="grid gap-5 md:grid-cols-2">
      <NuxtLink
        v-for="group in groupsStore.groups"
        :key="group.id"
        class="panel block p-6 text-inherit no-underline transition hover:-translate-y-0.5 hover:shadow-lg"
        :to="`/groups/${group.id}`"
      >
        <div class="flex items-start justify-between gap-3">
          <h2 class="text-xl font-bold text-navy">{{ group.name }}</h2>
          <span class="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{{ group.status }}</span>
        </div>
        <p class="mt-4 text-sm text-slate-600">Group balance</p>
        <p class="text-2xl font-bold text-navy">{{ formatPhp(group.balance) }}</p>
        <p class="mt-3 text-xs text-slate-500">Invite code: {{ group.inviteCode }}</p>
        <p class="mt-1 text-xs text-slate-500">{{ group.totalMembers ?? group.members.length }} member(s) · {{ group.approvalsRequired }} approval(s) required</p>
      </NuxtLink>
    </div>
    <p v-else class="panel p-8 text-center text-slate-600">No group wallets are linked to this account yet.</p>
  </section>
</template>
