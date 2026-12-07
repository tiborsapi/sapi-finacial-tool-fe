import { useEffect, useState, type FormEvent } from 'react';
import {
  BUDGET_CATEGORIES,
  createBudget,
  deleteBudget,
  listBudgets,
  updateBudget,
  type Budget,
  type BudgetFilters,
  type BudgetInput,
} from './budgetApi';

function currentMonth() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const initialFilters: BudgetFilters = {
  page: 1,
  per_page: 8,
  q: '',
  category: '',
  month: '',
  sort_by: 'month',
  sort_order: 'desc',
};

const money = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

function formatMoney(cents: number) {
  return money.format(cents / 100);
}

function amountToCents(value: string, allowZero = false) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  if (allowZero ? cents < 0 : cents <= 0) return null;
  return cents;
}

function BudgetForm({
  budget,
  onClose,
  onSave,
}: {
  budget: Budget | null;
  onClose: () => void;
  onSave: (input: BudgetInput) => Promise<void>;
}) {
  const [category, setCategory] = useState<string>(budget?.category ?? 'Food');
  const [limit, setLimit] = useState(
    budget ? (budget.limit_cents / 100).toFixed(2) : '',
  );
  const [spent, setSpent] = useState(
    budget ? (budget.spent_cents / 100).toFixed(2) : '0.00',
  );
  const [month, setMonth] = useState(budget?.month ?? currentMonth());
  const [description, setDescription] = useState(budget?.description ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const limitCents = amountToCents(limit, false);
    if (limitCents === null) {
      setError('Enter a budget limit greater than zero with up to two decimal places.');
      return;
    }
    const spentCents = amountToCents(spent, true);
    if (spentCents === null) {
      setError('Enter a valid non-negative spent amount.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await onSave({
        category,
        limit_cents: limitCents,
        spent_cents: spentCents,
        month: month.trim(),
        description: description.trim() || null,
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error ? saveError.message : 'Could not save this budget.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        aria-labelledby="budget-dialog-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">{budget ? 'UPDATE BUDGET' : 'NEW BUDGET'}</p>
            <h2 id="budget-dialog-title">{budget ? 'Edit budget' : 'Add budget'}</h2>
          </div>
          <button
            aria-label="Close dialog"
            className="icon-button"
            onClick={onClose}
            type="button"
          >
            ×
          </button>
        </div>
        <form className="income-form" onSubmit={submit}>
          <div className="form-row">
            <label>
              Category
              <select
                onChange={(event) => setCategory(event.target.value)}
                value={category}
              >
                {BUDGET_CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Month
              <input
                onChange={(event) => setMonth(event.target.value)}
                required
                type="month"
                value={month}
              />
            </label>
          </div>
          <div className="form-row">
            <label>
              Monthly limit <span className="field-note">USD</span>
              <input
                autoFocus
                inputMode="decimal"
                onChange={(event) => setLimit(event.target.value)}
                placeholder="400.00"
                required
                value={limit}
              />
            </label>
            <label>
              Spent so far <span className="field-note">USD</span>
              <input
                inputMode="decimal"
                onChange={(event) => setSpent(event.target.value)}
                placeholder="0.00"
                required
                value={spent}
              />
            </label>
          </div>
          <label>
            Note <span className="field-note">OPTIONAL</span>
            <textarea
              maxLength={500}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Add a note about this budget plan"
              rows={3}
              value={description}
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button className="button button-quiet" onClick={onClose} type="button">
              Cancel
            </button>
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? 'Saving…' : budget ? 'Save changes' : 'Add budget'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export function BudgetsPanel() {
  const [filters, setFilters] = useState(initialFilters);
  const [searchText, setSearchText] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof listBudgets>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Budget | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) =>
        current.q === searchText ? current : { ...current, q: searchText, page: 1 },
      );
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    listBudgets(filters)
      .then((response) => {
        if (!active) return;
        setResult(response);
        setError('');
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : 'Could not load budget records.',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filters, refresh]);

  function changeFilter<Key extends keyof BudgetFilters>(
    key: Key,
    value: BudgetFilters[Key],
  ) {
    setFilters((current) => {
      if (key === 'page') {
        return { ...current, page: Number(value) };
      }
      return { ...current, [key]: value, page: 1 };
    });
  }

  function changeSort(field: string) {
    setFilters((current) => ({
      ...current,
      sort_by: field,
      sort_order:
        current.sort_by === field && current.sort_order === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  }

  async function saveBudget(input: BudgetInput) {
    setBusy(true);
    try {
      if (editing) await updateBudget(editing.id, input);
      else await createBudget(input);
      setEditing(null);
      setAdding(false);
      setRefresh((current) => current + 1);
    } finally {
      setBusy(false);
    }
  }

  async function removeBudget(budget: Budget) {
    if (
      !window.confirm(
        `Delete the "${budget.category}" budget for ${budget.month}? This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      await deleteBudget(budget.id);
      if (result?.data.length === 1 && (filters.page ?? 1) > 1) {
        setFilters((current) => ({ ...current, page: (current.page ?? 1) - 1 }));
      } else {
        setRefresh((current) => current + 1);
      }
    } catch (deleteError) {
      setError(
        deleteError instanceof Error
          ? deleteError.message
          : 'Could not delete this budget.',
      );
    } finally {
      setBusy(false);
    }
  }

  const page = result?.pagination.page ?? filters.page ?? 1;
  const totalPages = result?.pagination.total_pages ?? 0;
  const totalItems = result?.pagination.total_items ?? 0;
  const totalLimit = result?.total_limit_cents ?? 0;
  const totalSpent = result?.total_spent_cents ?? 0;
  const totalRemaining = totalLimit - totalSpent;

  return (
    <>
      <section className="welcome-row">
        <div>
          <p className="eyebrow">PLAN & CONTROL</p>
          <h1>
            Budgets <span className="title-dot">.</span>
          </h1>
          <p className="page-subtitle">Set monthly limits and keep your spending on track.</p>
        </div>
        <button
          className="button button-primary add-button"
          onClick={() => setAdding(true)}
          type="button"
        >
          <span className="plus">+</span> Add budget
        </button>
      </section>

      <section aria-label="Budget summary" className="summary-grid">
        <article className="summary-card summary-main">
          <div className="summary-label">
            TOTAL BUDGET <span className="summary-icon">◎</span>
          </div>
          <div className="summary-value">
            {loading && !result ? '—' : formatMoney(totalLimit)}
          </div>
          <div className="summary-foot">
            <span className="summary-accent">●</span> Planned across matching budgets
          </div>
          <div aria-hidden="true" className="summary-decoration">
            <i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i />
          </div>
        </article>
        <article className="summary-card">
          <div className="summary-label">
            TOTAL SPENT <span className="summary-icon summary-icon-soft">↘</span>
          </div>
          <div className="summary-value summary-value-dark">
            {loading && !result ? '—' : formatMoney(totalSpent)}
          </div>
          <div className="summary-foot">
            {totalLimit > 0
              ? `${Math.round((totalSpent / totalLimit) * 100)}% of planned budget used`
              : 'No budget limit set yet'}
          </div>
        </article>
        <article className="summary-card">
          <div className="summary-label">
            REMAINING <span className="summary-icon summary-icon-soft">◷</span>
          </div>
          <div
            className={`summary-value ${
              totalRemaining < 0 ? 'budget-over-text' : 'summary-value-dark'
            }`}
          >
            {loading && !result ? '—' : formatMoney(totalRemaining)}
          </div>
          <div className="summary-foot">
            {totalRemaining < 0 ? 'Over budget limit' : 'Available to spend'}
          </div>
        </article>
      </section>

      <section aria-label="Budget allocations" className="transactions-panel" id="budgets">
        <div className="panel-heading">
          <div>
            <h2>Monthly budgets</h2>
            <p>Track category limits and remaining balances.</p>
          </div>
          <span className="record-count">
            {totalItems} {totalItems === 1 ? 'budget' : 'budgets'}
          </span>
        </div>

        <div className="toolbar">
          <label className="search-box">
            <span aria-hidden="true" className="search-icon">
              ⌕
            </span>
            <input
              aria-label="Search budgets"
              onChange={(event) => setSearchText(event.target.value)}
              placeholder="Search category or note..."
              value={searchText}
            />
          </label>
          <label className="filter-control">
            <span className="filter-label">Category</span>
            <select
              aria-label="Filter by category"
              onChange={(event) => changeFilter('category', event.target.value)}
              value={filters.category ?? ''}
            >
              <option value="">All categories</option>
              {BUDGET_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-control date-filter">
            <span className="filter-label">Month</span>
            <input
              aria-label="Filter by month"
              onChange={(event) => changeFilter('month', event.target.value)}
              type="month"
              value={filters.month ?? ''}
            />
          </label>
          <button
            aria-label="Toggle sort order"
            className="sort-toggle"
            onClick={() =>
              changeFilter('sort_order', filters.sort_order === 'desc' ? 'asc' : 'desc')
            }
            type="button"
          >
            {filters.sort_order === 'desc' ? '↓' : '↑'} Sort
          </button>
        </div>

        <div aria-live="polite" className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>
                  <button onClick={() => changeSort('category')} type="button">
                    CATEGORY <span>↕</span>
                  </button>
                </th>
                <th>
                  <button onClick={() => changeSort('month')} type="button">
                    MONTH <span>↕</span>
                  </button>
                </th>
                <th>PROGRESS</th>
                <th className="amount-heading">
                  <button onClick={() => changeSort('spent')} type="button">
                    SPENT / LIMIT <span>↕</span>
                  </button>
                </th>
                <th>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {loading &&
                !result &&
                Array.from({ length: 4 }, (_, index) => (
                  <tr className="skeleton-row" key={`skeleton-${index}`}>
                    <td colSpan={5}>
                      <span />
                    </td>
                  </tr>
                ))}
              {result?.data.map((budget) => {
                const pct =
                  budget.limit_cents > 0
                    ? Math.round((budget.spent_cents / budget.limit_cents) * 100)
                    : 0;
                const barWidth = Math.min(pct, 100);
                const statusClass =
                  pct > 100
                    ? 'budget-bar-danger'
                    : pct >= 80
                      ? 'budget-bar-warn'
                      : 'budget-bar-ok';
                const remaining = budget.limit_cents - budget.spent_cents;

                return (
                  <tr key={budget.id}>
                    <td>
                      <div className="source-cell">
                        <span
                          className={`source-avatar source-${budget.category.toLowerCase()}`}
                        >
                          {budget.category.charAt(0).toUpperCase()}
                        </span>
                        <span>
                          <strong>{budget.category}</strong>
                          <small>{budget.description || 'Monthly spending cap'}</small>
                        </span>
                      </div>
                    </td>
                    <td className="date-cell">{budget.month}</td>
                    <td className="budget-progress-cell">
                      <div className="budget-progress-meta">
                        <span>{pct}% used</span>
                        <small>
                          {remaining >= 0
                            ? `${formatMoney(remaining)} left`
                            : `${formatMoney(Math.abs(remaining))} over`}
                        </small>
                      </div>
                      <div className="budget-progress-track">
                        <div
                          className={`budget-progress-fill ${statusClass}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </td>
                    <td className="amount-cell">
                      <span className={pct > 100 ? 'budget-over-text' : ''}>
                        {formatMoney(budget.spent_cents)}
                      </span>{' '}
                      <small className="budget-limit-sub">
                        / {formatMoney(budget.limit_cents)}
                      </small>
                    </td>
                    <td>
                      <div className="row-actions">
                        <button
                          aria-label={`Edit ${budget.category} budget`}
                          className="row-action"
                          disabled={busy}
                          onClick={() => setEditing(budget)}
                          type="button"
                        >
                          Edit
                        </button>
                        <button
                          aria-label={`Delete ${budget.category} budget`}
                          className="row-action row-action-delete"
                          disabled={busy}
                          onClick={() => void removeBudget(budget)}
                          type="button"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && result?.data.length === 0 && (
                <tr>
                  <td className="empty-cell" colSpan={5}>
                    <span className="empty-icon">◎</span>
                    <strong>
                      {filters.q || filters.category || filters.month
                        ? 'No matching budgets'
                        : 'No budgets planned yet'}
                    </strong>
                    <span>
                      {filters.q || filters.category || filters.month
                        ? 'Try adjusting your filters.'
                        : 'Create your first monthly budget to track your limits.'}
                    </span>
                    {!filters.q && !filters.category && !filters.month && (
                      <button
                        className="button button-primary empty-add"
                        onClick={() => setAdding(true)}
                        type="button"
                      >
                        Add your first budget
                      </button>
                    )}
                  </td>
                </tr>
              )}
              {error && (
                <tr>
                  <td className="empty-cell error-cell" colSpan={5}>
                    <strong>We couldn’t load your budgets</strong>
                    <span>{error}</span>
                    <button
                      className="button button-quiet"
                      onClick={() => setRefresh((current) => current + 1)}
                      type="button"
                    >
                      Try again
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <footer className="table-footer">
          <span>
            Showing{' '}
            <strong>
              {totalItems === 0 ? 0 : (page - 1) * (filters.per_page ?? 8) + 1}–
              {Math.min(page * (filters.per_page ?? 8), totalItems)}
            </strong>{' '}
            of <strong>{totalItems}</strong>
          </span>
          <div className="pagination">
            <button
              aria-label="Previous page"
              disabled={page <= 1 || loading}
              onClick={() => changeFilter('page', page - 1)}
              type="button"
            >
              ←
            </button>
            <span>
              Page <strong>{page}</strong> of <strong>{Math.max(totalPages, 1)}</strong>
            </span>
            <button
              aria-label="Next page"
              disabled={page >= totalPages || loading}
              onClick={() => changeFilter('page', page + 1)}
              type="button"
            >
              →
            </button>
          </div>
        </footer>
      </section>
      <p className="page-footnote">All amounts are shown in USD.</p>

      {(adding || editing) && (
        <BudgetForm
          budget={editing}
          onClose={() => {
            if (!busy) {
              setAdding(false);
              setEditing(null);
            }
          }}
          onSave={saveBudget}
        />
      )}
    </>
  );
}