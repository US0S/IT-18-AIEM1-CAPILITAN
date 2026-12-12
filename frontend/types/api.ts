export type DecimalValue = string | number;

export interface Account {
  id: number;
  userId: number;
  accountNumber: string;
  balance: DecimalValue;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SavingsVault {
  id: number;
  userId: number;
  name: string;
  balance: DecimalValue;
  interestRate: DecimalValue;
  lastAccruedAt: string;
  status: string;
  createdAt?: string;
}

export interface GroupMember {
  id: number;
  groupId: number;
  userId: number;
  role: string;
  user?: {
    id?: number;
    firstName: string | null;
    lastName: string | null;
    fullName: string;
    nickname: string | null;
    email?: string;
    role?: string;
    isActive?: boolean;
    program?: string | null;
    yearLevel?: string | null;
    bio?: string | null;
  };
}

export interface GroupWallet {
  id: number;
  name: string;
  ownerId: number;
  inviteCode: string;
  approvalsRequired: number;
  configuredApprovalsRequired?: number;
  balance: DecimalValue;
  status: string;
  members: GroupMember[];
  ownerName?: string;
  totalMembers?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface LedgerTransaction {
  id: number;
  type: string;
  amount: DecimalValue;
  status: string;
  paymentStatus?: string | null;
  accountId?: number | null;
  groupId?: number | null;
  contributionId?: number | null;
  withdrawalRequestId?: number | null;
  referenceNo?: string | null;
  createdAt?: string;
  withdrawalRequest?: { purpose: string } | null;
  contribution?: { title: string } | null;
  account?: {
    user?: {
      fullName?: string;
      firstName?: string | null;
      lastName?: string | null;
      nickname?: string | null;
      email?: string;
    };
  } | null;
  group?: { id: number; name: string } | null;
}

export interface AdminGroupOverview extends GroupWallet {
  ownerName: string;
  totalMembers: number;
  totalContributions: DecimalValue;
  totalWithdrawals: DecimalValue;
  groupTransactions: Array<{
    id: number;
    type: string;
    amount: DecimalValue;
    status: string;
    referenceNo: string | null;
    createdAt: string;
    userName: string | null;
    purposeOrDescription: string | null;
  }>;
}

export interface TransactionDetail {
  id: number;
  scope: 'PERSONAL' | 'GROUP';
  type: string;
  amount: DecimalValue;
  status: 'COMPLETED' | 'PENDING' | 'FAILED';
  referenceNo: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  accountOrWalletName: string | null;
  userName: string | null;
  groupName: string | null;
  accountNumber: string | null;
  vaultName: string | null;
  purposeOrDescription: string | null;
  paymentChannel: string | null;
  externalReference: string | null;
  statusNote: string | null;
}

export interface WithdrawalApproval {
  id: number;
  requestId: number;
  approverId: number;
  decision: 'approved' | 'rejected';
  decidedAt?: string;
}

export interface WithdrawalRequest {
  id: number;
  groupId: number;
  requestedBy: number;
  amount: DecimalValue;
  purpose: string;
  status: string;
  approvalsRequiredSnapshot: number;
  effectiveApprovalCount?: number;
  requiredAdminApprovals?: number;
  requiredMemberApprovals?: number;
  adminApprovalsCount?: number;
  memberApprovalsCount?: number;
  payoutChannel?: string | null;
  payoutAccountNumber?: string | null;
  approvals: WithdrawalApproval[];
  createdAt: string;
}

export interface ContributionDue {
  id: number;
  groupId: number;
  title: string;
  amount: DecimalValue;
  dueDate: string;
  createdBy: number;
}

export interface AuditLog {
  id: number;
  userId?: number | null;
  action: string;
  entityType?: string | null;
  entityId?: number | null;
  hash?: string | null;
  user?: {
    id: number;
    fullName: string;
    firstName: string | null;
    lastName: string | null;
    nickname: string | null;
    role: string;
  };
  details?: unknown;
  createdAt?: string;
}

export interface AdminOverview {
  users: {
    total: number;
    activeMembers: number;
    deactivatedAccounts: number;
    administrators: number;
  };
  funds: {
    personalAccountBalances: DecimalValue;
    savingsVaultBalances: DecimalValue;
    groupWalletBalances: DecimalValue;
    totalSystemFunds: DecimalValue;
  };
  transactions: {
    total: number;
    statuses: Record<
      'completed' | 'pending' | 'failed',
      { count: number; volume: DecimalValue }
    >;
    categories: Record<
      | 'cashIn'
      | 'cashOut'
      | 'deposits'
      | 'withdrawals'
      | 'groupContributions'
      | 'groupWithdrawals'
      | 'savingsVaultActivity',
      { count: number; volume: DecimalValue }
    >;
  };
  contributions: {
    total: number;
    paid: number;
    pending: number;
    overdue: number;
  };
  governance: {
    totalGroupWallets: number;
    activeGroupWallets: number;
    archivedGroupWallets: number;
    averageMembersPerGroup: number;
    pendingWithdrawalRequests: number;
    totalAuditEvents: number;
  };
}

export interface PaymentResult {
  transactionId: number;
  referenceNo: string | null;
  paymentStatus: string;
  status?: string;
  invoiceId?: string | null;
  invoiceUrl?: string | null;
  paymentAction: { type: 'REDIRECT'; url: string } | null;
}
