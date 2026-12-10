import type { AuditLog, GroupWallet, LedgerTransaction } from '~/types/api';
import type { AuthUser } from '~/types/auth';

export const useAdminStore = defineStore('admin', () => {
  const api = useApi();
  const users = ref<AuthUser[]>([]);
  const groups = ref<GroupWallet[]>([]);
  const transactions = ref<LedgerTransaction[]>([]);
  const auditLogs = ref<AuditLog[]>([]);
  const xenditBalance = ref<unknown>(null);

  async function fetchUsers() {
    users.value = await api<AuthUser[]>('/users');
    return users.value;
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

  async function fetchTransactions() {
    transactions.value = await api<LedgerTransaction[]>('/transactions');
    return transactions.value;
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
    fetchUsers,
    setUserActive,
    fetchGroups,
    fetchTransactions,
    fetchAuditLogs,
    verifyAuditChain,
    fetchXenditBalance,
  };
});
