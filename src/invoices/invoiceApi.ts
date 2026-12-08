import { queryString, request } from '../http';

export const DIRECTIONS = ['issued', 'received'] as const;
export const STATUSES = ['open', 'paid', 'cancelled'] as const;

export type Direction = (typeof DIRECTIONS)[number];
export type InvoiceStatus = (typeof STATUSES)[number];
export type InvoiceSortField =
  | 'invoice_number'
  | 'partner_name'
  | 'amount_cents'
  | 'issue_date'
  | 'due_date'
  | 'status';
export type SortOrder = 'asc' | 'desc';

/** The fields a client sends to create or replace an invoice. */
export interface InvoiceInput {
  invoice_number: string;
  direction: Direction;
  partner_name: string;
  amount_cents: number;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  paid_on: string | null;
  description: string | null;
  income_id: string | null;
}

export interface Invoice extends InvoiceInput {
  id: string;
  /** Open and past its due date, as of the server's today. */
  is_overdue: boolean;
  created_at: string;
  updated_at: string;
}

export interface InvoiceFilters {
  page: number;
  per_page: number;
  q: string;
  direction: Direction | '';
  status: InvoiceStatus | '';
  overdue: boolean;
  from: string;
  to: string;
  sort_by: InvoiceSortField;
  sort_order: SortOrder;
}

export interface InvoiceList {
  data: Invoice[];
  pagination: {
    page: number;
    per_page: number;
    total_items: number;
    total_pages: number;
  };
  /** Sum of the open invoices matching the filters, across all pages. */
  open_amount_cents: number;
  /** Sum of the overdue invoices matching the filters, across all pages. */
  overdue_amount_cents: number;
}

export const DEFAULT_FILTERS: InvoiceFilters = {
  page: 1,
  per_page: 10,
  q: '',
  direction: '',
  status: '',
  overdue: false,
  from: '',
  to: '',
  sort_by: 'due_date',
  sort_order: 'asc',
};

/** The writable fields of a stored invoice, e.g. to send it back with one change. */
export function toInput(invoice: Invoice): InvoiceInput {
  return {
    invoice_number: invoice.invoice_number,
    direction: invoice.direction,
    partner_name: invoice.partner_name,
    amount_cents: invoice.amount_cents,
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    status: invoice.status,
    paid_on: invoice.paid_on,
    description: invoice.description,
    income_id: invoice.income_id,
  };
}

export function listInvoices(filters: InvoiceFilters, signal?: AbortSignal) {
  return request<InvoiceList>(`/api/invoices?${queryString({ ...filters })}`, { signal });
}

export function createInvoice(input: InvoiceInput) {
  return request<Invoice>('/api/invoices', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateInvoice(id: string, input: InvoiceInput) {
  return request<Invoice>(`/api/invoices/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

export function deleteInvoice(id: string) {
  return request<void>(`/api/invoices/${id}`, { method: 'DELETE' });
}
