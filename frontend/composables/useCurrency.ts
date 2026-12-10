export function formatPhp(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';

  const decimal = typeof value === 'number'
    ? (Number.isFinite(value) ? value.toFixed(2) : '')
    : value.trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(decimal);
  if (!match) return '—';

  const sign = match[1];
  const wholePart = match[2];
  const fraction = match[3] ?? '';
  if (sign === undefined || wholePart === undefined) return '—';
  let cents = BigInt((fraction + '00').slice(0, 2));
  if (fraction.length > 2 && fraction[2] !== undefined && fraction[2] >= '5') cents += 1n;
  let whole = BigInt(wholePart);
  if (cents >= 100n) {
    whole += 1n;
    cents -= 100n;
  }

  const groupedWhole = new Intl.NumberFormat('en-PH').format(whole);
  const formattedCents = cents.toString().padStart(2, '0');
  return `${sign ? '-' : ''}₱${groupedWhole}.${formattedCents}`;
}
