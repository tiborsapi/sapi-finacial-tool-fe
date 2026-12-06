import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import CategorySummaryChart from './CategorySummaryChart';
import type { IncomeSummary } from './incomeApi';

// PT-05: the chart and the category list must appear within 300 ms of the
// API response (mocked summary, local jsdom run, not a production SLO).
const RENDER_BUDGET_MS = 300;

const summary: IncomeSummary = {
  from: '2026-01-01',
  to: '2026-12-31',
  total_cents: 1_000_000,
  by_category: [
    { category: 'Salary', total_cents: 600_000, count: 12 },
    { category: 'Freelance', total_cents: 200_000, count: 40 },
    { category: 'Business', total_cents: 100_000, count: 8 },
    { category: 'Investments', total_cents: 60_000, count: 5 },
    { category: 'Other', total_cents: 40_000, count: 3 },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('CategorySummaryChart performance', () => {
  it(`renders the chart and legend within ${RENDER_BUDGET_MS} ms after the API response`, async () => {
    let resolveFetch: (value: Response) => void = () => undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    );

    render(<CategorySummaryChart from="2026-01-01" to="2026-12-31" />);

    const startedAt = performance.now();
    resolveFetch({ ok: true, status: 200, json: async () => summary } as Response);
    await screen.findByRole('img', { name: 'Pie chart of income by category' });
    await screen.findByRole('list', { name: 'Category breakdown' });
    const elapsed = performance.now() - startedAt;

    expect(document.querySelectorAll('.chart-legend li')).toHaveLength(5);
    expect(elapsed).toBeLessThan(RENDER_BUDGET_MS);
  });
});
