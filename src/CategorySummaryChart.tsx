import { useEffect, useState } from 'react';
import {
  categoryColor,
  categoryShares,
  describePeriod,
  formatPercent,
  type CategoryShare,
} from './categorySummary';
import { formatMoney } from './format';
import { getIncomeSummary, type IncomeSummary } from './incomeApi';

const CENTER = 100;
const RADIUS = 90;

function point(angle: number) {
  return [
    CENTER + RADIUS * Math.cos(angle),
    CENTER + RADIUS * Math.sin(angle),
  ] as const;
}

function PieSlices({ shares }: { shares: CategoryShare[] }) {
  if (shares.length === 1) {
    const [only] = shares;
    return (
      <circle
        cx={CENTER}
        cy={CENTER}
        data-category={only.category}
        fill={categoryColor(only.category)}
        r={RADIUS}
      >
        <title>{`${only.category}: ${formatMoney(only.total_cents)} (${formatPercent(only.percent)})`}</title>
      </circle>
    );
  }

  let start = -Math.PI / 2;
  return (
    <>
      {shares.map((share) => {
        const sweep = (share.percent / 100) * 2 * Math.PI;
        const end = start + sweep;
        const [x1, y1] = point(start);
        const [x2, y2] = point(end);
        const largeArc = sweep > Math.PI ? 1 : 0;
        start = end;
        return (
          <path
            d={`M ${CENTER} ${CENTER} L ${x1} ${y1} A ${RADIUS} ${RADIUS} 0 ${largeArc} 1 ${x2} ${y2} Z`}
            data-category={share.category}
            fill={categoryColor(share.category)}
            key={share.category}
          >
            <title>{`${share.category}: ${formatMoney(share.total_cents)} (${formatPercent(share.percent)})`}</title>
          </path>
        );
      })}
    </>
  );
}

/**
 * Pie chart of the income distribution by category for a date range.
 * It only depends on the date range (and `refreshKey`), never on the list's
 * category filter, search text or page.
 */
export default function CategorySummaryChart({
  from,
  to,
  refreshKey = 0,
}: {
  from: string;
  to: string;
  refreshKey?: number;
}) {
  const [summary, setSummary] = useState<IncomeSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    getIncomeSummary({ from, to }, controller.signal)
      .then((response) => {
        setSummary(response);
        setError('');
      })
      .catch((requestError: unknown) => {
        if (requestError instanceof Error && requestError.name === 'AbortError') return;
        setSummary(null);
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load the category summary.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [from, to, refreshKey, retry]);

  const shares = summary ? categoryShares(summary.by_category, summary.total_cents) : [];
  const empty = !loading && !error && summary !== null && shares.length === 0;

  return (
    <section
      aria-busy={loading}
      aria-label="Income by category"
      className="chart-panel"
      data-testid="category-chart"
    >
      <div className="panel-heading">
        <div>
          <h2>Income by category</h2>
          <p>Where your income comes from · {describePeriod(from, to)}</p>
        </div>
      </div>

      {loading && !summary && !error && (
        <div className="chart-state chart-skeleton" role="status">Loading category summary…</div>
      )}

      {error && (
        <div className="chart-state chart-error" role="alert">
          <strong>We couldn’t load the category summary</strong>
          <span>{error}</span>
          <button className="button button-quiet" onClick={() => setRetry((current) => current + 1)} type="button">
            Try again
          </button>
        </div>
      )}

      {empty && (
        <div className="chart-state chart-empty" data-testid="category-chart-empty">
          <strong>No income in this period</strong>
          <span>Add income or widen the date range to see the breakdown.</span>
        </div>
      )}

      {!error && shares.length > 0 && (
        <div className="chart-body">
          <svg
            aria-label="Pie chart of income by category"
            className="pie-chart"
            role="img"
            viewBox="0 0 200 200"
          >
            <PieSlices shares={shares} />
          </svg>
          <ul aria-label="Category breakdown" className="chart-legend">
            {shares.map((share) => (
              <li data-category={share.category} key={share.category}>
                <i style={{ background: categoryColor(share.category) }} />
                <span className="chart-name">{share.category}</span>
                <span className="chart-amount">{formatMoney(share.total_cents)}</span>
                <span className="chart-percent">{formatPercent(share.percent)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
