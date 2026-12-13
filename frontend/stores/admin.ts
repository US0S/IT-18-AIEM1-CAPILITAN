import type {
  AdminGroupOverview,
  AdminOverview,
  AuditLog,
  GroupWallet,
  LedgerTransaction,
  TransactionDetail,
} from '~/types/api';
import type { AdminUserProfile, AuthUser } from '~/types/auth';
import { transactionItems } from '~/utils/transaction-response';

export const useAdminStore = defineStore('admin', () => {
  const api = useApi();
  const users = ref<AuthUser[]>([]);
  const groups = ref<GroupWallet[]>([]);
  const transactions = ref<LedgerTransaction[]>([]);
  const auditLogs = ref<AuditLog[]>([]);
  const xenditBalance = ref<unknown>(null);
  const overview = ref<AdminOverview | null>(null);

  async function fetchOverview() {
    overview.value = await api<AdminOverview>('/admin/overview');
    return overview.value;
  }

  async function fetchUsers() {
    users.value = await api<AuthUser[]>('/users');
    return users.value;
  }

  async function createAdmin(input: {
    nickname?: string;
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  }) {
    const user = await api<AuthUser>('/users', {
      method: 'POST',
      body: { ...input, role: 'ADMIN' },
    });
    users.value = [user, ...users.value.filter((existing) => existing.id !== user.id)];
    return user;
  }

  async function fetchUserProfile(userId: number) {
    return await api<AdminUserProfile>(`/users/${userId}/profile`);
  }

  async function setUserActive(userId: number, isActive: boolean) {
    const updated = await api<{ id: number; isActive: boolean }>(`/users/${userId}/status`, {
      method: 'PATCH',
      body: { isActive },
    });
    const user = users.value.find((item) => item.id === userId);
    if (user) user.isActive = updated.isActive;
    return updated;
  }

  async function fetchGroups() {
    groups.value = await api<GroupWallet[]>('/groupwallets');
    return groups.value;
  }

  async function fetchGroupOverview(groupId: number) {
    return await api<AdminGroupOverview>(`/groupwallets/${groupId}/admin-overview`);
  }

  async function fetchTransactions() {
    const response = await api<unknown>('/transactions');
    transactions.value = transactionItems(response);
    return transactions.value;
  }

  async function fetchTransactionDetail(transactionId: number) {
    return await api<TransactionDetail>(`/transactions/${transactionId}`);
  }

  async function fetchAuditLogs() {
    auditLogs.value = await api<AuditLog[]>('/auditlogs');
    return auditLogs.value;
  }

  async function verifyAuditChain() {
    return await api('/auditlogs/verify');
  }

  async function fetchXenditBalance() {
    xenditBalance.value = await api('/xendit/balance');
    return xenditBalance.value;
  }

  return {
    users,
    groups,
    transactions,
    auditLogs,
    xenditBalance,
    overview,
    fetchOverview,
    fetchUsers,
    createAdmin,
    fetchUserProfile,
    setUserActive,
    fetchGroups,
    fetchGroupOverview,
    fetchTransactions,
    fetchTransactionDetail,
    fetchAuditLogs,
    verifyAuditChain,
    fetchXenditBalance,
  };
});
