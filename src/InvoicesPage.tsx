import { useEffect, useState, type FormEvent } from 'react';
import {
  createInvoice, deleteInvoice, listInvoices, updateInvoice, updateInvoiceStatus,
  type Invoice, type InvoiceInput,
} from './invoiceApi';

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const today = () => new Date().toISOString().slice(0, 10);
const cents = (value: string) => {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const result = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(result) && result > 0 ? result : null;
};

function InvoiceForm({ invoice, onClose, onSave }: { invoice: Invoice | null; onClose: () => void; onSave: (input: InvoiceInput) => Promise<void> }) {
  const [number, setNumber] = useState(invoice?.invoice_number ?? '');
  const [amount, setAmount] = useState(invoice ? (invoice.amount_cents / 100).toFixed(2) : '');
  const [issuedOn, setIssuedOn] = useState(invoice?.issued_on ?? today());
  const [dueOn, setDueOn] = useState(invoice?.due_on ?? today());
  const [notes, setNotes] = useState(invoice?.notes ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const amountCents = cents(amount);
    if (!number.trim() || amountCents === null || dueOn < issuedOn) {
      setError('Enter an invoice number, a positive amount, and a valid date range.');
      return;
    }
    setSaving(true); setError('');
    try { await onSave({ transaction_id: invoice?.transaction_id ?? null, invoice_number: number.trim(), amount_cents: amountCents, issued_on: issuedOn, due_on: dueOn, notes: notes.trim() || null }); }
    catch (value) { setError(value instanceof Error ? value.message : 'Could not save this invoice.'); }
    finally { setSaving(false); }
  }

  return <div className="modal-backdrop"><section aria-labelledby="invoice-dialog-title" aria-modal="true" className="modal" role="dialog">
    <div className="modal-heading"><div><p className="eyebrow">INVOICE TRACKING</p><h2 id="invoice-dialog-title">{invoice ? 'Edit invoice' : 'Add invoice'}</h2></div><button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button">×</button></div>
    <form className="income-form" onSubmit={submit}>
      <label>Invoice number<input autoFocus maxLength={120} onChange={(event) => setNumber(event.target.value)} required value={number} /></label>
      <div className="form-row"><label>Amount <span className="field-note">USD</span><input inputMode="decimal" onChange={(event) => setAmount(event.target.value)} required value={amount} /></label><label>Issued on<input onChange={(event) => setIssuedOn(event.target.value)} required type="date" value={issuedOn} /></label></div>
      <label>Due on<input onChange={(event) => setDueOn(event.target.value)} required type="date" value={dueOn} /></label>
      <label>Notes <span className="field-note">OPTIONAL</span><textarea maxLength={500} onChange={(event) => setNotes(event.target.value)} rows={3} value={notes} /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions"><button className="button button-quiet" onClick={onClose} type="button">Cancel</button><button className="button button-primary" disabled={saving} type="submit">{saving ? 'Saving…' : 'Save invoice'}</button></div>
    </form>
  </section></div>;
}

export default function InvoicesPage() {
  const [result, setResult] = useState<Awaited<ReturnType<typeof listInvoices>> | null>(null);
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Invoice | null>(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listInvoices(1, status, controller.signal).then(setResult).catch((value) => { if (value instanceof Error && value.name !== 'AbortError') setError(value.message); });
    return () => controller.abort();
  }, [status, refresh]);

  async function save(input: InvoiceInput) { if (editing) await updateInvoice(editing.id, input); else await createInvoice(input); setAdding(false); setEditing(null); setRefresh((value) => value + 1); }
  async function remove(invoice: Invoice) { if (!window.confirm(`Delete invoice ${invoice.invoice_number}?`)) return; await deleteInvoice(invoice.id); setRefresh((value) => value + 1); }
  async function toggle(invoice: Invoice) { await updateInvoiceStatus(invoice.id, invoice.status === 'paid' ? 'open' : 'paid'); setRefresh((value) => value + 1); }

  return <div className="app-shell"><aside className="sidebar"><a aria-label="Finance Management home" className="brand" href="/"> <span className="brand-mark">f.</span><span className="brand-name">fin<span>well</span></span></a><div className="workspace-label">WORKSPACE</div><nav aria-label="Main navigation" className="side-nav"><a className="nav-item" href="/">Income</a><a aria-current="page" className="nav-item nav-item-active" href="/invoices">Invoices</a></nav></aside><main className="main-content"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Invoices</strong></div></header><div className="page-content"><section className="welcome-row"><div><p className="eyebrow">DEADLINES UNDER CONTROL</p><h1>Invoices <span className="title-dot">.</span></h1><p className="page-subtitle">Track what needs to be paid and when.</p></div><button className="button button-primary add-button" onClick={() => setAdding(true)} type="button">+ Add invoice</button></section><section className="transactions-panel"><div className="panel-heading"><div><h2>Invoice records</h2><p>Open invoices, paid invoices, and overdue obligations.</p></div><select aria-label="Filter invoices by status" onChange={(event) => setStatus(event.target.value)} value={status}><option value="">All statuses</option><option value="open">Open</option><option value="paid">Paid</option><option value="overdue">Overdue</option></select></div><div className="table-wrap"><table><thead><tr><th>INVOICE</th><th>ISSUED</th><th>DUE</th><th>STATUS</th><th className="amount-heading">AMOUNT</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{result?.data.map((invoice) => <tr key={invoice.id}><td><strong>{invoice.invoice_number}</strong><small>{invoice.notes || 'No notes'}</small></td><td className="date-cell">{invoice.issued_on}</td><td className="date-cell">{invoice.due_on}</td><td><span className={`category invoice-status-${invoice.status}`}>{invoice.status}</span></td><td className="amount-cell">{money.format(invoice.amount_cents / 100)}</td><td><div className="row-actions"><button className="row-action" onClick={() => setEditing(invoice)} type="button">Edit</button><button className="row-action" onClick={() => void toggle(invoice)} type="button">{invoice.status === 'paid' ? 'Reopen' : 'Mark paid'}</button><button className="row-action row-action-delete" onClick={() => void remove(invoice)} type="button">Delete</button></div></td></tr>)}{!result?.data.length && !error && <tr><td className="empty-cell" colSpan={6}><strong>No invoices yet</strong><span>Add an invoice to start tracking payment deadlines.</span></td></tr>}{error && <tr><td className="empty-cell error-cell" colSpan={6}><strong>Could not load invoices</strong><span>{error}</span></td></tr>}</tbody></table></div></section><p className="page-footnote">All amounts are shown in USD.</p></div></main>{(adding || editing) && <InvoiceForm invoice={editing} onClose={() => { setAdding(false); setEditing(null); }} onSave={save} />}</div>;
}
