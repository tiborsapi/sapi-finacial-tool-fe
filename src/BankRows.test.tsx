import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import type { MoneyRecord } from './recordApi';

/** Imported bank rows on the existing income/expense pages. */
const fetchMock = vi.fn<typeof fetch>();
let rows: MoneyRecord[];
let patchFailure: string | null;

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

const base = { description: null, created_at: '2026-01-01T10:00:00Z', updated_at: '2026-01-01T10:00:00Z' };
const manual: MoneyRecord = { ...base, id: 'm1', source: 'Typed lunch', amount_cents: 1250, category: 'Food', received_on: '2026-01-04', currency: 'USD', origin: 'manual' };
const bank: MoneyRecord = { ...base, id: 'b1', source: 'Example Market One', amount_cents: 12550, category: 'Food', received_on: '2026-01-05', currency: 'RON', origin: 'bt', bank_category: 'groceries' };

beforeEach(() => {
  rows = [bank, manual];
  patchFailure = null;
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    if (method === 'GET' && url.startsWith('/api/expenses?')) {
      const byCurrency = ['RON', 'USD']
        .map((currency) => ({ currency, total_cents: rows.filter((r) => r.currency === currency).reduce((s, r) => s + r.amount_cents, 0) }))
        .filter((t) => t.total_cents > 0);
      return json({
        data: rows,
        pagination: { page: 1, per_page: 8, total_items: rows.length, total_pages: 1 },
        total_amount_cents: rows.reduce((s, r) => s + r.amount_cents, 0),
        totals_by_currency: byCurrency,
      });
    }
    if (method === 'PATCH' && url === '/api/bank-entries/expenses/b1/category') {
      if (patchFailure) return json({ error: patchFailure }, 422);
      return json({ updated: 3 });
    }
    return json({ error: `unexpected ${method} ${url}` }, 500);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderExpenses() {
  render(<MemoryRouter initialEntries={['/expenses']}><App /></MemoryRouter>);
}

const rowOf = (name: string) => screen.getByText(name).closest('tr')!;

describe('imported bank rows', () => {
  it('show the amount in lei and a BT import badge', async () => {
    renderExpenses();
    await screen.findByText('Example Market One');
    expect(within(rowOf('Example Market One')).getByText('−125.50 lei')).toBeInTheDocument();
    expect(within(rowOf('Example Market One')).getByText('BT import')).toBeInTheDocument();
    expect(within(rowOf('Typed lunch')).getByText('−$12.50')).toBeInTheDocument();
    expect(within(rowOf('Typed lunch')).queryByText('BT import')).not.toBeInTheDocument();
  });

  it('keep totals per currency instead of adding lei to dollars', async () => {
    renderExpenses();
    await screen.findByText('Example Market One');
    expect(screen.getByText('125.50 lei + $12.50')).toBeInTheDocument();
    expect(screen.getByText('Mixed currencies')).toBeInTheDocument();
  });

  it('can only be recategorized, never edited or deleted', async () => {
    renderExpenses();
    await screen.findByText('Example Market One');
    expect(screen.queryByRole('button', { name: 'Edit Example Market One' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete Example Market One' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit Typed lunch' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete Typed lunch' })).toBeInTheDocument();
  });

  it('change category for every row with the same name and remember it', async () => {
    renderExpenses();
    fireEvent.click(await screen.findByRole('button', { name: 'Change category of Example Market One' }));
    const dialog = within(screen.getByRole('dialog'));
    const select = dialog.getByLabelText('Category');
    expect(select).toHaveValue('groceries');
    // only money-out categories are offered for an expense
    expect(dialog.queryByRole('option', { name: /Salary/ })).not.toBeInTheDocument();
    fireEvent.change(select, { target: { value: 'eating' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save category' }));
    expect(await screen.findByText('Category changed on 3 imported expense records with this name.')).toBeInTheDocument();
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === 'PATCH')!;
    expect(JSON.parse(String(patch[1]!.body))).toEqual({ bank_category: 'eating', learned_key: 'out=EXAMPLE MARKET ONE' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keep the dialog open with the error when the change is refused', async () => {
    patchFailure = 'Unknown bank category';
    renderExpenses();
    fireEvent.click(await screen.findByRole('button', { name: 'Change category of Example Market One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save category' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown bank category');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
