import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createInvoice,
  DEFAULT_FILTERS,
  deleteInvoice,
  listInvoices,
  updateInvoice,
  type InvoiceInput,
} from './invoiceApi';

const fetchMock = vi.fn<typeof fetch>();

const input: InvoiceInput = {
  invoice_number: 'INV-1',
  direction: 'issued',
  partner_name: 'Acme',
  amount_cents: 150000,
  issue_date: '2026-12-01',
  due_date: '2026-12-15',
  status: 'open',
  paid_on: null,
  description: null,
  income_id: null,
};

beforeEach(() => {
  fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({}) } as Response);
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

function lastCall() {
  const [url, init] = fetchMock.mock.calls[fetchMock.mock.calls.length - 1];
  return { url: String(url), method: init?.method ?? 'GET', body: init?.body };
}

describe('listInvoices', () => {
  it('sends only the defaults when no filter is set', async () => {
    await listInvoices(DEFAULT_FILTERS);
    expect(lastCall().url).toBe('/api/invoices?page=1&per_page=10&sort_by=due_date&sort_order=asc');
  });

  it('sends every filter that is set', async () => {
    await listInvoices({
      ...DEFAULT_FILTERS,
      page: 3,
      q: 'Acme Kft',
      direction: 'received',
      status: 'open',
      overdue: true,
      from: '2026-01-01',
      to: '2026-12-31',
      sort_by: 'amount_cents',
      sort_order: 'desc',
    });

    const params = new URL(lastCall().url, 'http://localhost').searchParams;
    expect(Object.fromEntries(params)).toEqual({
      page: '3',
      per_page: '10',
      q: 'Acme Kft',
      direction: 'received',
      status: 'open',
      overdue: 'true',
      from: '2026-01-01',
      to: '2026-12-31',
      sort_by: 'amount_cents',
      sort_order: 'desc',
    });
  });

  it('passes the abort signal on', async () => {
    const controller = new AbortController();
    await listInvoices(DEFAULT_FILTERS, controller.signal);
    expect(fetchMock.mock.calls[0][1]?.signal).toBe(controller.signal);
  });
});

describe('invoice writes', () => {
  it('creates an invoice with POST', async () => {
    await createInvoice(input);
    expect(lastCall()).toEqual({ url: '/api/invoices', method: 'POST', body: JSON.stringify(input) });
  });

  it('replaces an invoice with PUT', async () => {
    await updateInvoice('invoice-1', input);
    expect(lastCall()).toEqual({ url: '/api/invoices/invoice-1', method: 'PUT', body: JSON.stringify(input) });
  });

  it('deletes an invoice with DELETE', async () => {
    fetchMock.mockResolvedValue({ ok: true, status: 204 } as Response);
    await expect(deleteInvoice('invoice-1')).resolves.toBeUndefined();
    expect(lastCall()).toMatchObject({ url: '/api/invoices/invoice-1', method: 'DELETE' });
  });

  it('passes backend errors on to the caller', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 422,
      json: async () => ({ error: 'due_date cannot be before issue_date' }),
    } as Response);

    await expect(createInvoice(input)).rejects.toMatchObject({
      status: 422,
      message: 'due_date cannot be before issue_date',
    });
  });
});
