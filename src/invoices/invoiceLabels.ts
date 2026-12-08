import type { Direction, Invoice, InvoiceStatus } from './invoiceApi';

export const DIRECTION_LABELS: Record<Direction, string> = {
  issued: 'Issued',
  received: 'Received',
};

export const STATUS_LABELS: Record<InvoiceStatus, string> = {
  open: 'Open',
  paid: 'Paid',
  cancelled: 'Cancelled',
};

export type BadgeKind = InvoiceStatus | 'overdue';

/** What the status badge shows: an overdue invoice is flagged instead of plain "Open". */
export function badgeKind(invoice: Pick<Invoice, 'status' | 'is_overdue'>): BadgeKind {
  return invoice.is_overdue ? 'overdue' : invoice.status;
}

export const BADGE_LABELS: Record<BadgeKind, string> = {
  ...STATUS_LABELS,
  overdue: 'Overdue',
};
