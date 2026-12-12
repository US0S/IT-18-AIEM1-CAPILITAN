import { jest } from '@jest/globals';

const createMockMethod = () =>
  jest.fn<(...args: unknown[]) => Promise<unknown>>();

const createMockModel = () => ({
  aggregate: createMockMethod(),
  count: createMockMethod(),
  create: createMockMethod(),
  delete: createMockMethod(),
  deleteMany: createMockMethod(),
  findFirst: createMockMethod(),
  findMany: createMockMethod(),
  findUnique: createMockMethod(),
  findUniqueOrThrow: createMockMethod(),
  groupBy: createMockMethod(),
  update: createMockMethod(),
  updateMany: createMockMethod(),
  upsert: createMockMethod(),
});

export function createMockPrismaService() {
  const prisma = {
    account: createMockModel(),
    auditLog: createMockModel(),
    contributionDue: createMockModel(),
    contributionPayment: createMockModel(),
    emailVerification: createMockModel(),
    groupMember: createMockModel(),
    groupWallet: createMockModel(),
    memberKickApproval: createMockModel(),
    memberKickRequest: createMockModel(),
    receipt: createMockModel(),
    revokedToken: createMockModel(),
    savingsVault: createMockModel(),
    transaction: createMockModel(),
    user: createMockModel(),
    withdrawalApproval: createMockModel(),
    withdrawalRequest: createMockModel(),
    $connect: jest.fn(),
    $disconnect: jest.fn(),
    $executeRaw: jest.fn(),
    $queryRaw: jest.fn(),
    $transaction: jest.fn<(operation: unknown) => Promise<unknown>>(),
  };

  prisma.$transaction.mockImplementation(async (operation: unknown) => {
    if (typeof operation === 'function') {
      return Reflect.apply(operation, undefined, [prisma]);
    }
    if (Array.isArray(operation)) return Promise.all(operation);
    throw new TypeError('$transaction expects a callback or promise array');
  });

  return prisma;
}

export function createMockXenditService() {
  return {
    cashIn: jest.fn(),
    cashOut: jest.fn(),
    getBalance: jest.fn(),
    getTransactions: jest.fn(),
    handleWebhook: jest.fn(),
    reconcileCashOuts: jest.fn(),
    recordPaymentAudit: jest.fn(),
    syncCashIn: jest.fn(),
    submitApprovedGroupWithdrawal: jest.fn(),
  };
}

export function createMockConfigService(values: Record<string, unknown> = {}) {
  return {
    get: jest.fn(
      (key: string, defaultValue?: unknown) => values[key] ?? defaultValue,
    ),
    getOrThrow: jest.fn((key: string) => {
      const value = values[key];
      if (value === undefined) throw new Error(`Missing config value: ${key}`);
      return value;
    }),
  };
}
