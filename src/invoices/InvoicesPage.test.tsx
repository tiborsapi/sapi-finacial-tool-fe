import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { addDays, today } from '../format';
import type { Income } from '../incomeApi';
import type { Invoice, InvoiceInput, InvoiceList } from './invoiceApi';

/**
 * An in-memory stand-in for the invoice and income endpoints, with the same
 * filtering, totals, duplicate check and status codes as the backend.
 */
class FakeBackend {
  invoices: Invoice[] = [];
  incomes: Income[] = [];
  /** Status codes to answer the next matching requests with, e.g. `PUT: [422]`. */
  failures: Partial<Record<'GET' | 'POST' | 'PUT' | 'DELETE', number[]>> = {};
  private nextId = 1;

  readonly fetch = vi.fn<typeof fetch>(async (input, init) => {
    const url = new URL(String(input), 'http://localhost');
    const method = (init?.method ?? 'GET') as 'GET' | 'POST' | 'PUT' | 'DELETE';
    const failure = this.failures[method]?.shift();
    if (failure) return json({ error: `Simulated ${failure}` }, failure);

    if (url.pathname === '/api/incomes') {
      return json({ data: this.incomes, pagination: {}, total_amount_cents: 0 });
    }
    if (url.pathname === '/api/invoices' && method === 'GET') return json(this.list(url.searchParams));
    if (url.pathname === '/api/invoices' && method === 'POST') {
      return this.save(`invoice-${this.nextId++}`, body(init), 201);
    }

    const id = url.pathname.replace('/api/invoices/', '');
    if (!this.invoices.some((invoice) => invoice.id === id)) return json({ error: 'Invoice not found' }, 404);
    if (method === 'PUT') return this.save(id, body(init), 200);
    this.invoices = this.invoices.filter((invoice) => invoice.id !== id);
    return json(undefined, 204);
  });

  add(changes: Partial<InvoiceInput> = {}) {
    const input = { ...invoiceInput(`INV-${this.nextId}`), ...changes };
    this.invoices.push(stored(`invoice-${this.nextId++}`, input));
  }

  requests(method: string) {
    return this.fetch.mock.calls
      .filter(([, init]) => (init?.method ?? 'GET') === method)
      .map(([url, init]) => ({ url: String(url), body: init?.body ? body(init) : undefined }));
  }

  lastListQuery() {
    const lists = this.requests('GET').filter(({ url }) => url.startsWith('/api/invoices?'));
    return new URL(lists[lists.length - 1].url, 'http://localhost').searchParams;
  }

  private save(id: string, input: InvoiceInput, status: number) {
    const number = input.invoice_number.toLowerCase();
    if (this.invoices.some((invoice) => invoice.id !== id && invoice.invoice_number.toLowerCase() === number)) {
      return json({ error: 'An invoice with this number already exists' }, 409);
    }
    const invoice = stored(id, input);
    this.invoices = [...this.invoices.filter((existing) => existing.id !== id), invoice];
    return json(invoice, status);
  }

  private list(params: URLSearchParams): InvoiceList {
    const q = params.get('q')?.toLowerCase();
    const matching = this.invoices.filter(
      (invoice) =>
        (!q || `${invoice.invoice_number} ${invoice.partner_name}`.toLowerCase().includes(q)) &&
        (!params.get('direction') || invoice.direction === params.get('direction')) &&
        (!params.get('status') || invoice.status === params.get('status')) &&
        (params.get('overdue') !== 'true' || invoice.is_overdue) &&
        (!params.get('from') || invoice.issue_date >= params.get('from')!) &&
        (!params.get('to') || invoice.issue_date <= params.get('to')!),
    );
    const sortBy = (params.get('sort_by') ?? 'due_date') as keyof Invoice;
    const order = params.get('sort_order') === 'desc' ? -1 : 1;
    matching.sort((left, right) => String(left[sortBy]).localeCompare(String(right[sortBy]), 'en', { numeric: true }) * order);

    const page = Number(params.get('page'));
    const perPage = Number(params.get('per_page'));
    const sum = (invoices: Invoice[]) => invoices.reduce((total, invoice) => total + invoice.amount_cents, 0);
    return {
      data: matching.slice((page - 1) * perPage, page * perPage),
      pagination: {
        page,
        per_page: perPage,
        total_items: matching.length,
        total_pages: Math.ceil(matching.length / perPage),
      },
      open_amount_cents: sum(matching.filter((invoice) => invoice.status === 'open')),
      overdue_amount_cents: sum(matching.filter((invoice) => invoice.is_overdue)),
    };
  }
}

function json(payload: unknown, status = 200) {
  return { ok: status < 300, status, json: async () => payload } as Response;
}

function body(init: RequestInit | undefined) {
  return JSON.parse(String(init?.body)) as InvoiceInput;
}

function invoiceInput(number: string): InvoiceInput {
  return {
    invoice_number: number,
    direction: 'issued',
    partner_name: `Partner of ${number}`,
    amount_cents: 10_000,
    issue_date: addDays(today(), -5),
    due_date: addDays(today(), 10),
    status: 'open',
    paid_on: null,
    description: null,
    income_id: null,
  };
}

function stored(id: string, input: InvoiceInput): Invoice {
  return {
    ...input,
    id,
    is_overdue: input.status === 'open' && input.due_date < today(),
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
  };
}

let backend: FakeBackend;

beforeEach(() => {
  backend = new FakeBackend();
  vi.stubGlobal('fetch', backend.fetch);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function openInvoicesPage() {
  render(
    <MemoryRouter future={{ v7_relativeSplatPath: true, v7_startTransition: true }} initialEntries={['/invoices']}>
      <App />
    </MemoryRouter>,
  );
}

function dialog() {
  return within(screen.getByRole('dialog'));
}

function fill(label: string | RegExp, value: string) {
  fireEvent.change(dialog().getByLabelText(label), { target: { value } });
}

/** Opens the invoice form and waits until the incomes it offers for linking have loaded. */
async function openForm(buttonName: string | RegExp) {
  fireEvent.click(await screen.findByRole('button', { name: buttonName }));
  await waitFor(() => expect(dialog().getByLabelText(/Linked income/).getAttribute('aria-busy')).toBe('false'));
}

function row(invoiceNumber: string) {
  return screen.getByText(invoiceNumber).closest('tr')!;
}

async function expectCard(testId: string, amount: string) {
  await waitFor(() => expect(screen.getByTestId(testId).textContent).toBe(amount));
}

describe('Invoices page', () => {
  it('creates, edits, marks paid and deletes an invoice while the summary stays current', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    openInvoicesPage();

    expect(await screen.findByText('No invoices yet')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Invoices/ }).getAttribute('aria-current')).toBe('page');

    await openForm(/Add invoice/);
    fill('Invoice number', 'INV-2026-0042');
    fill('Partner', 'Acme Ltd.');
    fill(/Amount/, '1500');
    fireEvent.click(dialog().getByRole('button', { name: 'Add invoice' }));

    expect(await screen.findByText('INV-2026-0042')).toBeTruthy();
    expect(backend.requests('POST')[0].body).toEqual({
      invoice_number: 'INV-2026-0042',
      direction: 'issued',
      partner_name: 'Acme Ltd.',
      amount_cents: 150000,
      issue_date: today(),
      due_date: addDays(today(), 14),
      status: 'open',
      paid_on: null,
      description: null,
      income_id: null,
    });
    await expectCard('open-amount', '$1,500.00');
    await expectCard('overdue-amount', '$0.00');
    expect(within(row('INV-2026-0042')).getByText('Open')).toBeTruthy();

    await openForm('Edit INV-2026-0042');
    fill(/Amount/, '2000.50');
    fireEvent.click(dialog().getByRole('button', { name: 'Save changes' }));
    await expectCard('open-amount', '$2,000.50');
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Mark INV-2026-0042 as paid' }));
    await waitFor(() => expect(within(row('INV-2026-0042')).getByText('Paid')).toBeTruthy());
    expect(backend.requests('PUT').pop()?.body).toMatchObject({ status: 'paid', paid_on: today(), amount_cents: 200050 });
    await expectCard('open-amount', '$0.00');
    expect(screen.queryByRole('button', { name: 'Mark INV-2026-0042 as paid' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Delete INV-2026-0042' }));
    expect(await screen.findByText('No invoices yet')).toBeTruthy();
    expect(window.confirm).toHaveBeenCalledWith('Delete invoice "INV-2026-0042"? This cannot be undone.');
  });

  it('keeps the invoice when the deletion is not confirmed', async () => {
    backend.add({ invoice_number: 'INV-KEEP' });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    openInvoicesPage();

    fireEvent.click(await screen.findByRole('button', { name: 'Delete INV-KEEP' }));
    expect(backend.requests('DELETE')).toHaveLength(0);
    expect(screen.getByText('INV-KEEP')).toBeTruthy();
  });

  it('flags overdue invoices and can show only them', async () => {
    backend.add({ invoice_number: 'INV-LATE', amount_cents: 25_000, issue_date: addDays(today(), -30), due_date: addDays(today(), -1) });
    backend.add({ invoice_number: 'INV-ON-TIME', amount_cents: 10_000 });
    openInvoicesPage();

    await waitFor(() => expect(within(row('INV-LATE')).getByText('Overdue')).toBeTruthy());
    expect(within(row('INV-ON-TIME')).getByText('Open')).toBeTruthy();
    await expectCard('open-amount', '$350.00');
    await expectCard('overdue-amount', '$250.00');

    fireEvent.click(screen.getByLabelText('Overdue only'));
    await waitFor(() => expect(screen.queryByText('INV-ON-TIME')).toBeNull());
    expect(backend.lastListQuery().get('overdue')).toBe('true');
    expect(screen.getByText('INV-LATE')).toBeTruthy();
    await expectCard('open-amount', '$250.00');
  });

  it('sends a new request for every filter and sort change', async () => {
    backend.add();
    openInvoicesPage();
    await screen.findByText('INV-1');

    fireEvent.change(screen.getByLabelText('Filter by direction'), { target: { value: 'received' } });
    fireEvent.change(screen.getByLabelText('Filter by status'), { target: { value: 'cancelled' } });
    fireEvent.change(screen.getByLabelText('Issued from'), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('Issued to'), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText('Search invoices'), { target: { value: 'Acme' } });
    await waitFor(() => expect(backend.lastListQuery().get('q')).toBe('Acme'));
    expect(Object.fromEntries(backend.lastListQuery())).toMatchObject({
      direction: 'received',
      status: 'cancelled',
      from: '2026-01-01',
      to: '2026-12-31',
      page: '1',
    });
    expect(await screen.findByText('No matching invoices')).toBeTruthy();

    const amountHeading = screen.getByRole('button', { name: /AMOUNT/ });
    fireEvent.click(amountHeading);
    await waitFor(() => expect(backend.lastListQuery().get('sort_by')).toBe('amount_cents'));
    expect(backend.lastListQuery().get('sort_order')).toBe('asc');
    expect(amountHeading.closest('th')?.getAttribute('aria-sort')).toBe('ascending');

    fireEvent.click(amountHeading);
    await waitFor(() => expect(backend.lastListQuery().get('sort_order')).toBe('desc'));
    expect(amountHeading.closest('th')?.getAttribute('aria-sort')).toBe('descending');
  });

  it('pages through the invoices and steps back when the last one on a page is deleted', async () => {
    for (let index = 1; index <= 11; index += 1) {
      backend.add({ invoice_number: `INV-${String(index).padStart(2, '0')}`, due_date: addDays(today(), index) });
    }
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    openInvoicesPage();

    expect(await screen.findByText('INV-01')).toBeTruthy();
    expect(document.querySelectorAll('tbody tr')).toHaveLength(10);

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByText('INV-11')).toBeTruthy();
    expect(document.querySelector('.pagination')?.textContent).toContain('Page 2 of 2');

    fireEvent.click(screen.getByRole('button', { name: 'Delete INV-11' }));
    expect(await screen.findByText('INV-01')).toBeTruthy();
    await waitFor(() => expect(document.querySelector('.pagination')?.textContent).toContain('Page 1 of 1'));
  });

  it('shows a duplicate invoice number under the number field', async () => {
    backend.add({ invoice_number: 'INV-1' });
    openInvoicesPage();
    await screen.findByText('INV-1');

    await openForm(/Add invoice/);
    fill('Invoice number', 'inv-1');
    fill('Partner', 'Acme');
    fill(/Amount/, '10');
    fireEvent.click(dialog().getByRole('button', { name: 'Add invoice' }));

    const field = dialog().getByLabelText('Invoice number');
    await waitFor(() => expect(field.getAttribute('aria-invalid')).toBe('true'));
    const message = document.getElementById(field.getAttribute('aria-describedby')!);
    expect(message?.textContent).toBe('This invoice number already exists.');

    fill('Invoice number', 'INV-2');
    expect(field.getAttribute('aria-invalid')).toBe('false');
  });

  it('checks the form before sending anything', async () => {
    openInvoicesPage();
    await openForm(/Add invoice/);

    fill('Due date', addDays(today(), -1));
    fireEvent.click(dialog().getByRole('button', { name: 'Add invoice' }));

    expect(dialog().getByText('Enter the invoice number.')).toBeTruthy();
    expect(dialog().getByText('Enter the partner name.')).toBeTruthy();
    expect(dialog().getByText('Enter an amount greater than zero with up to two decimal places.')).toBeTruthy();
    expect(dialog().getByText('The due date cannot be before the issue date.')).toBeTruthy();
    expect(backend.requests('POST')).toHaveLength(0);
  });

  it('asks for a payment date only when paid and offers incomes only for issued invoices', async () => {
    backend.incomes = [{
      id: 'income-7',
      amount_cents: 150000,
      source: 'Acme payment',
      category: 'Business',
      description: null,
      received_on: '2026-12-05',
      created_at: '2026-12-05T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z',
    }];
    openInvoicesPage();
    await openForm(/Add invoice/);

    expect(dialog().queryByLabelText('Paid on')).toBeNull();
    fill('Status', 'paid');
    expect((dialog().getByLabelText('Paid on') as HTMLInputElement).value).toBe(today());

    const linkedIncome = dialog().getByRole('option', { name: 'Acme payment · $1,500.00 · Dec 5, 2026' });
    fill(/Linked income/, 'income-7');
    expect((linkedIncome as HTMLOptionElement).selected).toBe(true);

    fill('Direction', 'received');
    expect(dialog().queryByLabelText(/Linked income/)).toBeNull();
    fill('Direction', 'issued');

    fill('Invoice number', 'INV-PAID');
    fill('Partner', 'Acme');
    fill(/Amount/, '1500');
    fireEvent.click(dialog().getByRole('button', { name: 'Add invoice' }));

    await waitFor(() => expect(backend.requests('POST')).toHaveLength(1));
    expect(backend.requests('POST')[0].body).toMatchObject({ status: 'paid', paid_on: today(), income_id: 'income-7' });
  });

  it('keeps an existing income link even when it is not among the recent incomes', async () => {
    backend.add({ invoice_number: 'INV-LINKED', income_id: 'income-old' });
    openInvoicesPage();

    await openForm('Edit INV-LINKED');
    expect((dialog().getByLabelText(/Linked income/) as HTMLSelectElement).value).toBe('income-old');
    expect(dialog().getByRole('option', { name: 'Current linked income' })).toBeTruthy();
  });

  it('tells the user when the incomes to link could not be loaded', async () => {
    openInvoicesPage();
    await screen.findByText('No invoices yet');

    backend.failures.GET = [500];
    await openForm(/Add invoice/);
    expect(dialog().getByText('COULD NOT LOAD INCOMES')).toBeTruthy();
  });

  it('closes the form without saving from Cancel, the close button or the backdrop', async () => {
    openInvoicesPage();

    await openForm(/Add invoice/);
    fireEvent.click(dialog().getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await openForm(/Add invoice/);
    fireEvent.click(dialog().getByRole('button', { name: 'Close dialog' }));
    expect(screen.queryByRole('dialog')).toBeNull();

    await openForm(/Add invoice/);
    fireEvent.mouseDown(screen.getByRole('dialog'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.mouseDown(screen.getByRole('dialog').parentElement!);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(backend.requests('POST')).toHaveLength(0);
  });

  it('shows other save errors in the form', async () => {
    openInvoicesPage();
    await openForm(/Add invoice/);
    fill('Invoice number', 'INV-1');
    fill('Partner', 'Acme');
    fill(/Amount/, '10');

    backend.failures.POST = [500];
    fireEvent.click(dialog().getByRole('button', { name: 'Add invoice' }));
    expect((await dialog().findByRole('alert')).textContent).toBe('Simulated 500');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('reports a failed quick action and a failed load with a retry', async () => {
    backend.add({ invoice_number: 'INV-1' });
    backend.failures.GET = [503];
    openInvoicesPage();

    expect(await screen.findByText('We couldn’t load your invoices')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('INV-1')).toBeTruthy();

    backend.failures.PUT = [422];
    fireEvent.click(screen.getByRole('button', { name: 'Mark INV-1 as paid' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Simulated 422');
    expect(within(row('INV-1')).getByText('Open')).toBeTruthy();
  });
});
