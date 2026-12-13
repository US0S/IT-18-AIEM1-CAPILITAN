import type { LedgerTransaction } from '~/types/api';

function isLedgerTransaction(value: unknown): value is LedgerTransaction {
  if (typeof value !== 'object' || value === null) return false;
  return (
    'id' in value &&
    typeof value.id === 'number' &&
    'type' in value &&
    typeof value.type === 'string' &&
    'amount' in value &&
    (typeof value.amount === 'number' || typeof value.amount === 'string') &&
    'status' in value &&
    typeof value.status === 'string'
  );
}

function isTransactionPage(value: unknown): value is { items: unknown[] } {
  return (
    typeof value === 'object' &&
    value !== null &&
    'items' in value &&
    Array.isArray(value.items)
  );
}

export function transactionItems(response: unknown): LedgerTransaction[] {
  const items = Array.isArray(response)
    ? response
    : isTransactionPage(response)
      ? response.items
      : null;

  if (!items || !items.every(isLedgerTransaction)) {
    throw new Error('The transactions API returned an unexpected response.');
  }
  return items;
}
