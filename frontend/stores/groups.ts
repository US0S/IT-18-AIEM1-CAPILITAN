import type { ContributionDue, GroupWallet } from '~/types/api';
import type { AuthUser } from '~/types/auth';

interface CreateGroupInput {
  name: string;
  approvalsRequired: number;
}

function isGroupWallet(value: unknown): value is GroupWallet {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'id' in value &&
    typeof value.id === 'number' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'ownerId' in value &&
    typeof value.ownerId === 'number' &&
    'inviteCode' in value &&
    typeof value.inviteCode === 'string' &&
    'approvalsRequired' in value &&
    typeof value.approvalsRequired === 'number' &&
    'balance' in value &&
    (typeof value.balance === 'number' || typeof value.balance === 'string') &&
    'status' in value &&
    typeof value.status === 'string' &&
    'members' in value &&
    Array.isArray(value.members)
  );
}

function isGroupWalletPage(value: unknown): value is { items: unknown[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray(value.items)
  );
}

function groupWalletItems(response: unknown): GroupWallet[] {
  const items = Array.isArray(response)
    ? response
    : isGroupWalletPage(response)
      ? response.items
      : null;
  if (!items || !items.every(isGroupWallet)) {
    throw new Error('The group-wallet API returned an unexpected response.');
  }
  return items;
}

function normalizeGroup(group: GroupWallet): GroupWallet {
  const members = Array.isArray(group.members) ? group.members : [];
  const configuredApprovalsRequired =
    group.configuredApprovalsRequired ?? group.approvalsRequired;

  return {
    ...group,
    members,
    configuredApprovalsRequired,
    approvalsRequired: Math.min(configuredApprovalsRequired, members.length),
    totalMembers: group.totalMembers ?? members.length,
  };
}

interface CreateDueInput {
  groupId: number;
  title: string;
  amount: number;
  dueDate: string;
}

export const useGroupsStore = defineStore('groups', () => {
  const api = useApi();
  const auth = useAuthStore();
  const groups = ref<GroupWallet[]>([]);
  const dues = ref<ContributionDue[]>([]);
  const loading = ref(false);

  async function fetchGroups() {
    loading.value = true;
    try {
      const response = await api<unknown>('/groupwallets');
      const fetched = groupWalletItems(response);
      groups.value = fetched.map(normalizeGroup);
      return groups.value;
    } finally {
      loading.value = false;
    }
  }

  async function fetchGroup(id: number) {
    const group = await api<GroupWallet>(`/groupwallets/${id}`);
    return normalizeGroup(group);
  }

  async function createGroup(input: CreateGroupInput) {
    const user = auth.user as AuthUser | null;
    if (!user) throw new Error('Sign in before creating a group wallet.');
    const inviteCode = `NXS-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const group = await api<GroupWallet>('/groupwallets', {
      method: 'POST',
      body: { ...input, ownerId: user.id, inviteCode },
    });
    const normalized = normalizeGroup(group);
    groups.value = [...groups.value, normalized];
    return normalized;
  }

  async function joinGroup(inviteCode: string) {
    const group = await api<GroupWallet>('/groupmembers/join', {
      method: 'POST',
      body: { inviteCode: inviteCode.trim() },
    });
    return normalizeGroup(group);
  }

  async function fetchDues() {
    dues.value = await api<ContributionDue[]>('/contributiondues');
    return dues.value;
  }

  async function createDue(input: CreateDueInput) {
    const user = auth.user as AuthUser | null;
    if (!user) throw new Error('Sign in before creating a contribution due.');
    const due = await api<ContributionDue>('/contributiondues', {
      method: 'POST',
      body: { ...input, createdBy: user.id },
    });
    dues.value = [...dues.value, due];
    return due;
  }

  async function payDue(id: number, accountId: number) {
    return await api('/contributiondues/' + id + '/pay', {
      method: 'POST',
      body: { accountId },
    });
  }

  async function dueStatus(id: number) {
    return await api(`/contributiondues/${id}/status`);
  }

  return {
    groups,
    dues,
    loading,
    fetchGroups,
    fetchGroup,
    createGroup,
    joinGroup,
    fetchDues,
    createDue,
    payDue,
    dueStatus,
  };
});
