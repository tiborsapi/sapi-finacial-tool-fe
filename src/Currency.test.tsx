import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import type { Income } from './incomeApi';

const fetchMock = vi.fn<typeof fetch>();
let incomes: Income[];

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function renderApp() {
  return render(
    <MemoryRouter future={{ v7_relativeSplatPath: true, v7_startTransition: true }}>
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  incomes = [];
  fetchMock.mockImplementation(async (_input, init) => {
    if (init?.method === 'POST') {
      const created = {
        ...JSON.parse(String(init.body)),
        id: 'income-1',
        created_at: '2026-05-01T10:00:00Z',
        updated_at: '2026-05-01T10:00:00Z',
      } as Income;
      incomes = [created];
      return response(created, 201);
    }
    return response({
      data: incomes,
      pagination: { page: 1, per_page: 8, total_items: incomes.length, total_pages: 1 },
      total_amount_cents: 0,
    });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe('Income currency', () => {
  it('saves the chosen currency and shows the record in it', async () => {
    renderApp();
    fireEvent.click(await screen.findByRole('button', { name: /Add income/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Source'), { target: { value: 'Euro pay' } });
    fireEvent.change(within(dialog).getByLabelText('Amount'), { target: { value: '2000' } });
    fireEvent.change(within(dialog).getByLabelText('Currency'), { target: { value: 'EUR' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add income' }));

    expect(await screen.findByText('+€2,000.00')).toBeTruthy();
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      amount_cents: 200000,
      currency: 'EUR',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Edit Euro pay' }));
    expect(
      (within(screen.getByRole('dialog')).getByLabelText('Currency') as HTMLSelectElement).value,
    ).toBe('EUR');
  });
});
