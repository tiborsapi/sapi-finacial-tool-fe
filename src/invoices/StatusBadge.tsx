import type { Invoice } from './invoiceApi';
import { BADGE_LABELS, badgeKind } from './invoiceLabels';

export default function StatusBadge({ invoice }: { invoice: Pick<Invoice, 'status' | 'is_overdue'> }) {
  const kind = badgeKind(invoice);
  return (
    <span className={`status status-${kind}`}>
      <i />
      {BADGE_LABELS[kind]}
    </span>
  );
}
