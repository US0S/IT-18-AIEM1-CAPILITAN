import type { AdminGroupOverview, TransactionDetail } from '~/types/api';

function escapeHtml(value: unknown): string {
  return String(value ?? '—')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatReceiptType(type: unknown): string {
  const normalized = String(type ?? '').toLowerCase();
  const labels: Record<string, string> = {
    cash_in: 'Deposit',
    deposit: 'Deposit',
    cash_out: 'Withdrawal',
    account_withdrawal: 'Withdrawal',
    vault_deposit: 'Vault Deposit',
    vault_withdrawal: 'Vault Withdrawal',
    vault_interest: 'Vault Interest',
    contribution: 'Contribution',
    contribution_payment: 'Contribution Payment',
    group_cash_out: 'Group Withdrawal',
    group_withdrawal: 'Group Withdrawal',
  };
  return labels[normalized] || String(type ?? '—');
}

function downloadHtml(fileName: string, body: string) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(fileName)}</title>
  <style>body{font-family:Arial,sans-serif;color:#183153;max-width:820px;margin:32px auto;padding:24px}h1{margin:0}header,footer{border-bottom:2px solid #183153;padding-bottom:12px}footer{border:0;border-top:1px solid #ccd4e0;margin-top:24px;padding-top:12px;color:#64748b;font-size:12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}.item{border:1px solid #dbe3ee;border-radius:8px;padding:10px}.item b{display:block;color:#64748b;font-size:11px;text-transform:uppercase}@media print{body{margin:0}}</style></head>
  <body><header><h1>NexusBank</h1><p>Official receipt · Caraga State University academic simulation</p></header>${body}<footer>NexusBank is an academic project for ITE 18 – AIEM1 at Caraga State University. Demo transactions only; no real money is used.</footer></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function useReceiptDownload() {
  function downloadTransactionReceipt(tx: TransactionDetail) {
    const body = `<h2>Transaction Receipt</h2><div class="grid">
      ${[
        ['Type', formatReceiptType(tx.type)],
        ['Status', tx.status],
        ['Amount', `PHP ${Number(tx.amount).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`],
        ['Date / Time', tx.createdAt ? new Date(tx.createdAt).toLocaleString() : '—'],
        ['Scope', tx.scope],
        ['Account / Wallet Name', tx.accountOrWalletName],
        ['Account Number', tx.accountNumber],
        ['Savings Vault', tx.vaultName],
        ['Payment Channel', tx.paymentChannel],
        ['Purpose', tx.purposeOrDescription],
        ['Gateway Reference', tx.externalReference],
        ['Reference No', tx.referenceNo],
        ['Idempotency Key', tx.idempotencyKey],
      ].map(([label, value]) => `<div class="item"><b>${escapeHtml(label)}</b>${escapeHtml(value)}</div>`).join('')}
    </div>`;
    downloadHtml(`NexusBank-Transaction-${tx.referenceNo || tx.id}.html`, body);
  }

  function downloadGroupWalletReceipt(group: AdminGroupOverview | Record<string, any>) {
    const members = Array.isArray(group.members) ? group.members : [];
    const ledger = Array.isArray(group.groupTransactions) ? group.groupTransactions : [];
    const owner = members.find((member: any) => member.role?.toLowerCase() === 'owner');
    const admins = members.filter((member: any) => member.role?.toLowerCase() === 'admin');
    const body = `<h2>Group Wallet Receipt</h2><div class="grid">
      ${[
        ['Group Name', group.name],
        ['Wallet ID', group.id],
        ['Status', group.status],
        ['Invite Code', group.inviteCode],
        ['Owner', owner?.user?.fullName || group.ownerName || '—'],
        ['Admins', admins.map((member: any) => member.user?.fullName || 'Admin').join(', ') || 'None'],
        ['Total Members', group.totalMembers ?? members.length],
        ['Current Balance', `PHP ${Number(group.balance).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`],
        ['Governance Threshold', group.approvalsRequired],
      ].map(([label, value]) => `<div class="item"><b>${escapeHtml(label)}</b>${escapeHtml(value)}</div>`).join('')}
    </div><h3>Recent Group Ledger</h3>${ledger.length ? `<div class="grid">${ledger.slice(0, 20).map((tx: any) => `<div class="item"><b>${escapeHtml(tx.referenceNo || tx.type)}</b>${escapeHtml(tx.createdAt)} · ${escapeHtml(tx.type)} · PHP ${escapeHtml(tx.amount)} · ${escapeHtml(tx.status)}</div>`).join('')}</div>` : '<p>No recent ledger entries.</p>'}`;
    downloadHtml(`NexusBank-Group-${group.id}.html`, body);
  }

  return { downloadTransactionReceipt, downloadGroupWalletReceipt };
}
