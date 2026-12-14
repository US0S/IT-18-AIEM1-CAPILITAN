export const XENDIT_INVOICE_DEFAULTS = {
  currency: 'PHP',
  description: 'NexusBank personal account cash-in',
  successReturnPath: '/deposit?status=success',
  failureReturnPath: '/deposit?status=failed',
  durationSeconds: 86400,
} as const;
