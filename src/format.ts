const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

const shortDate = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** Formats an amount in cents as US dollars, e.g. 150000 → "$1,500.00". */
export function formatMoney(cents: number) {
  return money.format(cents / 100);
}

/** Formats a `YYYY-MM-DD` date as e.g. "Dec 6, 2026", without time-zone shifts. */
export function formatDate(date: string) {
  return shortDate.format(new Date(`${date}T00:00:00`));
}

function isoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Today's local date as `YYYY-MM-DD`. */
export function today() {
  return isoDate(new Date());
}

/** The `YYYY-MM-DD` date the given number of days after `date`. */
export function addDays(date: string, days: number) {
  const result = new Date(`${date}T00:00:00`);
  result.setDate(result.getDate() + days);
  return isoDate(result);
}

/** Parses a positive amount with up to two decimals into cents; anything else gives `null`. */
export function amountToCents(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

/** The amount in cents as an editable decimal string, e.g. 150000 → "1500.00". */
export function centsToAmount(cents: number) {
  return (cents / 100).toFixed(2);
}
