/** Money formatting shared by the pages. Amounts are integer cents. */
const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const plain = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$12.50" for USD (and unknown), "1,250.00 lei" for RON. */
export function formatMoney(cents: number, currency = 'USD') {
  return currency === 'RON' ? `${plain.format(cents / 100)} lei` : usd.format(cents / 100);
}

/** Several currencies are shown side by side, never added together. */
export function formatTotals(totals: { currency: string; total_cents: number }[] | undefined, fallbackCents: number) {
  if (!totals || totals.length === 0) return formatMoney(fallbackCents);
  return totals.map((t) => formatMoney(t.total_cents, t.currency)).join(' + ');
}
