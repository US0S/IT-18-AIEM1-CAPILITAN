export const XENDIT_INVOICE_DEFAULTS = {
  currency: 'PHP',
  description: 'NexusBank personal account cash-in',
  successReturnPath: '/cash-in?status=success',
  failureReturnPath: '/cash-in?status=failed',
  durationSeconds: 86400,
} as const;
