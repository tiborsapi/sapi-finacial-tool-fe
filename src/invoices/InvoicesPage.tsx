import { useEffect, useState } from 'react';
import AppShell from '../AppShell';
import { formatDate, formatMoney, today } from '../format';
import InvoiceForm from './InvoiceForm';
import {
  createInvoice,
  DEFAULT_FILTERS,
  deleteInvoice,
  DIRECTIONS,
  listInvoices,
  STATUSES,
  toInput,
  updateInvoice,
  type Invoice,
  type InvoiceFilters,
  type InvoiceInput,
  type InvoiceList,
  type InvoiceSortField,
} from './invoiceApi';
import { DIRECTION_LABELS, STATUS_LABELS } from './invoiceLabels';
import StatusBadge from './StatusBadge';

const SEARCH_DELAY_MS = 250;
const COLUMN_COUNT = 8;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function hasActiveFilters(filters: InvoiceFilters) {
  return Boolean(
    filters.q || filters.direction || filters.status || filters.overdue || filters.from || filters.to,
  );
}

function SortableHeading({
  field,
  filters,
  label,
  onSort,
  className,
}: {
  field: InvoiceSortField;
  filters: InvoiceFilters;
  label: string;
  onSort: (field: InvoiceSortField) => void;
  className?: string;
}) {
  const active = filters.sort_by === field;
  const ariaSort = active ? (filters.sort_order === 'asc' ? 'ascending' : 'descending') : undefined;
  return (
    <th aria-sort={ariaSort} className={className}>
      <button onClick={() => onSort(field)} type="button">
        {label} <span aria-hidden="true">{active ? (filters.sort_order === 'asc' ? '↑' : '↓') : '↕'}</span>
      </button>
    </th>
  );
}

export default function InvoicesPage() {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [result, setResult] = useState<InvoiceList | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) => (current.q === searchText ? current : { ...current, q: searchText, page: 1 }));
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listInvoices(filters, controller.signal)
      .then((list) => {
        setResult(list);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (error instanceof Error && error.name === 'AbortError') return;
        setLoadError(errorMessage(error, 'Could not load invoices.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, refresh]);

  function changeFilter<Key extends keyof InvoiceFilters>(key: Key, value: InvoiceFilters[Key]) {
    setFilters((current) => ({ ...current, [key]: value, page: key === 'page' ? Number(value) : 1 }));
  }

  function changeSort(field: InvoiceSortField) {
    setFilters((current) => ({
      ...current,
      sort_by: field,
      sort_order: current.sort_by === field && current.sort_order === 'asc' ? 'desc' : 'asc',
      page: 1,
    }));
  }

  function reload() {
    setRefresh((current) => current + 1);
  }

  async function runAction(action: () => Promise<void>, fallback: string) {
    setBusy(true);
    setActionError('');
    try {
      await action();
    } catch (error) {
      setActionError(errorMessage(error, fallback));
    } finally {
      setBusy(false);
    }
  }

  async function saveInvoice(input: InvoiceInput) {
    setBusy(true);
    try {
      if (editing) await updateInvoice(editing.id, input);
      else await createInvoice(input);
      setEditing(null);
      setAdding(false);
      setActionError('');
      reload();
    } finally {
      setBusy(false);
    }
  }

  function markPaid(invoice: Invoice) {
    return runAction(async () => {
      await updateInvoice(invoice.id, { ...toInput(invoice), status: 'paid', paid_on: today() });
      reload();
    }, 'Could not mark this invoice as paid.');
  }

  function removeInvoice(invoice: Invoice) {
    if (!window.confirm(`Delete invoice "${invoice.invoice_number}"? This cannot be undone.`)) {
      return Promise.resolve();
    }
    return runAction(async () => {
      await deleteInvoice(invoice.id);
      if (result?.data.length === 1 && filters.page > 1) changeFilter('page', filters.page - 1);
      else reload();
    }, 'Could not delete this invoice.');
  }

  const firstLoad = loading && !result;
  const page = result?.pagination.page ?? filters.page;
  const totalPages = result?.pagination.total_pages ?? 0;
  const totalItems = result?.pagination.total_items ?? 0;
  const filtered = hasActiveFilters(filters);

  return (
    <AppShell title="Invoices">
      <div className="page-content">
        <section className="welcome-row">
          <div>
            <p className="eyebrow">BILLS IN, BILLS OUT</p>
            <h1>Invoices <span className="title-dot">.</span></h1>
            <p className="page-subtitle">Know what is open, what is paid and what is late.</p>
          </div>
          <button className="button button-primary add-button" onClick={() => setAdding(true)} type="button">
            <span className="plus">+</span> Add invoice
          </button>
        </section>

        <section aria-label="Invoice summary" className="summary-grid">
          <article className="summary-card summary-main">
            <div className="summary-label">OPEN AMOUNT <span className="summary-icon">▧</span></div>
            <div className="summary-value" data-testid="open-amount">
              {firstLoad ? '—' : formatMoney(result?.open_amount_cents ?? 0)}
            </div>
            <div className="summary-foot">Still to be paid across your filtered invoices</div>
            <div aria-hidden="true" className="summary-decoration"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
          </article>
          <article className="summary-card">
            <div className="summary-label">OVERDUE AMOUNT <span className="summary-icon summary-icon-soft">!</span></div>
            <div className="summary-value summary-value-overdue" data-testid="overdue-amount">
              {firstLoad ? '—' : formatMoney(result?.overdue_amount_cents ?? 0)}
            </div>
            <div className="summary-foot">Open invoices past their due date</div>
          </article>
          <article className="summary-card">
            <div className="summary-label">INVOICES FOUND <span className="summary-icon summary-icon-soft">▦</span></div>
            <div className="summary-value summary-value-dark">{firstLoad ? '—' : totalItems}</div>
            <div className="summary-foot">Matching your current filters</div>
          </article>
        </section>

        <section aria-label="Invoice list" className="transactions-panel">
          <div className="panel-heading">
            <div>
              <h2>Invoice records</h2>
              <p>Every invoice you issued or received.</p>
            </div>
            <span className="record-count">{totalItems} {totalItems === 1 ? 'invoice' : 'invoices'}</span>
          </div>

          <div className="toolbar">
            <label className="search-box">
              <span aria-hidden="true" className="search-icon">⌕</span>
              <input
                aria-label="Search invoices"
                onChange={(event) => setSearchText(event.target.value)}
                placeholder="Search by number or partner..."
                value={searchText}
              />
            </label>
            <label className="filter-control">
              <span className="filter-label">Direction</span>
              <select
                aria-label="Filter by direction"
                onChange={(event) => changeFilter('direction', event.target.value as InvoiceFilters['direction'])}
                value={filters.direction}
              >
                <option value="">All</option>
                {DIRECTIONS.map((direction) => (
                  <option key={direction} value={direction}>{DIRECTION_LABELS[direction]}</option>
                ))}
              </select>
            </label>
            <label className="filter-control">
              <span className="filter-label">Status</span>
              <select
                aria-label="Filter by status"
                onChange={(event) => changeFilter('status', event.target.value as InvoiceFilters['status'])}
                value={filters.status}
              >
                <option value="">All</option>
                {STATUSES.map((status) => (
                  <option key={status} value={status}>{STATUS_LABELS[status]}</option>
                ))}
              </select>
            </label>
            <label className="filter-control filter-checkbox">
              <input
                checked={filters.overdue}
                onChange={(event) => changeFilter('overdue', event.target.checked)}
                type="checkbox"
              />
              <span>Overdue only</span>
            </label>
            <label className="filter-control date-filter">
              <span className="filter-label">From</span>
              <input aria-label="Issued from" onChange={(event) => changeFilter('from', event.target.value)} type="date" value={filters.from} />
            </label>
            <label className="filter-control date-filter">
              <span className="filter-label">To</span>
              <input aria-label="Issued to" onChange={(event) => changeFilter('to', event.target.value)} type="date" value={filters.to} />
            </label>
          </div>

          {actionError && <p className="form-error action-error" role="alert">{actionError}</p>}

          <div aria-live="polite" className="table-wrap">
            <table>
              <thead>
                <tr>
                  <SortableHeading field="invoice_number" filters={filters} label="NUMBER" onSort={changeSort} />
                  <SortableHeading field="partner_name" filters={filters} label="PARTNER" onSort={changeSort} />
                  <th>DIRECTION</th>
                  <SortableHeading field="issue_date" filters={filters} label="ISSUED" onSort={changeSort} />
                  <SortableHeading field="due_date" filters={filters} label="DUE" onSort={changeSort} />
                  <SortableHeading field="status" filters={filters} label="STATUS" onSort={changeSort} />
                  <SortableHeading className="amount-heading" field="amount_cents" filters={filters} label="AMOUNT" onSort={changeSort} />
                  <th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {firstLoad && Array.from({ length: 4 }, (_, index) => (
                  <tr className="skeleton-row" key={`skeleton-${index}`}>
                    <td colSpan={COLUMN_COUNT}><span /></td>
                  </tr>
                ))}
                {result?.data.map((invoice) => (
                  <tr key={invoice.id}>
                    <td>
                      <div className="source-cell">
                        <span className={`source-avatar invoice-${invoice.direction}`}>{invoice.direction === 'issued' ? '↗' : '↘'}</span>
                        <span><strong>{invoice.invoice_number}</strong><small>{invoice.description || 'No note'}</small></span>
                      </div>
                    </td>
                    <td>{invoice.partner_name}</td>
                    <td className="date-cell">{DIRECTION_LABELS[invoice.direction]}</td>
                    <td className="date-cell">{formatDate(invoice.issue_date)}</td>
                    <td className="date-cell">{formatDate(invoice.due_date)}</td>
                    <td><StatusBadge invoice={invoice} /></td>
                    <td className="amount-cell">{formatMoney(invoice.amount_cents)}</td>
                    <td>
                      <div className="row-actions">
                        {invoice.status === 'open' && (
                          <button aria-label={`Mark ${invoice.invoice_number} as paid`} className="row-action row-action-pay" disabled={busy} onClick={() => void markPaid(invoice)} type="button">Mark paid</button>
                        )}
                        <button aria-label={`Edit ${invoice.invoice_number}`} className="row-action" disabled={busy} onClick={() => setEditing(invoice)} type="button">Edit</button>
                        <button aria-label={`Delete ${invoice.invoice_number}`} className="row-action row-action-delete" disabled={busy} onClick={() => void removeInvoice(invoice)} type="button">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && !loadError && result?.data.length === 0 && (
                  <tr><td className="empty-cell" colSpan={COLUMN_COUNT}>
                    <span className="empty-icon">▧</span>
                    <strong>{filtered ? 'No matching invoices' : 'No invoices yet'}</strong>
                    <span>{filtered ? 'Try adjusting your filters.' : 'Add your first invoice to see it here.'}</span>
                    {!filtered && (
                      <button className="button button-primary empty-add" onClick={() => setAdding(true)} type="button">Add your first invoice</button>
                    )}
                  </td></tr>
                )}
                {loadError && (
                  <tr><td className="empty-cell error-cell" colSpan={COLUMN_COUNT}>
                    <strong>We couldn’t load your invoices</strong><span>{loadError}</span>
                    <button className="button button-quiet" onClick={reload} type="button">Try again</button>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
          <footer className="table-footer">
            <span>Showing <strong>{totalItems === 0 ? 0 : (page - 1) * filters.per_page + 1}–{Math.min(page * filters.per_page, totalItems)}</strong> of <strong>{totalItems}</strong></span>
            <div className="pagination">
              <button aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => changeFilter('page', page - 1)} type="button">←</button>
              <span>Page <strong>{page}</strong> of <strong>{Math.max(totalPages, 1)}</strong></span>
              <button aria-label="Next page" disabled={page >= totalPages || loading} onClick={() => changeFilter('page', page + 1)} type="button">→</button>
            </div>
          </footer>
        </section>
        <p className="page-footnote">All amounts are shown in USD. An open invoice is overdue from the day after its due date.</p>
      </div>

      {(adding || editing) && (
        <InvoiceForm
          invoice={editing}
          onClose={() => {
            if (!busy) {
              setAdding(false);
              setEditing(null);
            }
          }}
          onSave={saveInvoice}
        />
      )}
    </AppShell>
  );
}
