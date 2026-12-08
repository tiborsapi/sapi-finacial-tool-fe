import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { InvoiceStatus } from './invoiceApi';
import StatusBadge from './StatusBadge';

describe('StatusBadge', () => {
  it.each<[InvoiceStatus, boolean, string, string]>([
    ['open', false, 'Open', 'status-open'],
    ['open', true, 'Overdue', 'status-overdue'],
    ['paid', false, 'Paid', 'status-paid'],
    ['cancelled', false, 'Cancelled', 'status-cancelled'],
  ])('shows a %s invoice (overdue: %s) as %s', (status, isOverdue, label, className) => {
    render(<StatusBadge invoice={{ status, is_overdue: isOverdue }} />);
    expect(screen.getByText(label).className).toBe(`status ${className}`);
  });
});
