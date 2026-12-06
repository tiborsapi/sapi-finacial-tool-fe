import type { CategoryTotal } from './incomeApi';

export interface CategoryShare extends CategoryTotal {
  /** Exact share of the overall total, 0-100. */
  percent: number;
}

/** Same hues as the category badges in the income table. */
export const CATEGORY_COLORS: Record<string, string> = {
  Salary: '#1c8b68',
  Freelance: '#9983c6',
  Investments: '#d49b4e',
  Business: '#789bc7',
  Other: '#a8858d',
};

export const FALLBACK_CATEGORY_COLOR = '#b9c0c6';

export function categoryColor(category: string) {
  return CATEGORY_COLORS[category] ?? FALLBACK_CATEGORY_COLOR;
}

/**
 * Share of each category in the overall total: `category_total / total * 100`.
 * A zero (or negative) total yields no shares, so nothing is divided by zero.
 */
export function categoryShares(
  categories: CategoryTotal[],
  totalCents: number,
): CategoryShare[] {
  if (!(totalCents > 0)) return [];
  return categories.map((item) => ({
    ...item,
    percent: (item.total_cents / totalCents) * 100,
  }));
}

/** Percentages are displayed with one decimal place, e.g. `82.1%`. */
export function formatPercent(percent: number) {
  return `${percent.toFixed(1)}%`;
}

export function describePeriod(from: string, to: string) {
  if (from && to) return `${from} to ${to}`;
  if (from) return `From ${from}`;
  if (to) return `Up to ${to}`;
  return 'All time';
}
