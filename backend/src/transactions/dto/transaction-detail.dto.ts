export type TransactionDetailStatus = 'COMPLETED' | 'PENDING' | 'FAILED';

export interface TransactionDetailDto {
  id: number;
  scope: 'PERSONAL' | 'GROUP';
  type: string;
  amount: string;
  status: TransactionDetailStatus;
  referenceNo: string | null;
  idempotencyKey: string | null;
  createdAt: Date;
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
