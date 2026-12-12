<script setup lang="ts">
import type { Account, ContributionDue, GroupWallet, WithdrawalRequest } from '~/types/api';

definePageMeta({ middleware: 'auth' });

const SECTION_PAGE_SIZE = 5;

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

interface MemberKickRequest {
  id: number;
  groupId: number;
  targetUserId: number;
  initiatedBy: number;
  reason: string | null;
  approvalsRequired: number;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  targetUser: {
    id: number;
    firstName: string | null;
    lastName: string | null;
    fullName: string;
    nickname: string | null;
  };
  initiator: {
    id: number;
    firstName: string | null;
    lastName: string | null;
    fullName: string;
    nickname: string | null;
  };
  approvals: Array<{ voterId: number; decision: 'APPROVE' | 'REJECT' }>;
  approvalCount: number;
  currentUserVoted: boolean;
}

const route = useRoute();
const auth = useAuthStore();
const api = useApi();
const { downloadGroupWalletReceipt } = useReceiptDownload();
const accounts = useAccountsStore();
const group = ref<GroupWallet | null>(null);
const requests = ref<WithdrawalRequest[]>([]);
const kickRequests = ref<MemberKickRequest[]>([]);
const dues = ref<DueStatus[]>([]);
const membersCurrentPage = ref(1);
const pendingWithdrawalsCurrentPage = ref(1);
const resolvedWithdrawalsCurrentPage = ref(1);
const duesCurrentPage = ref(1);
const dueMemberPages = reactive<Record<number, number>>({});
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
const memberError = ref('');
const memberSuccess = ref('');
const inviteCodeCopied = ref(false);
const inviteCodeCopyError = ref('');
const editWalletOpen = ref(false);
const editWalletSaving = ref(false);
const editWalletError = ref('');
const editWalletSuccess = ref('');
const kickTarget = ref<NonNullable<GroupWallet['members'][number]> | null>(null);
const kickReason = ref('');
const kickSubmitting = ref(false);
const groupId = computed(() => Number(route.params.id));
const walletAmount = ref('');
const selectedMember = ref<PublicMemberProfile | null>(null);
const selectedMemberUserId = ref<number | null>(null);
const memberProfileLoading = ref(false);
const isOwner = computed(() =>
  Boolean(group.value && auth.user && group.value.ownerId === auth.user.id),
);
const isAuthority = computed(() =>
  isOwner.value ||
  Boolean(group.value?.members.find(
    (member) => member.userId === auth.user?.id,
  )?.role.toLowerCase() === 'admin'),
);
const isMember = computed(() =>
  Boolean(
    group.value &&
    auth.user &&
    auth.user.role.toLowerCase() !== 'admin' &&
    group.value.members.some((member) => member.userId === auth.user?.id),
  ),
);
const isArchived = computed(() =>
  Boolean(group.value && group.value.status.toLowerCase() !== 'active'),
);
const pendingRequests = computed(() => requests.value.filter((request) => request.status === 'pending'));
const resolvedRequests = computed(() =>
  requests.value.filter((request) =>
    ['approved', 'rejected'].includes(request.status),
  ),
);
const membersPage = computed(() => {
  const start = (membersCurrentPage.value - 1) * SECTION_PAGE_SIZE;
  return (group.value?.members ?? []).slice(start, start + SECTION_PAGE_SIZE);
});
const pendingWithdrawalsPage = computed(() => {
  const start = (pendingWithdrawalsCurrentPage.value - 1) * SECTION_PAGE_SIZE;
  return pendingRequests.value.slice(start, start + SECTION_PAGE_SIZE);
});
const resolvedWithdrawalsPage = computed(() => {
  const start = (resolvedWithdrawalsCurrentPage.value - 1) * SECTION_PAGE_SIZE;
  return resolvedRequests.value.slice(start, start + SECTION_PAGE_SIZE);
});
const duesPage = computed(() => {
  const start = (duesCurrentPage.value - 1) * SECTION_PAGE_SIZE;
  return dues.value.slice(start, start + SECTION_PAGE_SIZE);
});

const requestForm = reactive({
  amount: '',
  purpose: '',
});
const dueForm = reactive({ title: '', amount: '', dueDate: '' });
const editWalletForm = reactive({ name: '', approvalsRequired: 2 });
const decidingId = ref<number | null>(null);
const votingKickId = ref<number | null>(null);

function sectionTotalPages(totalItems: number) {
  return Math.max(1, Math.ceil(totalItems / SECTION_PAGE_SIZE));
}

function dueMemberPage(due: DueStatus) {
  const currentPage = Math.min(
    dueMemberPages[due.id] ?? 1,
    sectionTotalPages(due.members.length),
  );
  const start = (currentPage - 1) * SECTION_PAGE_SIZE;
  return due.members.slice(start, start + SECTION_PAGE_SIZE);
}

watch(
  () => group.value?.members.length ?? 0,
  (count) => {
    membersCurrentPage.value = Math.min(
      membersCurrentPage.value,
      sectionTotalPages(count),
    );
  },
);
watch(
  () => pendingRequests.value.length,
  (count) => {
    pendingWithdrawalsCurrentPage.value = Math.min(
      pendingWithdrawalsCurrentPage.value,
      sectionTotalPages(count),
    );
  },
);
watch(
  () => resolvedRequests.value.length,
  (count) => {
    resolvedWithdrawalsCurrentPage.value = Math.min(
      resolvedWithdrawalsCurrentPage.value,
      sectionTotalPages(count),
    );
  },
);
watch(
  () => dues.value.length,
  (count) => {
    duesCurrentPage.value = Math.min(
      duesCurrentPage.value,
      sectionTotalPages(count),
    );
  },
);
watch(
  () => dues.value.map((due) => ({ id: due.id, totalMembers: due.members.length })),
  (dueCounts) => {
    const dueIds = new Set(dueCounts.map((due) => due.id));
    for (const dueId of Object.keys(dueMemberPages)) {
      if (!dueIds.has(Number(dueId))) delete dueMemberPages[Number(dueId)];
    }
    for (const due of dueCounts) {
      dueMemberPages[due.id] = Math.min(
        dueMemberPages[due.id] ?? 1,
        sectionTotalPages(due.totalMembers),
      );
    }
  },
);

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

  const [accountResult, withdrawalResult, dueResult, kickResult] = await Promise.allSettled([
    accounts.fetchAccounts(),
    api<WithdrawalRequest[]>(`/withdrawalrequests?groupId=${groupId.value}`),
    api<{ dues: DueStatus[] }>(`/contributiondues/${groupId.value}/status`),
    isMember.value
      ? api<MemberKickRequest[]>(`/groupmembers/${groupId.value}/kick-requests`)
      : Promise.resolve([] as MemberKickRequest[]),
  ]);
  if (accountResult.status === 'fulfilled') {
    contributeError.value = accountResult.value.some((account: Account) => account.status === 'active')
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
  if (kickResult.status === 'fulfilled') {
    kickRequests.value = kickResult.value;
    memberError.value = '';
  } else {
    memberError.value = kickResult.reason instanceof Error
      ? kickResult.reason.message
      : 'Could not load member kick requests.';
  }
}

async function requestWithdrawal() {
  if (isArchived.value) {
    withdrawalError.value = 'Archived group wallets cannot submit withdrawal requests.';
    return;
  }
  if (Number(requestForm.amount) > Number(group.value?.balance ?? 0)) {
    withdrawalError.value = 'Withdrawal amount cannot exceed the group wallet balance.';
    return;
  }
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
  if (isArchived.value) {
    contributeError.value = 'Archived group wallets cannot accept contributions.';
    return;
  }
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
    await load();
    const updatedRequest = requests.value.find((request) => request.id === requestId);
    if (updatedRequest?.status === 'approved') {
      withdrawalSuccess.value = `Withdrawal approved and settled! ${formatPhp(updatedRequest.amount)} has been credited to the requester's personal NexusBank account.`;
    } else if (updatedRequest?.status === 'rejected') {
      withdrawalSuccess.value = 'Withdrawal rejected.';
    } else {
      withdrawalSuccess.value = 'Your withdrawal decision was recorded.';
    }
  } catch (error) {
    withdrawalError.value = error instanceof Error ? error.message : 'Could not record your decision.';
  } finally {
    decidingId.value = null;
  }
}

async function createDue() {
  if (isArchived.value) {
    duesError.value = 'Archived group wallets cannot create contribution dues.';
    return;
  }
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
  if (isArchived.value) {
    duesError.value = 'Archived group wallets cannot accept contribution payments.';
    return;
  }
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
  selectedMemberUserId.value = userId;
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

async function copyInviteCode() {
  if (!group.value) return;
  inviteCodeCopied.value = false;
  inviteCodeCopyError.value = '';
  try {
    await navigator.clipboard.writeText(group.value.inviteCode);
    inviteCodeCopied.value = true;
  } catch {
    inviteCodeCopyError.value = 'Could not copy the invitation code. Please copy it manually.';
  }
}

function openWalletEditor() {
  if (!group.value || !isAuthority.value) return;
  editWalletForm.name = group.value.name;
  editWalletForm.approvalsRequired =
    group.value.configuredApprovalsRequired ?? group.value.approvalsRequired;
  editWalletError.value = '';
  editWalletSuccess.value = '';
  editWalletOpen.value = true;
}

async function saveWalletSettings() {
  if (!group.value || !isAuthority.value) return;
  editWalletSaving.value = true;
  editWalletError.value = '';
  editWalletSuccess.value = '';
  try {
    group.value = await api<GroupWallet>(`/groupwallets/${groupId.value}`, {
      method: 'PATCH',
      body: {
        name: editWalletForm.name.trim(),
        approvalsRequired: editWalletForm.approvalsRequired,
      },
    });
    editWalletOpen.value = false;
    editWalletSuccess.value = 'Group wallet settings updated.';
  } catch (error) {
    editWalletError.value = error instanceof Error
      ? error.message
      : 'Could not update group wallet settings.';
  } finally {
    editWalletSaving.value = false;
  }
}

async function quitGroup() {
  if (!group.value || isOwner.value) return;
  if (!window.confirm('Quit this group wallet?')) return;
  try {
    await api(`/groupwallets/${groupId.value}/leave`, { method: 'POST' });
    await navigateTo('/groups');
  } catch (error) {
    memberError.value = error instanceof Error
      ? error.message
      : 'Could not leave the group wallet.';
  }
}

async function terminateGroup() {
  if (!group.value || !isOwner.value) return;
  if (!window.confirm('Terminate this group wallet permanently?')) return;
  try {
    await api(`/groupwallets/${groupId.value}/terminate`, { method: 'POST' });
    await load();
  } catch (error) {
    pageError.value = error instanceof Error
      ? error.message
      : 'Could not terminate the group wallet.';
  }
}

async function deleteGroup() {
  if (!group.value || !isOwner.value || !isArchived.value) return;
  if (
    !window.confirm(
      `Delete archived group wallet "${group.value.name}"? This action cannot be undone.`,
    )
  ) {
    return;
  }
  try {
    await api(`/groupwallets/${groupId.value}`, { method: 'DELETE' });
    await navigateTo('/groups');
  } catch (error) {
    pageError.value =
      error instanceof Error
        ? error.message
        : 'Could not delete the group wallet.';
  }
}

async function changeMemberRole(userId: number, role: 'ADMIN' | 'MEMBER') {
  try {
    await api(`/groupmembers/${groupId.value}/members/${userId}/role`, {
      method: 'PATCH',
      body: { role },
    });
    selectedMember.value = null;
    memberSuccess.value = role === 'ADMIN'
      ? 'Group admin appointed.'
      : 'Group admin demoted.';
    await load();
  } catch (error) {
    memberError.value = error instanceof Error
      ? error.message
      : 'Could not change the member role.';
  }
}

function beginKick(member: NonNullable<GroupWallet['members'][number]>) {
  if (!isAuthority.value || member.userId === group.value?.ownerId) return;
  kickTarget.value = member;
  kickReason.value = '';
  memberError.value = '';
}

async function submitKickRequest() {
  if (!group.value || !kickTarget.value || !isAuthority.value) return;
  kickSubmitting.value = true;
  memberError.value = '';
  memberSuccess.value = '';
  try {
    const result = await api<MemberKickRequest & { direct?: boolean }>(
      `/groupmembers/${groupId.value}/kick-requests`,
      {
        method: 'POST',
        body: {
          targetUserId: kickTarget.value.userId,
          ...(kickReason.value.trim() && { reason: kickReason.value.trim() }),
        },
      },
    );
    const targetName = memberDisplayName(kickTarget.value);
    kickTarget.value = null;
    kickReason.value = '';
    memberSuccess.value = result.direct
      ? `${targetName} was removed immediately.`
      : `A kick request for ${targetName} is pending authority approval.`;
    await load();
  } catch (error) {
    memberError.value = error instanceof Error
      ? error.message
      : 'Could not create the member kick request.';
  } finally {
    kickSubmitting.value = false;
  }
}

async function voteOnKickRequest(
  requestId: number,
  decision: 'APPROVE' | 'REJECT',
) {
  votingKickId.value = requestId;
  memberError.value = '';
  memberSuccess.value = '';
  try {
    const result = await api<MemberKickRequest>(
      `/groupmembers/kick-requests/${requestId}/vote`,
      { method: 'POST', body: { decision } },
    );
    memberSuccess.value = result.status === 'APPROVED'
      ? `${kickUserName(result.targetUser)} was removed from the group.`
      : result.status === 'REJECTED'
        ? 'The kick request was rejected.'
        : `Your ${decision.toLowerCase()} vote was recorded.`;
    await load();
  } catch (error) {
    memberError.value = error instanceof Error
      ? error.message
      : 'Could not record your kick request vote.';
  } finally {
    votingKickId.value = null;
  }
}

async function cancelKickRequest(requestId: number) {
  memberError.value = '';
  memberSuccess.value = '';
  try {
    await api(`/groupmembers/kick-requests/${requestId}`, {
      method: 'DELETE',
    });
    memberSuccess.value = 'Kick request cancelled.';
    await load();
  } catch (error) {
    memberError.value = error instanceof Error
      ? error.message
      : 'Could not cancel the kick request.';
  }
}

function kickMemberName(request: MemberKickRequest) {
  return kickUserName(request.targetUser);
}

function kickUserName(user: MemberKickRequest['targetUser']) {
  return user.nickname
    || [user.firstName, user.lastName]
      .filter(Boolean)
      .join(' ')
    || user.fullName
    || `Member #${user.id}`;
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
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h1 class="text-3xl font-bold text-navy sm:text-4xl">{{ group.name }}</h1>
          <div class="flex flex-wrap gap-2">
            <button class="btn" type="button" @click="downloadGroupWalletReceipt(group)">
              Download Receipt
            </button>
            <button v-if="isAuthority" class="btn" type="button" @click="openWalletEditor">
              Edit wallet
            </button>
            <button v-if="isMember && !isOwner" class="btn btn-secondary" type="button" @click="quitGroup">
              Quit group
            </button>
            <button
              v-if="isOwner && !isArchived"
              class="rounded-lg border border-red-200 px-3 py-2 font-semibold text-red-700"
              :disabled="Number(group.balance) !== 0"
              type="button"
              @click="terminateGroup"
            >
              Terminate group wallet
            </button>
            <button
              v-if="isOwner && isArchived"
              class="rounded-lg border border-red-300 bg-red-50 px-3 py-2 font-semibold text-red-700"
              :disabled="Number(group.balance) !== 0"
              type="button"
              @click="deleteGroup"
            >
              Delete group wallet
            </button>
          </div>
        </div>
        <div class="mt-3 flex flex-wrap items-center gap-2">
          <span class="rounded-full bg-primary-soft px-3 py-1.5 font-mono text-sm font-semibold text-primary">
            Invitation code: {{ group.inviteCode }}
          </span>
          <button class="btn" type="button" @click="copyInviteCode">
            {{ inviteCodeCopied ? 'Copied!' : 'Copy code' }}
          </button>
        </div>
        <p v-if="inviteCodeCopyError" class="mt-2 text-sm text-red-700" role="alert">{{ inviteCodeCopyError }}</p>
        <p v-else-if="inviteCodeCopied" class="mt-2 text-sm text-green-700" role="status">Invitation code copied.</p>
      </header>
      <p v-if="editWalletSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">
        {{ editWalletSuccess }}
      </p>
      <form v-if="editWalletOpen && isAuthority" class="panel mb-6 space-y-4 p-6" @submit.prevent="saveWalletSettings">
        <div>
          <h2 class="text-lg font-bold text-navy">Edit group wallet</h2>
          <p class="mt-1 text-sm text-slate-600">
            Runtime approvals automatically cap at the number of eligible members (total members minus one).
          </p>
        </div>
        <p v-if="editWalletError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ editWalletError }}
        </p>
        <div class="grid gap-4 sm:grid-cols-2">
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Group name
            <input v-model.trim="editWalletForm.name" class="field" minlength="2" maxlength="100" required>
          </label>
          <label class="block space-y-2 text-sm font-semibold text-navy">
            Configured approvals
            <input v-model.number="editWalletForm.approvalsRequired" class="field" min="1" step="1" type="number" required>
          </label>
        </div>
        <div class="flex gap-2">
          <button class="button-primary" :disabled="editWalletSaving" type="submit">
            {{ editWalletSaving ? 'Saving…' : 'Save changes' }}
          </button>
          <button class="btn btn-secondary" :disabled="editWalletSaving" type="button" @click="editWalletOpen = false">
            Cancel
          </button>
        </div>
      </form>
      <p
        v-if="isArchived"
        class="mb-7 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-slate-700"
        role="status"
      >
        This group wallet is archived. Contributions and new withdrawals are disabled.
      </p>
      <div class="mb-7 grid gap-4 sm:grid-cols-3">
        <article class="panel p-5"><p class="text-sm text-slate-600">Balance</p><p class="mt-1 text-2xl font-bold text-navy">{{ formatPhp(group.balance) }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Members</p><p class="mt-1 text-2xl font-bold text-navy">{{ group.members.length }}</p></article>
        <article class="panel p-5"><p class="text-sm text-slate-600">Approvals required</p><p class="mt-1 text-2xl font-bold text-navy">{{ group.approvalsRequired }}</p></article>
      </div>
      <div class="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <form v-if="isMember && !isArchived" class="panel space-y-4 p-6" @submit.prevent="contribute">
          <div><h2 class="text-lg font-bold text-navy">Contribute to this wallet</h2><p class="mt-1 text-sm text-slate-600">Funds are moved from your personal account.</p></div>
          <p v-if="contributeError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ contributeError }}</p>
          <p v-if="contributeSuccess" class="rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ contributeSuccess }}</p>
          <p v-if="accounts.activeAccount" class="text-sm text-slate-600">From personal balance: {{ formatPhp(accounts.activeAccount.balance) }}</p>
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="walletAmount" class="field" min="0.01" step="0.01" type="number" required></label>
          <button class="button-primary" :disabled="submitting || !accounts.activeAccount" type="submit">{{ submitting ? 'Submitting…' : 'Contribute' }}</button>
        </form>

        <section class="panel p-6">
          <h2 class="mb-4 text-lg font-bold text-navy">Members</h2>
          <p v-if="memberError" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
            {{ memberError }}
          </p>
          <p v-if="memberSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">
            {{ memberSuccess }}
          </p>
          <ul class="divide-y divide-slate-200">
            <li v-for="member in membersPage" :key="member.id" class="flex items-center justify-between gap-3 py-3 text-sm">
              <div class="flex min-w-0 items-center gap-2">
                <button class="truncate text-left font-semibold text-navy hover:text-primary" type="button" @click="openMemberProfile(member.userId)">
                  {{ memberDisplayName(member) }}{{ member.userId === auth.user?.id ? ' (you)' : '' }}
                </button>
                <span class="shrink-0 rounded-full bg-primary-soft px-3 py-1 font-semibold capitalize text-primary">{{ member.role }}</span>
              </div>
              <button
                v-if="isAuthority && member.userId !== group.ownerId && member.role.toLowerCase() !== 'owner'"
                class="rounded-lg border border-red-200 px-3 py-1.5 font-semibold text-red-700 transition hover:bg-red-50"
                type="button"
                @click.stop="beginKick(member)"
              >
                Kick
              </button>
            </li>
          </ul>
          <TablePagination
            :current-page="membersCurrentPage"
            :page-size="SECTION_PAGE_SIZE"
            :total-items="group.members.length"
            item-label="members"
            :hide-when-single-page="true"
            @page-change="membersCurrentPage = $event"
          />
          <section v-if="kickRequests.length" class="mt-6 border-t border-slate-200 pt-5">
            <h3 class="mb-3 text-sm font-bold text-navy">Pending kick requests</h3>
            <ul class="space-y-3">
              <li v-for="request in kickRequests" :key="request.id" class="rounded-xl border border-slate-200 p-4">
                <div class="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p class="font-semibold text-navy">
                      Kick {{ kickMemberName(request) }} · {{ request.approvalCount }} of {{ request.approvalsRequired }} approvals
                    </p>
                    <p class="mt-1 text-xs text-slate-600">
                      Initiated by {{ request.initiator.nickname || request.initiator.fullName }}
                    </p>
                    <p v-if="request.reason" class="mt-2 text-sm text-slate-600">{{ request.reason }}</p>
                  </div>
                  <button
                    v-if="isAuthority"
                    class="text-sm font-semibold text-red-700 hover:underline"
                    type="button"
                    @click="cancelKickRequest(request.id)"
                  >
                    Cancel
                  </button>
                </div>
                <div
                  v-if="isMember && auth.user?.id !== request.targetUserId && !request.currentUserVoted"
                  class="mt-3 flex gap-2"
                >
                  <button
                    class="btn"
                    :disabled="votingKickId === request.id"
                    type="button"
                    @click="voteOnKickRequest(request.id, 'APPROVE')"
                  >
                    Approve
                  </button>
                  <button
                    class="btn btn-secondary"
                    :disabled="votingKickId === request.id"
                    type="button"
                    @click="voteOnKickRequest(request.id, 'REJECT')"
                  >
                    Reject
                  </button>
                </div>
                <p v-else-if="request.currentUserVoted" class="mt-3 text-xs text-slate-500">
                  Your vote has been recorded.
                </p>
                <p v-else-if="auth.user?.id === request.targetUserId" class="mt-3 text-xs text-slate-500">
                  You cannot vote on a request to remove yourself.
                </p>
              </li>
            </ul>
          </section>
          <p v-else-if="isMember" class="mt-5 border-t border-slate-200 pt-4 text-sm text-slate-600">
            There are no pending kick requests.
          </p>
          <p v-if="memberProfileLoading" class="mt-3 text-sm text-slate-600" role="status">Loading member profile…</p>
          <p v-if="memberProfileError" class="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ memberProfileError }}</p>
        </section>
      </div>

      <section v-if="isMember" class="panel mt-6 p-6">
        <header class="mb-4"><h2 class="text-xl font-bold text-navy">Group Withdrawal Requests</h2><p class="mt-1 text-sm text-slate-600">Requests for this wallet only. Requesters cannot approve their own request.</p></header>
        <p v-if="withdrawalError" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ withdrawalError }}</p>
        <p v-if="withdrawalSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ withdrawalSuccess }}</p>
        <form v-if="!isArchived" class="mb-6 grid gap-4 border-b border-slate-200 pb-6 sm:grid-cols-2" @submit.prevent="requestWithdrawal">
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="requestForm.amount" class="field" :max="Number(group.balance)" min="0.01" step="0.01" type="number" required></label>
          <p class="self-center text-sm text-slate-600">Approved funds are credited to the requester’s personal NexusBank balance.</p>
          <label class="block space-y-2 text-sm font-semibold text-navy sm:col-span-2">Purpose<input v-model.trim="requestForm.purpose" class="field" maxlength="250" required></label>
          <div class="sm:col-span-2"><button class="button-primary" :disabled="submitting" type="submit">{{ submitting ? 'Submitting…' : 'Request withdrawal' }}</button></div>
        </form>
        <div v-if="pendingRequests.length" class="space-y-4">
          <article v-for="request in pendingWithdrawalsPage" :key="request.id" class="rounded-xl border border-slate-200 p-4">
            <div class="flex flex-wrap justify-between gap-3">
              <div><h3 class="font-bold text-navy">Request #{{ request.id }} · {{ formatPhp(request.amount) }}</h3><p class="mt-1 text-sm text-slate-600">{{ request.purpose }}</p></div>
              <div class="text-right text-xs font-semibold text-primary">
                <p>Admin approvals: {{ request.adminApprovalsCount ?? 0 }} / {{ request.requiredAdminApprovals ?? 0 }}</p>
                <p>Member approvals: {{ request.memberApprovalsCount ?? 0 }} / {{ request.requiredMemberApprovals ?? 0 }}</p>
              </div>
            </div>
            <div v-if="request.requestedBy !== auth.user?.id && auth.user?.role.toLowerCase() !== 'admin'" class="mt-3 flex gap-2">
              <button class="btn" :disabled="decidingId === request.id" type="button" @click="decide(request.id, 'approved')">Approve</button>
              <button class="btn btn-secondary" :disabled="decidingId === request.id" type="button" @click="decide(request.id, 'rejected')">Reject</button>
            </div>
          </article>
        </div>
        <p v-else class="text-sm text-slate-600">There are no pending withdrawal requests for this group.</p>
        <details class="mt-5 rounded-xl border border-slate-200 p-4">
          <summary class="cursor-pointer font-bold text-navy">Multi-Party Governance Rules</summary>
          <div class="mt-3 overflow-x-auto text-xs text-slate-600">
            <table class="min-w-full text-left"><thead><tr><th class="p-2">Authorities / Requester</th><th class="p-2">Admin approvals</th><th class="p-2">Member approvals</th></tr></thead><tbody>
              <tr><td class="p-2">A=1 / Member</td><td class="p-2">1</td><td class="p-2">ceil(60% × M)</td></tr>
              <tr><td class="p-2">A=1 / Authority</td><td class="p-2">0</td><td class="p-2">ceil(80% × M)</td></tr>
              <tr><td class="p-2">A=2 / Member</td><td class="p-2">2</td><td class="p-2">ceil(60% × M)</td></tr>
              <tr><td class="p-2">A=2 / Authority</td><td class="p-2">1</td><td class="p-2">ceil(80% × M)</td></tr>
              <tr><td class="p-2">A=3 / Any</td><td class="p-2">2</td><td class="p-2">ceil(60% × M)</td></tr>
              <tr><td class="p-2">A≥4 / Any</td><td class="p-2">3</td><td class="p-2">ceil(60% × M)</td></tr>
            </tbody></table>
          </div>
        </details>
        <TablePagination
          :current-page="pendingWithdrawalsCurrentPage"
          :page-size="SECTION_PAGE_SIZE"
          :total-items="pendingRequests.length"
          item-label="requests"
          :hide-when-single-page="true"
          @page-change="pendingWithdrawalsCurrentPage = $event"
        />
        <div class="mt-6 border-t border-slate-200 pt-5">
          <h3 class="mb-3 text-lg font-bold text-navy">Resolved Withdrawal History</h3>
          <div v-if="resolvedRequests.length" class="space-y-3">
            <article
              v-for="request in resolvedWithdrawalsPage"
              :key="request.id"
              class="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-slate-200 p-4"
            >
              <div>
                <h4 class="font-bold text-navy">Request #{{ request.id }} · {{ formatPhp(request.amount) }}</h4>
                <p class="mt-1 text-sm text-slate-600">{{ request.purpose }}</p>
              </div>
              <span
                class="rounded-full px-3 py-1 text-xs font-bold"
                :class="request.status === 'approved' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'"
              >
                {{ request.status.toUpperCase() }}
              </span>
            </article>
          </div>
          <p v-else class="text-sm text-slate-600">There is no resolved withdrawal history for this group.</p>
          <TablePagination
            :current-page="resolvedWithdrawalsCurrentPage"
            :page-size="SECTION_PAGE_SIZE"
            :total-items="resolvedRequests.length"
            item-label="requests"
            :hide-when-single-page="true"
            @page-change="resolvedWithdrawalsCurrentPage = $event"
          />
        </div>
      </section>

      <section class="panel mt-6 p-6">
        <header class="mb-5"><h2 class="text-xl font-bold text-navy">Mandatory Contributions</h2><p class="mt-1 text-sm text-slate-600">Per-member payment status for this group wallet.</p></header>
        <p v-if="duesError" class="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">{{ duesError }}</p>
        <p v-if="duesSuccess" class="mb-4 rounded-lg bg-green-50 p-3 text-sm text-green-800" role="status">{{ duesSuccess }}</p>
        <form v-if="isAuthority && !isArchived" class="mb-6 grid gap-4 border-b border-slate-200 pb-6 sm:grid-cols-3" @submit.prevent="createDue">
          <label class="block space-y-2 text-sm font-semibold text-navy">Title<input v-model.trim="dueForm.title" class="field" maxlength="100" required></label>
          <label class="block space-y-2 text-sm font-semibold text-navy">Amount (PHP)<input v-model="dueForm.amount" class="field" min="0.01" step="0.01" type="number" required></label>
          <label class="block space-y-2 text-sm font-semibold text-navy">Due date<input v-model="dueForm.dueDate" class="field" type="date" required></label>
          <div class="sm:col-span-3"><button class="button-primary" :disabled="submitting" type="submit">{{ submitting ? 'Creating…' : 'Set mandatory contribution' }}</button></div>
        </form>
        <p v-else-if="!isMember" class="text-sm text-slate-600">Only group members can view or pay mandatory contributions.</p>
        <div v-if="dues.length" class="space-y-5">
          <article v-for="due in duesPage" :key="due.id" class="overflow-x-auto rounded-xl border border-slate-200 p-4">
            <div class="mb-3 flex flex-wrap items-center justify-between gap-3">
              <div><h3 class="font-bold text-navy">{{ due.title }}</h3><p class="text-sm text-slate-600">{{ formatPhp(due.amount) }} · Due {{ new Date(due.dueDate).toLocaleDateString() }}</p></div>
              <button v-if="isMember && !isArchived && statusFor(due, auth.user?.id) !== 'PAID'" class="btn" :disabled="submitting" type="button" @click="payDue(due.id)">Pay from personal balance</button>
            </div>
            <table class="min-w-full text-left text-sm">
              <thead class="text-xs uppercase text-slate-500"><tr><th class="py-2 pr-4">Member</th><th class="py-2">Status</th></tr></thead>
              <tbody class="divide-y divide-slate-100"><tr v-for="member in dueMemberPage(due)" :key="member.userId"><td class="py-2 pr-4 text-navy">{{ memberDisplayNameById(member.userId) }}{{ member.userId === auth.user?.id ? ' (you)' : '' }}</td><td class="py-2 font-semibold" :class="member.status === 'PAID' ? 'text-green-700' : member.status === 'OVERDUE' ? 'text-red-700' : 'text-amber-700'">{{ member.status }}</td></tr></tbody>
            </table>
            <TablePagination
              :current-page="dueMemberPages[due.id] ?? 1"
              :page-size="SECTION_PAGE_SIZE"
              :total-items="due.members.length"
              item-label="members"
              :hide-when-single-page="true"
              @page-change="dueMemberPages[due.id] = $event"
            />
          </article>
        </div>
        <p v-else class="text-sm text-slate-600">No mandatory contributions have been set for this group.</p>
        <TablePagination
          :current-page="duesCurrentPage"
          :page-size="SECTION_PAGE_SIZE"
          :total-items="dues.length"
          item-label="contributions"
          :hide-when-single-page="true"
          @page-change="duesCurrentPage = $event"
        />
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
        <div v-if="isAuthority" class="mt-5 flex gap-2">
          <button
            v-if="selectedMember.groupRole.toLowerCase() === 'member'"
            class="button-primary"
            type="button"
            @click="changeMemberRole(selectedMemberUserId ?? 0, 'ADMIN')"
          >
            Appoint as Admin
          </button>
          <button
            v-if="isOwner && selectedMember.groupRole.toLowerCase() === 'admin'"
            class="btn btn-secondary"
            type="button"
            @click="changeMemberRole(selectedMemberUserId ?? 0, 'MEMBER')"
          >
            Demote to Member
          </button>
        </div>
      </section>
    </div>
    <div v-if="kickTarget && isAuthority" class="fixed inset-0 z-[210] flex items-center justify-center bg-slate-950/50 p-4" role="presentation" @click.self="kickTarget = null">
      <form class="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl" aria-labelledby="kick-request-title" aria-modal="true" role="dialog" @submit.prevent="submitKickRequest">
        <div>
          <p class="text-xs font-bold uppercase tracking-[0.18em] text-red-700">Member removal</p>
          <h2 id="kick-request-title" class="mt-2 text-2xl font-bold text-navy">
            Request to kick {{ memberDisplayName(kickTarget) }}?
          </h2>
          <p class="mt-2 text-sm text-slate-600">
            The member is removed only after two eligible group members approve.
          </p>
        </div>
        <p v-if="memberError" class="rounded-lg bg-red-50 p-3 text-sm text-red-700" role="alert">
          {{ memberError }}
        </p>
        <label class="block space-y-2 text-sm font-semibold text-navy">
          Reason (optional)
          <textarea v-model.trim="kickReason" class="field min-h-24" maxlength="1000" />
        </label>
        <div class="flex justify-end gap-2">
          <button class="btn btn-secondary" :disabled="kickSubmitting" type="button" @click="kickTarget = null">
            Cancel
          </button>
          <button class="button-primary !bg-red-700 hover:!bg-red-800" :disabled="kickSubmitting" type="submit">
            {{ kickSubmitting ? 'Submitting…' : 'Submit kick request' }}
          </button>
        </div>
      </form>
    </div>
  </section>
</template>
