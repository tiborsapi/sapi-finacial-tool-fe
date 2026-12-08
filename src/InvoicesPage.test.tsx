import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

const invoice = {
  id: 'invoice-1', transaction_id: null, invoice_number: 'INV-001', amount_cents: 125050,
  issued_on: '2026-05-01', due_on: '2026-05-15', status: 'open', notes: null,
  created_at: '2026-05-01T10:00:00Z', updated_at: '2026-05-01T10:00:00Z',
};

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

afterEach(() => vi.unstubAllGlobals());

describe('Invoice page', () => {
  it('renders invoices and creates a new invoice', async () => {
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      if (init?.method === 'POST') return response(invoice, 201);
      return response({ data: [invoice], pagination: { page: 1, per_page: 10, total_items: 1, total_pages: 1 } });
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<MemoryRouter initialEntries={['/invoices']}><App /></MemoryRouter>);

    expect(await screen.findByText('INV-001')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Add invoice/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Invoice number'), { target: { value: 'INV-002' } });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), { target: { value: '10.50' } });
    fireEvent.change(within(dialog).getByLabelText('Issued on'), { target: { value: '2026-01-01' } });
    fireEvent.change(within(dialog).getByLabelText('Due on'), { target: { value: '2026-12-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save invoice' }));

    await waitFor(() => expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true));
    expect(JSON.parse(String(fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')?.[1]?.body))).toMatchObject({ invoice_number: 'INV-002', amount_cents: 1050 });
  });

  it('rejects a date range where due date precedes issue date', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async () => response({ data: [], pagination: { page: 1, per_page: 10, total_items: 0, total_pages: 0 } })));
    render(<MemoryRouter initialEntries={['/invoices']}><App /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: /Add invoice/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Invoice number'), { target: { value: 'INVALID' } });
    fireEvent.change(within(dialog).getByLabelText(/Amount/), { target: { value: '10' } });
    fireEvent.change(within(dialog).getByLabelText('Issued on'), { target: { value: '2026-06-02' } });
    fireEvent.change(within(dialog).getByLabelText('Due on'), { target: { value: '2026-06-01' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save invoice' }));
    expect((await screen.findByRole('alert')).textContent).toContain('valid date range');
  });
});
