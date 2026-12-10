import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import i18n, { LANGUAGE_STORAGE_KEY } from './i18n';
import { en } from './i18n/en';
import { amountToCents } from './i18n/format';
import { hu } from './i18n/hu';

// Newer Node versions define their own `localStorage` global, which is
// undefined without a CLI flag and hides the jsdom one. Provide an in-memory
// replacement before the imports initialise i18next.
vi.hoisted(() => {
  if (window.localStorage) return;
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
      clear: () => store.clear(),
    },
  });
});

const fetchMock = vi.fn<typeof fetch>();

const income = {
  id: 'income-1',
  amount_cents: 123450,
  currency: 'USD',
  source: 'Acme',
  category: 'Salary',
  description: null,
  received_on: '2026-12-01',
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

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

function keysOf(value: object, prefix = ''): string[] {
  return Object.entries(value).flatMap(([key, child]) =>
    typeof child === 'object' ? keysOf(child, `${prefix}${key}.`) : [`${prefix}${key}`],
  );
}

beforeEach(() => {
  fetchMock.mockImplementation(async (_input, init) => {
    if (init?.method === 'POST') {
      return response({ error: 'Choose a valid income category', code: 'CATEGORY_INVALID' }, 422);
    }
    return response({
      data: [income],
      pagination: { page: 1, per_page: 8, total_items: 1, total_pages: 1 },
      total_amount_cents: income.amount_cents,
    });
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(async () => {
  cleanup();
  await act(() => i18n.changeLanguage('en'));
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

async function switchTo(language: string) {
  await act(async () => {
    fireEvent.change(screen.getByRole('combobox', { name: /Language|Nyelv/ }), {
      target: { value: language },
    });
  });
}

describe('Language selection', () => {
  it('translates the page, categories and formatting, and remembers the choice', async () => {
    renderApp();
    expect(await screen.findByText('Acme')).toBeTruthy();
    expect(screen.getByText('+$1,234.50')).toBeTruthy();

    await switchTo('hu');

    expect(screen.getByRole('heading', { level: 1, name: /Bevételek/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Acme szerkesztése' })).toBeTruthy();
    expect(within(screen.getByRole('table')).getByText('Fizetés')).toBeTruthy();
    expect(document.querySelector('.amount-cell')?.textContent).toMatch(/1\s?234,50/);
    expect(document.querySelector('.date-cell')?.textContent).toMatch(/2026\. dec\. 1\./);
    expect(document.querySelector('.pagination')?.textContent).toContain('1. oldal, összesen 1');
    expect(document.documentElement.lang).toBe('hu');
    expect(document.title).toBe('Pénzügykezelő');
    expect(window.localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('hu');

    cleanup();
    renderApp();
    expect(await screen.findByRole('heading', { level: 1, name: /Bevételek/ })).toBeTruthy();
  });

  it('keeps filters and sends the stored category value after switching', async () => {
    renderApp();
    await screen.findByText('Acme');
    await switchTo('hu');

    const filter = screen.getByRole('combobox', { name: 'Szűrés kategória szerint' }) as HTMLSelectElement;
    await act(async () => {
      fireEvent.change(filter, { target: { value: 'Salary' } });
    });
    await switchTo('en');

    expect((screen.getByLabelText('Filter by category') as HTMLSelectElement).value).toBe('Salary');
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('category=Salary'))).toBe(true);
  });

  it('translates API errors by their code, also while the message is visible', async () => {
    renderApp();
    await screen.findByText('Acme');
    await switchTo('hu');

    fireEvent.click(screen.getByRole('button', { name: /Bevétel hozzáadása/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Forrás'), { target: { value: 'Teszt' } });
    fireEvent.change(within(dialog).getByLabelText(/Összeg/), { target: { value: '45,90' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Bevétel hozzáadása' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Válassz érvényes bevételi kategóriát');
    const post = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(JSON.parse(String(post?.[1]?.body)).amount_cents).toBe(4590);

    await switchTo('en');
    expect(screen.getByRole('alert').textContent).toBe('Choose a valid income category');
  });

  it('has the same translation keys in every language', () => {
    expect(keysOf(hu).sort()).toEqual(keysOf(en).sort());
  });

  it('accepts a dot or a comma as the decimal separator only', () => {
    expect(amountToCents('12.5')).toBe(1250);
    expect(amountToCents('12,50')).toBe(1250);
    expect(amountToCents('1.234,50')).toBeNull();
    expect(amountToCents('1,234')).toBeNull();
    expect(amountToCents('0,00')).toBeNull();
  });
});
