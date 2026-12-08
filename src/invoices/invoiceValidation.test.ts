import { describe, expect, it } from 'vitest';
import { toInput, type Invoice } from './invoiceApi';
import {
  AMOUNT_ERROR,
  invoiceToForm,
  newInvoiceForm,
  validateInvoiceForm,
  type InvoiceFormValues,
} from './invoiceValidation';

const ISSUE_DATE = '2026-12-01';

function form(changes: Partial<InvoiceFormValues> = {}): InvoiceFormValues {
  return {
    ...newInvoiceForm(ISSUE_DATE),
    invoice_number: 'INV-1',
    partner_name: 'Acme Ltd.',
    amount: '1500',
    ...changes,
  };
}

function errorsOf(changes: Partial<InvoiceFormValues>) {
  return validateInvoiceForm(form(changes)).errors;
}

describe('a new invoice form', () => {
  it('starts as an open issued invoice due in 14 days', () => {
    expect(newInvoiceForm(ISSUE_DATE)).toMatchObject({
      direction: 'issued',
      status: 'open',
      issue_date: ISSUE_DATE,
      due_date: '2026-12-15',
      paid_on: '',
      income_id: '',
    });
  });
});

describe('validateInvoiceForm', () => {
  it('trims the text fields and builds the request body', () => {
    const result = validateInvoiceForm(
      form({ invoice_number: '  INV-7 ', partner_name: ' Acme ', amount: '12.5', description: '  ' }),
    );

    expect(result.errors).toBeUndefined();
    expect(result.input).toEqual({
      invoice_number: 'INV-7',
      direction: 'issued',
      partner_name: 'Acme',
      amount_cents: 1250,
      issue_date: ISSUE_DATE,
      due_date: '2026-12-15',
      status: 'open',
      paid_on: null,
      description: null,
      income_id: null,
    });
  });

  it.each<[string, Partial<InvoiceFormValues>, Partial<Record<keyof InvoiceFormValues, string>>]>([
    ['a blank invoice number', { invoice_number: '   ' }, { invoice_number: 'Enter the invoice number.' }],
    ['an invoice number of 51 characters', { invoice_number: 'N'.repeat(51) }, { invoice_number: 'The invoice number can be at most 50 characters.' }],
    ['a blank partner', { partner_name: '' }, { partner_name: 'Enter the partner name.' }],
    ['a partner name of 121 characters', { partner_name: 'P'.repeat(121) }, { partner_name: 'The partner name can be at most 120 characters.' }],
    ['a zero amount', { amount: '0' }, { amount: AMOUNT_ERROR }],
    ['an amount with three decimals', { amount: '1.234' }, { amount: AMOUNT_ERROR }],
    ['a missing issue date', { issue_date: '' }, { issue_date: 'Choose the issue date.' }],
    ['a missing due date', { due_date: '' }, { due_date: 'Choose the due date.' }],
    ['a due date before the issue date', { due_date: '2026-11-30' }, { due_date: 'The due date cannot be before the issue date.' }],
    ['a paid invoice without a payment date', { status: 'paid', paid_on: '' }, { paid_on: 'Choose the payment date of a paid invoice.' }],
    ['a payment before the issue date', { status: 'paid', paid_on: '2026-11-30' }, { paid_on: 'The payment date cannot be before the issue date.' }],
    ['a note of 501 characters', { description: 'x'.repeat(501) }, { description: 'The note can be at most 500 characters.' }],
  ])('rejects %s', (_, changes, expected) => {
    expect(errorsOf(changes)).toEqual(expected);
  });

  it('reports every invalid field at once', () => {
    expect(Object.keys(errorsOf({ invoice_number: '', partner_name: '', amount: '' }) ?? {})).toEqual([
      'invoice_number',
      'partner_name',
      'amount',
    ]);
  });

  it.each<[string, Partial<InvoiceFormValues>]>([
    ['the longest invoice number', { invoice_number: 'N'.repeat(50) }],
    ['the longest partner name', { partner_name: 'P'.repeat(120) }],
    ['the longest note', { description: 'x'.repeat(500) }],
    ['characters outside the basic plane counted once', { invoice_number: '🧾'.repeat(50) }],
    ['a due date on the issue date', { due_date: ISSUE_DATE }],
    ['a payment on the issue date', { status: 'paid', paid_on: ISSUE_DATE }],
  ])('accepts %s', (_, changes) => {
    expect(errorsOf(changes)).toBeUndefined();
  });

  it('sends the payment date only for a paid invoice', () => {
    expect(validateInvoiceForm(form({ status: 'paid', paid_on: '2026-12-10' })).input?.paid_on).toBe('2026-12-10');
    expect(validateInvoiceForm(form({ status: 'cancelled', paid_on: '2026-12-10' })).input?.paid_on).toBeNull();
  });

  it('sends the linked income only for an issued invoice', () => {
    expect(validateInvoiceForm(form({ income_id: 'income-1' })).input?.income_id).toBe('income-1');
    expect(
      validateInvoiceForm(form({ direction: 'received', income_id: 'income-1' })).input?.income_id,
    ).toBeNull();
  });
});

describe('invoiceToForm', () => {
  it('round-trips a stored invoice through the form unchanged', () => {
    const invoice: Invoice = {
      id: 'invoice-1',
      invoice_number: 'INV-9',
      direction: 'issued',
      partner_name: 'Acme',
      amount_cents: 99_99,
      issue_date: ISSUE_DATE,
      due_date: '2026-12-31',
      status: 'paid',
      paid_on: '2026-12-05',
      description: 'Website care',
      income_id: 'income-3',
      is_overdue: false,
      created_at: '2026-12-01T10:00:00Z',
      updated_at: '2026-12-05T10:00:00Z',
    };

    expect(validateInvoiceForm(invoiceToForm(invoice)).input).toEqual(toInput(invoice));
  });

  it('shows missing optional values as empty fields', () => {
    expect(
      invoiceToForm({
        id: 'invoice-2',
        invoice_number: 'INV-10',
        direction: 'received',
        partner_name: 'Utility Co.',
        amount_cents: 100,
        issue_date: ISSUE_DATE,
        due_date: ISSUE_DATE,
        status: 'open',
        paid_on: null,
        description: null,
        income_id: null,
        is_overdue: true,
        created_at: '2026-12-01T10:00:00Z',
        updated_at: '2026-12-01T10:00:00Z',
      }),
    ).toMatchObject({ amount: '1.00', paid_on: '', description: '', income_id: '' });
  });
});
