import type { ContributionDue, GroupWallet } from '~/types/api';
import type { AuthUser } from '~/types/auth';

interface CreateGroupInput {
  name: string;
  approvalsRequired: number;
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
      groups.value = await api<GroupWallet[]>('/groupwallets');
      return groups.value;
    } finally {
      loading.value = false;
    }
  }

  async function fetchGroup(id: number) {
    return await api<GroupWallet>(`/groupwallets/${id}`);
  }

  async function createGroup(input: CreateGroupInput) {
    const user = auth.user as AuthUser | null;
    if (!user) throw new Error('Sign in before creating a group wallet.');
    const inviteCode = `NXS-${globalThis.crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const group = await api<GroupWallet>('/groupwallets', {
      method: 'POST',
      body: { ...input, ownerId: user.id, inviteCode },
    });
    groups.value = [...groups.value, group];
    return group;
  }

  async function joinGroup(inviteCode: string) {
    return await api<GroupWallet>('/groupmembers/join', {
      method: 'POST',
      body: { inviteCode: inviteCode.trim() },
    });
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
