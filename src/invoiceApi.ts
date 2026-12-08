export type InvoiceStatus = 'open' | 'paid' | 'overdue';

export interface Invoice {
  id: string;
  transaction_id: string | null;
  invoice_number: string;
  amount_cents: number;
  issued_on: string;
  due_on: string;
  status: InvoiceStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface InvoiceInput {
  transaction_id: string | null;
  invoice_number: string;
  amount_cents: number;
  issued_on: string;
  due_on: string;
  notes: string | null;
}

export interface InvoiceList {
  data: Invoice[];
  pagination: { page: number; per_page: number; total_items: number; total_pages: number };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message = typeof body === 'object' && body !== null && 'error' in body && typeof body.error === 'string'
      ? body.error : `Request failed (${response.status})`;
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function listInvoices(page = 1, status = '', signal?: AbortSignal) {
  const params = new URLSearchParams({ page: String(page), per_page: '10' });
  if (status) params.set('status', status);
  return request<InvoiceList>(`/api/invoices?${params}`, { signal });
}

export function createInvoice(input: InvoiceInput) {
  return request<Invoice>('/api/invoices', { method: 'POST', body: JSON.stringify(input) });
}

export function updateInvoice(id: string, input: InvoiceInput) {
  return request<Invoice>(`/api/invoices/${id}`, { method: 'PUT', body: JSON.stringify(input) });
}

export function updateInvoiceStatus(id: string, status: 'open' | 'paid') {
  return request<Invoice>(`/api/invoices/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) });
}

export function deleteInvoice(id: string) {
  return request<void>(`/api/invoices/${id}`, { method: 'DELETE' });
}
