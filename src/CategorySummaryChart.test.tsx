import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import CategorySummaryChart from './CategorySummaryChart';
import type { IncomeSummary } from './incomeApi';

const fetchMock = vi.fn<typeof fetch>();

const sample: IncomeSummary = {
  from: '2026-01-01',
  to: '2026-01-31',
  total_cents: 512075,
  by_category: [
    { category: 'Salary', total_cents: 420050, count: 1 },
    { category: 'Freelance', total_cents: 90025, count: 2 },
    { category: 'Other', total_cents: 2000, count: 1 },
  ],
};

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function legendRow(category: string) {
  const list = screen.getByRole('list', { name: 'Category breakdown' });
  const row = list.querySelector<HTMLElement>(`li[data-category="${category}"]`);
  if (!row) throw new Error(`No legend row for ${category}`);
  return row;
}

beforeEach(() => {
  fetchMock.mockResolvedValue(response(sample));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('CategorySummaryChart', () => {
  it('shows a loading state before the summary arrives', async () => {
    fetchMock.mockReturnValue(new Promise(() => undefined));
    render(<CategorySummaryChart from="" to="" />);

    expect((await screen.findByRole('status')).textContent).toContain('Loading');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('renders a slice and a legend row with amount and percentage per category', async () => {
    render(<CategorySummaryChart from="2026-01-01" to="2026-01-31" />);

    const salary = within(await waitFor(() => legendRow('Salary')));
    expect(salary.getByText('Salary')).toBeTruthy();
    expect(salary.getByText('$4,200.50')).toBeTruthy();
    expect(salary.getByText('82.0%')).toBeTruthy();

    const freelance = within(legendRow('Freelance'));
    expect(freelance.getByText('$900.25')).toBeTruthy();
    expect(freelance.getByText('17.6%')).toBeTruthy();

    const other = within(legendRow('Other'));
    expect(other.getByText('$20.00')).toBeTruthy();
    expect(other.getByText('0.4%')).toBeTruthy();

    const chart = screen.getByRole('img', { name: 'Pie chart of income by category' });
    expect(chart.querySelectorAll('[data-category]')).toHaveLength(3);
  });

  it('keeps the legend in the order returned by the API', async () => {
    render(<CategorySummaryChart from="" to="" />);
    await waitFor(() => legendRow('Salary'));

    const order = [...screen.getByRole('list', { name: 'Category breakdown' }).querySelectorAll('li')]
      .map((item) => item.getAttribute('data-category'));
    expect(order).toEqual(['Salary', 'Freelance', 'Other']);
  });

  it('draws a full circle for a single category', async () => {
    fetchMock.mockResolvedValue(
      response({
        from: null,
        to: null,
        total_cents: 1000,
        by_category: [{ category: 'Business', total_cents: 1000, count: 1 }],
      }),
    );
    render(<CategorySummaryChart from="" to="" />);

    await waitFor(() => legendRow('Business'));
    expect(within(legendRow('Business')).getByText('100.0%')).toBeTruthy();
    const chart = screen.getByRole('img');
    expect(chart.querySelectorAll('circle[data-category="Business"]')).toHaveLength(1);
    expect(chart.querySelectorAll('path')).toHaveLength(0);
  });

  it('shows an empty state instead of a chart when there is no income', async () => {
    fetchMock.mockResolvedValue(response({ from: null, to: null, total_cents: 0, by_category: [] }));
    render(<CategorySummaryChart from="" to="" />);

    expect((await screen.findByTestId('category-chart-empty')).textContent).toContain(
      'No income in this period',
    );
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('treats a zero total as empty and does not render NaN percentages', async () => {
    fetchMock.mockResolvedValue(
      response({
        from: null,
        to: null,
        total_cents: 0,
        by_category: [{ category: 'Other', total_cents: 0, count: 1 }],
      }),
    );
    render(<CategorySummaryChart from="" to="" />);

    expect(await screen.findByTestId('category-chart-empty')).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
  });

  it('shows the API error message and lets the user retry', async () => {
    fetchMock.mockResolvedValueOnce(
      response({ error: 'The start date must be on or before the end date' }, 422),
    );
    render(<CategorySummaryChart from="2026-02-01" to="2026-01-01" />);

    expect((await screen.findByRole('alert')).textContent).toContain(
      'The start date must be on or before the end date',
    );
    expect(screen.queryByRole('img')).toBeNull();

    fetchMock.mockResolvedValueOnce(response(sample));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => legendRow('Salary'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('states the period: all time without dates, the range with dates', async () => {
    const { rerender } = render(<CategorySummaryChart from="" to="" />);
    await waitFor(() => legendRow('Salary'));
    expect(screen.getByTestId('category-chart').textContent).toContain('All time');

    rerender(<CategorySummaryChart from="2026-01-01" to="2026-01-31" />);
    await waitFor(() =>
      expect(screen.getByTestId('category-chart').textContent).toContain('2026-01-01 to 2026-01-31'),
    );
  });

  it('requests only the date range, and nothing when no dates are set', async () => {
    const { rerender } = render(<CategorySummaryChart from="" to="" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe('/api/incomes/summary');

    rerender(<CategorySummaryChart from="2026-01-01" to="2026-01-31" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][0]).toBe('/api/incomes/summary?from=2026-01-01&to=2026-01-31');

    rerender(<CategorySummaryChart from="2026-01-01" to="" />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2][0]).toBe('/api/incomes/summary?from=2026-01-01');
  });

  it('reloads when the date range changes', async () => {
    const { rerender } = render(<CategorySummaryChart from="" to="" />);
    await waitFor(() => legendRow('Salary'));

    fetchMock.mockResolvedValueOnce(
      response({
        from: '2026-02-01',
        to: '2026-02-28',
        total_cents: 1000,
        by_category: [{ category: 'Investments', total_cents: 1000, count: 1 }],
      }),
    );
    rerender(<CategorySummaryChart from="2026-02-01" to="2026-02-28" />);

    await waitFor(() => legendRow('Investments'));
    expect(screen.getByRole('list', { name: 'Category breakdown' }).querySelector('[data-category="Salary"]')).toBeNull();
  });

  it('reloads when refreshKey changes', async () => {
    const { rerender } = render(<CategorySummaryChart from="" to="" refreshKey={0} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(<CategorySummaryChart from="" to="" refreshKey={1} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it('does not reload when it is re-rendered with the same props', async () => {
    const { rerender } = render(<CategorySummaryChart from="2026-01-01" to="" refreshKey={3} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    rerender(<CategorySummaryChart from="2026-01-01" to="" refreshKey={3} />);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
