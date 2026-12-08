import { addDays, amountToCents, centsToAmount } from '../format';
import type { Direction, Invoice, InvoiceInput, InvoiceStatus } from './invoiceApi';

/** Days between the issue date and the due date of a new invoice. */
export const DEFAULT_PAYMENT_TERM_DAYS = 14;

/** Longest accepted values, the same limits the backend enforces. */
export const MAX_LENGTH = {
  invoice_number: 50,
  partner_name: 120,
  description: 500,
} as const;

/** The invoice form exactly as the user typed it. */
export interface InvoiceFormValues {
  invoice_number: string;
  direction: Direction;
  partner_name: string;
  amount: string;
  issue_date: string;
  due_date: string;
  status: InvoiceStatus;
  paid_on: string;
  description: string;
  income_id: string;
}

export type InvoiceFormErrors = Partial<Record<keyof InvoiceFormValues, string>>;

export type ValidationResult =
  | { input: InvoiceInput; errors?: undefined }
  | { input?: undefined; errors: InvoiceFormErrors };

export const AMOUNT_ERROR = 'Enter an amount greater than zero with up to two decimal places.';

export function newInvoiceForm(today: string): InvoiceFormValues {
  return {
    invoice_number: '',
    direction: 'issued',
    partner_name: '',
    amount: '',
    issue_date: today,
    due_date: addDays(today, DEFAULT_PAYMENT_TERM_DAYS),
    status: 'open',
    paid_on: '',
    description: '',
    income_id: '',
  };
}

export function invoiceToForm(invoice: Invoice): InvoiceFormValues {
  return {
    invoice_number: invoice.invoice_number,
    direction: invoice.direction,
    partner_name: invoice.partner_name,
    amount: centsToAmount(invoice.amount_cents),
    issue_date: invoice.issue_date,
    due_date: invoice.due_date,
    status: invoice.status,
    paid_on: invoice.paid_on ?? '',
    description: invoice.description ?? '',
    income_id: invoice.income_id ?? '',
  };
}

/** Counts characters the way the backend does (Unicode code points, not UTF-16 units). */
function length(value: string) {
  return [...value].length;
}

function requiredText(value: string, label: string, maxLength: number) {
  if (value === '') return `Enter the ${label}.`;
  if (length(value) > maxLength) return `The ${label} can be at most ${maxLength} characters.`;
  return undefined;
}

/**
 * Checks the form with the same rules as the backend and builds the request body.
 * Fields that do not apply are dropped: the payment date unless the invoice is paid,
 * and the linked income unless the invoice was issued.
 */
export function validateInvoiceForm(values: InvoiceFormValues): ValidationResult {
  const invoiceNumber = values.invoice_number.trim();
  const partnerName = values.partner_name.trim();
  const description = values.description.trim();
  const amountCents = amountToCents(values.amount);
  const paid = values.status === 'paid';
  const errors: InvoiceFormErrors = {};

  errors.invoice_number = requiredText(invoiceNumber, 'invoice number', MAX_LENGTH.invoice_number);
  errors.partner_name = requiredText(partnerName, 'partner name', MAX_LENGTH.partner_name);
  if (amountCents === null) errors.amount = AMOUNT_ERROR;
  if (values.issue_date === '') errors.issue_date = 'Choose the issue date.';
  if (values.due_date === '') {
    errors.due_date = 'Choose the due date.';
  } else if (values.issue_date !== '' && values.due_date < values.issue_date) {
    errors.due_date = 'The due date cannot be before the issue date.';
  }
  if (paid && values.paid_on === '') {
    errors.paid_on = 'Choose the payment date of a paid invoice.';
  } else if (paid && values.issue_date !== '' && values.paid_on < values.issue_date) {
    errors.paid_on = 'The payment date cannot be before the issue date.';
  }
  if (length(description) > MAX_LENGTH.description) {
    errors.description = `The note can be at most ${MAX_LENGTH.description} characters.`;
  }

  const found = Object.fromEntries(
    Object.entries(errors).filter(([, message]) => message !== undefined),
  ) as InvoiceFormErrors;
  if (Object.keys(found).length > 0 || amountCents === null) {
    return { errors: found };
  }

  return {
    input: {
      invoice_number: invoiceNumber,
      direction: values.direction,
      partner_name: partnerName,
      amount_cents: amountCents,
      issue_date: values.issue_date,
      due_date: values.due_date,
      status: values.status,
      paid_on: paid ? values.paid_on : null,
      description: description || null,
      income_id: values.direction === 'issued' && values.income_id !== '' ? values.income_id : null,
    },
  };
}
