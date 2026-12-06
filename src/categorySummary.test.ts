import { describe, expect, it } from 'vitest';
import {
  categoryColor,
  categoryShares,
  describePeriod,
  FALLBACK_CATEGORY_COLOR,
  formatPercent,
} from './categorySummary';
import type { CategoryTotal } from './incomeApi';

const categories: CategoryTotal[] = [
  { category: 'Salary', total_cents: 420050, count: 1 },
  { category: 'Freelance', total_cents: 90025, count: 2 },
  { category: 'Other', total_cents: 2000, count: 1 },
];

describe('categoryShares', () => {
  it('computes category_total / total * 100 for every category', () => {
    const shares = categoryShares(categories, 512075);

    expect(shares.map((share) => share.category)).toEqual(['Salary', 'Freelance', 'Other']);
    expect(shares[0].percent).toBeCloseTo(82.029, 3);
    expect(shares[1].percent).toBeCloseTo(17.5804, 3);
    expect(shares[2].percent).toBeCloseTo(0.3906, 3);
  });

  it('adds up to the whole', () => {
    const shares = categoryShares(categories, 512075);
    expect(shares.reduce((sum, share) => sum + share.percent, 0)).toBeCloseTo(100, 9);
  });

  it('keeps the amount and count of each category', () => {
    const [first] = categoryShares(categories, 512075);
    expect(first).toMatchObject({ total_cents: 420050, count: 1 });
  });

  it('does not divide by zero when the total is zero', () => {
    expect(categoryShares([], 0)).toEqual([]);
    expect(categoryShares(categories, 0)).toEqual([]);
  });

  it('ignores a negative total instead of producing negative shares', () => {
    expect(categoryShares(categories, -1)).toEqual([]);
  });
});

describe('formatPercent', () => {
  it('shows one decimal place', () => {
    expect(formatPercent(82.029)).toBe('82.0%');
    expect(formatPercent(0.3906)).toBe('0.4%');
    expect(formatPercent(100)).toBe('100.0%');
    expect(formatPercent(0)).toBe('0.0%');
  });

  it('may differ from 100% in total because of rounding', () => {
    const thirds = categoryShares(
      [
        { category: 'Salary', total_cents: 1, count: 1 },
        { category: 'Other', total_cents: 1, count: 1 },
        { category: 'Business', total_cents: 1, count: 1 },
      ],
      3,
    );
    const displayed = thirds.reduce((sum, share) => sum + Number(formatPercent(share.percent).slice(0, -1)), 0);
    expect(displayed).toBeCloseTo(99.9, 5);
  });
});

describe('categoryColor', () => {
  it('uses a distinct colour per known category', () => {
    const colors = ['Salary', 'Freelance', 'Investments', 'Business', 'Other'].map(categoryColor);
    expect(new Set(colors).size).toBe(5);
  });

  it('falls back for an unknown category', () => {
    expect(categoryColor('Mystery')).toBe(FALLBACK_CATEGORY_COLOR);
  });
});

describe('describePeriod', () => {
  it('states clearly when no date range is set', () => {
    expect(describePeriod('', '')).toBe('All time');
  });

  it('describes open and closed ranges', () => {
    expect(describePeriod('2026-01-01', '2026-01-31')).toBe('2026-01-01 to 2026-01-31');
    expect(describePeriod('2026-01-01', '')).toBe('From 2026-01-01');
    expect(describePeriod('', '2026-01-31')).toBe('Up to 2026-01-31');
  });
});
