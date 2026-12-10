export const XENDIT_INVOICE_DEFAULTS = {
  currency: 'PHP',
  description: 'NexusBank personal account cash-in',
  successReturnUrl: 'http://localhost:3001/cash-in?status=success',
  failureReturnUrl: 'http://localhost:3001/cash-in?status=failed',
  durationSeconds: 86400,
} as const;
