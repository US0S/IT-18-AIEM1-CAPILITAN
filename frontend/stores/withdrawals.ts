import type { WithdrawalRequest } from '~/types/api';
import type { AuthUser } from '~/types/auth';

interface CreateWithdrawalInput {
  groupId: number;
  amount: number;
  purpose: string;
}

export const useWithdrawalsStore = defineStore('withdrawals', () => {
  const api = useApi();
  const auth = useAuthStore();
  const requests = ref<WithdrawalRequest[]>([]);
  const loading = ref(false);

  async function fetchRequests() {
    loading.value = true;
    try {
      requests.value = await api<WithdrawalRequest[]>('/withdrawalrequests');
      return requests.value;
    } finally {
      loading.value = false;
    }
  }

  async function createRequest(input: CreateWithdrawalInput) {
    if (!auth.user) throw new Error('Sign in before requesting a withdrawal.');
    const request = await api<WithdrawalRequest>('/withdrawalrequests', {
      method: 'POST',
      body: input,
    });
    requests.value = [request, ...requests.value];
    return request;
  }

  async function decide(requestId: number, decision: 'approved' | 'rejected') {
    const user = auth.user as AuthUser | null;
    if (!user) throw new Error('Sign in before deciding on a withdrawal.');
    return await api(`/withdrawalapprovals`, {
      method: 'POST',
      body: { requestId, approverId: user.id, decision },
    });
  }

  return { requests, loading, fetchRequests, createRequest, decide };
});
