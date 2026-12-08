import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { formatDate, formatMoney, today } from '../format';
import { ApiError } from '../http';
import { listIncomes, type Income } from '../incomeApi';
import { DIRECTIONS, STATUSES, type Invoice, type InvoiceInput } from './invoiceApi';
import {
  invoiceToForm,
  MAX_LENGTH,
  newInvoiceForm,
  validateInvoiceForm,
  type InvoiceFormErrors,
  type InvoiceFormValues,
} from './invoiceValidation';
import { DIRECTION_LABELS, STATUS_LABELS } from './invoiceLabels';

export const DUPLICATE_NUMBER_ERROR = 'This invoice number already exists.';

/** The most recent incomes offered for linking; the backend's largest page. */
const LINKABLE_INCOMES = 100;

function useLinkableIncomes() {
  const [incomes, setIncomes] = useState<Income[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listIncomes(
      {
        page: 1,
        per_page: LINKABLE_INCOMES,
        q: '',
        category: '',
        from: '',
        to: '',
        sort_by: 'received_on',
        sort_order: 'desc',
      },
      controller.signal,
    )
      .then((list) => setIncomes(list.data))
      .catch((error: unknown) => {
        if (!(error instanceof Error && error.name === 'AbortError')) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  return { incomes, loading, failed };
}

function Field({
  children,
  error,
  label,
  name,
  note,
}: {
  children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid': boolean }) => ReactNode;
  error?: string;
  label: string;
  name: keyof InvoiceFormValues;
  note?: string;
}) {
  const id = `invoice-${name}`;
  const errorId = `${id}-error`;
  return (
    <div className="form-field">
      <label htmlFor={id}>
        {label}
        {note && <span className="field-note">{note}</span>}
      </label>
      {children({ id, 'aria-describedby': error ? errorId : undefined, 'aria-invalid': Boolean(error) })}
      {error && <span className="field-error" id={errorId}>{error}</span>}
    </div>
  );
}

export default function InvoiceForm({
  invoice,
  onClose,
  onSave,
}: {
  invoice: Invoice | null;
  onClose: () => void;
  onSave: (input: InvoiceInput) => Promise<void>;
}) {
  const [values, setValues] = useState(() => (invoice ? invoiceToForm(invoice) : newInvoiceForm(today())));
  const [errors, setErrors] = useState<InvoiceFormErrors>({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const { incomes, loading: incomesLoading, failed: incomesFailed } = useLinkableIncomes();

  function change<Key extends keyof InvoiceFormValues>(key: Key, value: InvoiceFormValues[Key]) {
    setValues((current) => {
      const next = { ...current, [key]: value };
      // Marking an invoice paid most often happens on the day it is paid.
      if (key === 'status' && value === 'paid' && current.paid_on === '') next.paid_on = today();
      return next;
    });
    setErrors((current) => ({ ...current, [key]: undefined }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateInvoiceForm(values);
    if (result.errors) {
      setErrors(result.errors);
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      await onSave(result.input);
    } catch (saveError) {
      if (saveError instanceof ApiError && saveError.status === 409) {
        setErrors({ invoice_number: DUPLICATE_NUMBER_ERROR });
      } else {
        setFormError(saveError instanceof Error ? saveError.message : 'Could not save this invoice.');
      }
    } finally {
      setSaving(false);
    }
  }

  const linkedIncomeMissing =
    values.income_id !== '' && !incomes.some((income) => income.id === values.income_id);

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        aria-labelledby="invoice-dialog-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">{invoice ? 'UPDATE INVOICE' : 'NEW INVOICE'}</p>
            <h2 id="invoice-dialog-title">{invoice ? 'Edit invoice' : 'Add invoice'}</h2>
          </div>
          <button aria-label="Close dialog" className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </div>
        <form className="income-form" noValidate onSubmit={submit}>
          <div className="form-row">
            <Field error={errors.invoice_number} label="Invoice number" name="invoice_number">
              {(props) => (
                <input
                  {...props}
                  autoFocus
                  maxLength={MAX_LENGTH.invoice_number}
                  onChange={(event) => change('invoice_number', event.target.value)}
                  placeholder="e.g. INV-2026-0042"
                  value={values.invoice_number}
                />
              )}
            </Field>
            <Field label="Direction" name="direction">
              {(props) => (
                <select
                  {...props}
                  onChange={(event) => change('direction', event.target.value as InvoiceFormValues['direction'])}
                  value={values.direction}
                >
                  {DIRECTIONS.map((direction) => (
                    <option key={direction} value={direction}>{DIRECTION_LABELS[direction]}</option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <Field error={errors.partner_name} label="Partner" name="partner_name">
            {(props) => (
              <input
                {...props}
                maxLength={MAX_LENGTH.partner_name}
                onChange={(event) => change('partner_name', event.target.value)}
                placeholder="e.g. Acme Ltd."
                value={values.partner_name}
              />
            )}
          </Field>
          <div className="form-row">
            <Field error={errors.amount} label="Amount" name="amount" note="USD">
              {(props) => (
                <input
                  {...props}
                  inputMode="decimal"
                  onChange={(event) => change('amount', event.target.value)}
                  placeholder="0.00"
                  value={values.amount}
                />
              )}
            </Field>
            <Field label="Status" name="status">
              {(props) => (
                <select
                  {...props}
                  onChange={(event) => change('status', event.target.value as InvoiceFormValues['status'])}
                  value={values.status}
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>{STATUS_LABELS[status]}</option>
                  ))}
                </select>
              )}
            </Field>
          </div>
          <div className="form-row">
            <Field error={errors.issue_date} label="Issue date" name="issue_date">
              {(props) => (
                <input
                  {...props}
                  onChange={(event) => change('issue_date', event.target.value)}
                  type="date"
                  value={values.issue_date}
                />
              )}
            </Field>
            <Field error={errors.due_date} label="Due date" name="due_date">
              {(props) => (
                <input
                  {...props}
                  min={values.issue_date}
                  onChange={(event) => change('due_date', event.target.value)}
                  type="date"
                  value={values.due_date}
                />
              )}
            </Field>
          </div>
          {values.status === 'paid' && (
            <Field error={errors.paid_on} label="Paid on" name="paid_on">
              {(props) => (
                <input
                  {...props}
                  min={values.issue_date}
                  onChange={(event) => change('paid_on', event.target.value)}
                  type="date"
                  value={values.paid_on}
                />
              )}
            </Field>
          )}
          {values.direction === 'issued' && (
            <Field
              label="Linked income"
              name="income_id"
              note={incomesFailed ? 'COULD NOT LOAD INCOMES' : 'OPTIONAL'}
            >
              {(props) => (
                <select
                  {...props}
                  aria-busy={incomesLoading}
                  onChange={(event) => change('income_id', event.target.value)}
                  value={values.income_id}
                >
                  <option value="">No linked income</option>
                  {linkedIncomeMissing && <option value={values.income_id}>Current linked income</option>}
                  {incomes.map((income) => (
                    <option key={income.id} value={income.id}>
                      {income.source} · {formatMoney(income.amount_cents)} · {formatDate(income.received_on)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          )}
          <Field error={errors.description} label="Note" name="description" note="OPTIONAL">
            {(props) => (
              <textarea
                {...props}
                maxLength={MAX_LENGTH.description}
                onChange={(event) => change('description', event.target.value)}
                placeholder="Add a note about this invoice"
                rows={3}
                value={values.description}
              />
            )}
          </Field>
          {formError && <p className="form-error" role="alert">{formError}</p>}
          <div className="modal-actions">
            <button className="button button-quiet" onClick={onClose} type="button">Cancel</button>
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? 'Saving…' : invoice ? 'Save changes' : 'Add invoice'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
