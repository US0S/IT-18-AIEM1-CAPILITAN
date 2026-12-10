<script setup lang="ts">
import type { Account, ContributionDue, GroupWallet, WithdrawalRequest } from '~/types/api';

definePageMeta({ middleware: 'auth' });

interface DueMemberStatus {
  userId: number;
  status: 'PAID' | 'PENDING' | 'OVERDUE';
}

interface DueStatus {
  id: number;
  title: string;
  amount: string | number;
  dueDate: string;
  members: DueMemberStatus[];
}

interface PublicMemberProfile {
  nickname: string | null;
  fullName: string;
  program: string | null;
  yearLevel: string | null;
  bio: string | null;
  groupRole: string;
}

const route = useRoute();
const auth = useAuthStore();
const api = useApi();
const accounts = useAccountsStore();
const group = ref<GroupWallet | null>(null);
const requests = ref<WithdrawalRequest[]>([]);
const dues = ref<DueStatus[]>([]);
const loading = ref(true);
const submitting = ref(false);
const pageError = ref('');
const contributeError = ref('');
const contributeSuccess = ref('');
const duesError = ref('');
const duesSuccess = ref('');
const withdrawalError = ref('');
const withdrawalSuccess = ref('');
const memberProfileError = ref('');
const groupId = computed(() => Number(route.params.id));
const walletAmount = ref('');
const selectedMember = ref<PublicMemberProfile | null>(null);
const memberProfileLoading = ref(false);
const isOwner = computed(() =>
  Boolean(group.value && auth.user && (
    group.value.ownerId === auth.user.id
    || group.value.members.some((member) => member.userId === auth.user?.id && member.role.toLowerCase() === 'owner')
  )),
);
const isMember = computed(() =>
  Boolean(
    group.value &&
    auth.user &&
    auth.user.role.toLowerCase() !== 'admin' &&
    group.value.members.some((member) => member.userId === auth.user?.id),
  ),
);
const pendingRequests = computed(() => requests.value.filter((request) => request.status === 'pending'));

const requestForm = reactive({
  amount: '',
  purpose: '',
});
const dueForm = reactive({ title: '', amount: '', dueDate: '' });
const decidingId = ref<number | null>(null);

async function load() {
  loading.value = true;
  pageError.value = '';
  try {
    if (!Number.isInteger(groupId.value) || groupId.value < 1) {
      throw new Error('Invalid group wallet ID.');
    }
    group.value = await api<GroupWallet>(`/groupwallets/${groupId.value}`);
  } catch (error) {
    pageError.value = error instanceof Error ? error.message : 'Could not load this group wallet.';
  } finally {
    loading.value = false;
  }
  if (!group.value) return;

  const [accountResult, withdrawalResult, dueResult] = await Promise.allSettled([
    accounts.fetchAccounts(),
    api<WithdrawalRequest[]>(`/withdrawalrequests?groupId=${groupId.value}`),
    api<{ dues: DueStatus[] }>(`/contributiondues/${groupId.value}/status`),
  ]);
  if (accountResult.status === 'fulfilled') {
    contributeError.value = accountResult.value.some((account) => account.status === 'active')
      ? ''
      : 'Your personal account is not available.';
  } else {
    contributeError.value = accountResult.reason instanceof Error
      ? accountResult.reason.message
      : 'Could not load your personal account.';
  }
  if (withdrawalResult.status === 'fulfilled') {
    requests.value = withdrawalResult.value;
    withdrawalError.value = '';
  } else {
    withdrawalError.value = withdrawalResult.reason instanceof Error
      ? withdrawalResult.reason.message
      : 'Could not load this group’s withdrawal requests.';
  }
  if (dueResult.status === 'fulfilled') {
    dues.value = dueResult.value.dues;
    duesError.value = '';
  } else {
    duesError.value = dueResult.reason instanceof Error
      ? dueResult.reason.message
      : 'Could not load mandatory contributions.';
  }
}

async function requestWithdrawal() {
  submitting.value = true;
  withdrawalError.value = '';
  withdrawalSuccess.value = '';
  try {
    await api('/withdrawalrequests', {
      method: 'POST',
      body: {
        groupId: groupId.value,
        amount: Number(requestForm.amount),
        purpose: requestForm.purpose.trim(),
      },
    });
    requestForm.amount = '';
    requestForm.purpose = '';
    withdrawalSuccess.value = 'Withdrawal request submitted for group approval.';
    await load();
  } catch (error) {
    withdrawalError.value = error instanceof Error ? error.message : 'Could not submit the withdrawal request.';
  } finally {
    submitting.value = false;
  }
}

async function contribute() {
  const account = accounts.activeAccount;
  if (!account) {
    contributeError.value = 'Your personal account is not available.';
    return;
  }
  submitting.value = true;
  contributeError.value = '';
  contributeSuccess.value = '';
  try {
    await api('/transactions', {
      method: 'POST',
      body: {
        type: 'contribution',
        amount: Number(walletAmount.value),
        accountId: account.id,
        groupId: groupId.value,
      },
    });
    walletAmount.value = '';
    contributeSuccess.value = 'Contribution recorded successfully.';
    await load();
  } catch (error) {
    contributeError.value = error instanceof Error ? error.message : 'Could not record this contribution.';
  } finally {
    submitting.value = false;
  }
}

async function decide(requestId: number, decision: 'approved' | 'rejected') {
  if (!auth.user) return;
  decidingId.value = requestId;
  withdrawalError.value = '';
  withdrawalSuccess.value = '';
  try {
    await api('/withdrawalapprovals', {
      method: 'POST',
      body: { requestId, approverId: auth.user.id, decision },
    });
    withdrawalSuccess.value = `Withdrawal ${decision}.`;
    await load();
  } catch (error) {
    withdrawalError.value = error instanceof Error ? error.message : 'Could not record your decision.';
  } finally {
    decidingId.value = null;
  }
}

async function createDue() {
  if (!auth.user) return;
  submitting.value = true;
  duesError.value = '';
  duesSuccess.value = '';
  try {
    await api<ContributionDue>('/contributiondues', {
      method: 'POST',
      body: {
        groupId: groupId.value,
        createdBy: auth.user.id,
        title: dueForm.title.trim(),
        amount: Number(dueForm.amount),
        dueDate: dueForm.dueDate,
      },
    });
    dueForm.title = '';
    dueForm.amount = '';
    dueForm.dueDate = '';
    duesSuccess.value = 'Mandatory contribution created.';
    await load();
  } catch (error) {
    duesError.value = error instanceof Error ? error.message : 'Could not create the contribution.';
  } finally {
    submitting.value = false;
  }
}

async function payDue(dueId: number) {
  const account = accounts.activeAccount as Account | null;
  if (!account) {
    duesError.value = 'Your personal account is not available.';
    return;
  }
  submitting.value = true;
  duesError.value = '';
  duesSuccess.value = '';
  try {
    await api(`/contributiondues/${dueId}/pay`, {
      method: 'POST',
      body: { accountId: account.id },
    });
    duesSuccess.value = 'Mandatory contribution paid.';
    await load();
  } catch (error) {
    duesError.value = error instanceof Error ? error.message : 'Could not pay the contribution.';
  } finally {
    submitting.value = false;
  }
}

function statusFor(due: DueStatus, userId: number | undefined) {
  return due.members.find((member) => member.userId === userId)?.status ?? 'PENDING';
}

function memberDisplayName(member: NonNullable<GroupWallet['members'][number]>) {
  return member.user?.nickname
    || [member.user?.firstName, member.user?.lastName].filter(Boolean).join(' ')
    || member.user?.fullName
    || `Member #${member.userId}`;
}

function memberDisplayNameById(userId: number) {
  const member = group.value?.members.find((item) => item.userId === userId);
  return member ? memberDisplayName(member) : `Member #${userId}`;
}

async function openMemberProfile(userId: number) {
  memberProfileLoading.value = true;
  memberProfileError.value = '';
  selectedMember.value = null;
  try {
    selectedMember.value = await api<PublicMemberProfile>(
      `/groupwallets/${groupId.value}/members/${userId}/public-profile`,
    );
  } catch (error) {
    memberProfileError.value = error instanceof Error
      ? error.message
      : 'Could not load this member profile.';
  } finally {
    memberProfileLoading.value = false;
  }
}

onMounted(load);
</script>

<template>
  <section class="mx-auto max-w-6xl">
    <NuxtLink class="mb-5 inline-block text-sm font-semibold text-primary" to="/groups">← All groups</NuxtLink>
    <p v-if="loading" class="panel p-8 text-slate-600">Loading group wallet…</p>
    <div v-else-if="pageError && !group" class="panel p-6 text-red-700" role="alert">{{ pageError }}</div>
    <template v-else-if="group">
      <header class="mb-7">
        <p class="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-primary">Group wallet</p>
        <h1 class="text-3xl font-bold text-navy sm:text-4xl">{{ group.name }}</h1>
        <p class="mt-2 text-sm text-slate-600">Invite code: {{ group.inviteCode }}</p>
      </header>
      <div class="mb-7 grid gap-4 sm:grid-cols-3">
        <article class="panel p-5"><p class="text-sm text-slate-600">Balance</p><p class="mt-1 text-2xl font-bold text-navy">{{ formatPhp(group.balance) }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Members</p><p class="mt-1 text-2xl font-bold text-navy">{{ group.members.length }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Approvals required</p><p class="mt-1 text-2xl font-bold text-navy">{{ group.approvalsRequired }}</p></article>
      </div>
      <div class="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <form v-if="isMember" class="panel space-y-4 p-6" @submit.prevent="contribute">
          <div><h2 class="text-lg font-bold text-navy">Contribute to this wallet</h2><p class="mt-1 text-sm text-slate-600">Funds are moved from your personal account.</p></div>
          <p v-if="contributeError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ contributeError }}</p>
          <p v-if="contributeSuccess" class="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ contributeSuccess }}</p>
          <p v-if="accounts.activeAccount" class="text-sm text-slate-600">From personal balance: {{ formatPhp(accounts.activeAccount.balance) }}</p>
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="walletAmount" class="field" min="0.01" step="0.01" type="number" required></label>
          <button class="button-primary" :disabled="submitting || !accounts.activeAccount" type="submit">{{ submitting ? 'Submitting…' : 'Contribute' }}</button>
        </form>

        <section class="panel p-6">
          <h2 class="mb-4 text-lg font-bold text-navy">Members</h2>
          <ul class="divide-y divide-slate-200">
            <li v-for="member in group.members" :key="member.id" class="flex items-center justify-between gap-3 py-3 text-sm">
              <button class="text-left font-semibold text-navy hover:text-primary" type="button" @click="openMemberProfile(member.userId)">
                {{ memberDisplayName(member) }}{{ member.userId === auth.user?.id ? ' (you)' : '' }}
              </button>
              <span class="rounded-full bg-primary-soft px-3 py-1 font-semibold capitalize text-primary">{{ member.role }}</span>
            </li>
          </ul>
          <p v-if="memberProfileLoading" class="mt-3 text-sm text-slate-600" role="status">Loading member profile…</p>
          <p v-if="memberProfileError" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ memberProfileError }}</p>
        </section>
      </div>

      <section v-if="isMember" class="panel mt-6 p-6">
        <header class="mb-4"><h2 class="text-xl font-bold text-navy">Group Withdrawal Requests</h2><p class="mt-1 text-sm text-slate-600">Requests for this wallet only. Requesters cannot approve their own request.</p></header>
        <p v-if="withdrawalError" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ withdrawalError }}</p>
        <p v-if="withdrawalSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ withdrawalSuccess }}</p>
        <form class="mb-6 grid gap-4 border-b border-slate-200 pb-6 sm:grid-cols-2" @submit.prevent="requestWithdrawal">
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="requestForm.amount" class="field" min="0.01" step="0.01" type="number" required></label>
          <p class="self-center text-sm text-slate-600">Approved funds are credited to the requester’s personal NexusBank balance.</p>
          <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">Purpose<input v-model.trim="requestForm.purpose" class="field" maxlength="250" required></label>
          <div class="sm:col-span-2"><button class="button-primary" :disabled="submitting" type="submit">{{ submitting ? 'Submitting…' : 'Request withdrawal' }}</button></div>
        </form>
        <div v-if="pendingRequests.length" class="space-y-4">
          <article v-for="request in pendingRequests" :key="request.id" class="rounded-xl border border-slate-200 p-4">
            <div class="flex flex-wrap justify-between gap-3">
              <div><h3 class="font-bold text-navy">Request #{{ request.id }} · {{ formatPhp(request.amount) }}</h3><p class="mt-1 text-sm text-slate-600">{{ request.purpose }}</p></div>
              <span class="text-sm font-semibold text-primary">{{ request.approvals.filter((item) => item.decision === 'approved').length }} of {{ request.approvalsRequiredSnapshot }} approvals</span>
            </div>
            <div v-if="request.requestedBy !== auth.user?.id && auth.user?.role.toLowerCase() !== 'admin'" class="mt-3 flex gap-2">
              <button class="btn" :disabled="decidingId === request.id" type="button" @click="decide(request.id, 'approved')">Approve</button>
              <button class="btn btn-secondary" :disabled="decidingId === request.id" type="button" @click="decide(request.id, 'rejected')">Reject</button>
            </div>
          </article>
        </div>
        <p v-else class="text-sm text-slate-600">There are no pending withdrawal requests for this group.</p>
      </section>

      <section class="panel mt-6 p-6">
        <header class="mb-5"><h2 class="text-xl font-bold text-navy">Mandatory Contributions</h2><p class="mt-1 text-sm text-slate-600">Per-member payment status for this group wallet.</p></header>
        <p v-if="duesError" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ duesError }}</p>
        <p v-if="duesSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ duesSuccess }}</p>
        <form v-if="isOwner" class="mb-6 grid gap-4 border-b border-slate-200 pb-6 sm:grid-cols-3" @submit.prevent="createDue">
          <label class="block space-y-2 text-sm font-semibold text-navy">Title<input v-model.trim="dueForm.title" class="field" maxlength="100" required></label>
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="dueForm.amount" class="field" min="0.01" step="0.01" type="number" required></label>
          <label class="block space-y-2 text-sm font-semibold text-navy">Due date<input v-model="dueForm.dueDate" class="field" type="date" required></label>
          <div class="sm:col-span-3"><button class="button-primary" :disabled="submitting" type="submit">{{ submitting ? 'Creating…' : 'Set mandatory contribution' }}</button></div>
        </form>
        <p v-else-if="!isMember" class="text-sm text-slate-600">Only group members can view or pay mandatory contributions.</p>
        <div v-if="dues.length" class="space-y-5">
          <article v-for="due in dues" :key="due.id" class="overflow-x-auto rounded-xl border border-slate-200 p-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div><h3 class="font-bold text-navy">{{ due.title }}</h3><p class="text-sm text-slate-600">{{ formatPhp(due.amount) }} · Due {{ new Date(due.dueDate).toLocaleDateString() }}</p></div>
              <button v-if="isMember && statusFor(due, auth.user?.id) !== 'PAID'" class="btn" :disabled="submitting" type="button" @click="payDue(due.id)">Pay from personal balance</button>
            </div>
            <table class="min-w-full text-left text-sm">
              <thead class="text-xs uppercase text-slate-500"><tr><th class="py-2 pr-4">Member</th><th class="py-2">Status</th></tr></thead>
              <tbody class="divide-y divide-slate-100"><tr v-for="member in due.members" :key="member.userId"><td class="py-2 pr-4 text-navy">{{ memberDisplayNameById(member.userId) }}{{ member.userId === auth.user?.id ? ' (you)' : '' }}</td><td class="py-2 font-semibold" :class="member.status === 'PAID' ? 'text-green-700' : member.status === 'OVERDUE' ? 'text-red-700' : 'text-amber-700'">{{ member.status }}</td></tr></tbody>
            </table>
          </article>
        </div>
        <p v-else class="text-sm text-slate-600">No mandatory contributions have been set for this group.</p>
      </section>
    </template>
    <div v-if="selectedMember" class="fixed inset-0 z-[200] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" @click.self="selectedMember = null">
      <section class="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl" aria-labelledby="public-profile-title" aria-modal="true" role="dialog">
        <div class="flex items-start justify-between gap-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.18em] text-primary">Group member</p>
            <h2 id="public-profile-title" class="mt-2 text-2xl font-bold text-navy">{{ selectedMember.nickname || selectedMember.fullName }}</h2>
          </div>
          <button class="rounded-full px-3 py-1 text-slate-500 hover:bg-slate-100" type="button" aria-label="Close profile" @click="selectedMember = null">×</button>
        </div>
        <dl class="mt-5 space-y-4 text-sm">
          <div><dt class="font-semibold text-slate-500">Full name</dt><dd class="mt-1 text-navy">{{ selectedMember.fullName }}</dd></div>
          <div><dt class="font-semibold text-slate-500">Program</dt><dd class="mt-1 text-navy">{{ selectedMember.program || 'Not provided' }}</dd></div>
          <div><dt class="font-semibold text-slate-500">Year level</dt><dd class="mt-1 text-navy">{{ selectedMember.yearLevel || 'Not provided' }}</dd></div>
          <div><dt class="font-semibold text-slate-500">Bio</dt><dd class="mt-1 whitespace-pre-wrap text-navy">{{ selectedMember.bio || 'No bio yet.' }}</dd></div>
          <div><dt class="font-semibold text-slate-500">Group role</dt><dd class="mt-1 capitalize text-navy">{{ selectedMember.groupRole }}</dd></div>
        </dl>
      </section>
    </div>
  </section>
</template>
