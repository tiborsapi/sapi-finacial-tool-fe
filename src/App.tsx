import { useEffect, useState, type FormEvent } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { Routes, Route } from 'react-router-dom';
import { loadDisplayCurrency, saveDisplayCurrency } from './displayCurrency';
import { currentLanguage, LANGUAGES } from './i18n';
import { en } from './i18n/en';
import { amountInputValue, amountToCents, formatDate, formatMoney } from './i18n/format';
import {
  ApiRequestError,
  createIncome,
  CURRENCIES,
  deleteIncome,
  INCOME_CATEGORIES,
  listIncomes,
  updateIncome,
  type CurrencyCode,
  type Income,
  type IncomeFilters,
  type IncomeInput,
  type IncomeSortField,
} from './incomeApi';

const initialFilters: Omit<IncomeFilters, 'display_currency'> = {
  page: 1,
  per_page: 8,
  q: '',
  category: '',
  from: '',
  to: '',
  sort_by: 'received_on',
  sort_order: 'desc',
};

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function categoryClass(category: string) {
  return `category category-${category.toLowerCase()}`;
}

type ApiErrorCode = keyof typeof en.errors.api;
type FailedAction = 'load' | 'save' | 'delete';

function isApiErrorCode(code: string): code is ApiErrorCode {
  return Object.prototype.hasOwnProperty.call(en.errors.api, code);
}

/**
 * Errors are kept as values and translated while rendering, so a visible
 * message follows a language change.
 */
function useErrorMessage() {
  const { t } = useTranslation();
  return (error: unknown, action: FailedAction) => {
    if (error instanceof ApiRequestError) {
      if (error.code && isApiErrorCode(error.code)) return t(`errors.api.${error.code}`);
      return error.message;
    }
    return t(`errors.${action}`);
  };
}

function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  return (
    <select
      aria-label={t('language.label')}
      className="language-switcher"
      onChange={(event) => void i18n.changeLanguage(event.target.value)}
      value={currentLanguage()}
    >
      {Object.entries(LANGUAGES).map(([code, { name }]) => (
        <option key={code} lang={code} value={code}>{name}</option>
      ))}
    </select>
  );
}

function IncomeForm({
  income,
  defaultCurrency,
  onClose,
  onSave,
}: {
  income: Income | null;
  defaultCurrency: CurrencyCode;
  onClose: () => void;
  onSave: (input: IncomeInput) => Promise<void>;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [source, setSource] = useState(income?.source ?? '');
  const [amount, setAmount] = useState(
    income ? amountInputValue(income.amount_cents, currentLanguage()) : '',
  );
  const [category, setCategory] = useState<(typeof INCOME_CATEGORIES)[number]>(
    income?.category ?? 'Salary',
  );
  const [currency, setCurrency] = useState<CurrencyCode>(income?.currency ?? defaultCurrency);
  const [receivedOn, setReceivedOn] = useState(income?.received_on ?? today());
  const [description, setDescription] = useState(income?.description ?? '');
  const [invalidAmount, setInvalidAmount] = useState(false);
  const [saveError, setSaveError] = useState<{ cause: unknown } | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaveError(null);
    const amountCents = amountToCents(amount);
    setInvalidAmount(amountCents === null);
    if (amountCents === null) return;

    setSaving(true);
    try {
      await onSave({
        amount_cents: amountCents,
        currency,
        source: source.trim(),
        category,
        description: description.trim() || null,
        received_on: receivedOn,
      });
    } catch (cause) {
      setSaveError({ cause });
    } finally {
      setSaving(false);
    }
  }

  const error = invalidAmount
    ? t('errors.amountInput')
    : saveError && errorMessage(saveError.cause, 'save');

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        aria-labelledby="income-dialog-title"
        aria-modal="true"
        className="modal"
        role="dialog"
      >
        <div className="modal-heading">
          <div>
            <p className="eyebrow">{income ? t('form.updateRecord') : t('form.newRecord')}</p>
            <h2 id="income-dialog-title">{income ? t('form.editTitle') : t('form.addTitle')}</h2>
          </div>
          <button aria-label={t('form.close')} className="icon-button" onClick={onClose} type="button">
            ×
          </button>
        </div>
        <form className="income-form" onSubmit={submit}>
          <label>
            {t('form.source')}
            <input
              autoFocus
              maxLength={120}
              onChange={(event) => setSource(event.target.value)}
              placeholder={t('form.sourcePlaceholder')}
              required
              value={source}
            />
          </label>
          <div className="form-row">
            <label>
              {t('form.amount')}
              <input
                inputMode="decimal"
                onChange={(event) => setAmount(event.target.value)}
                placeholder={t('form.amountPlaceholder')}
                required
                value={amount}
              />
            </label>
            <label>
              {t('form.currency')}
              <select onChange={(event) => setCurrency(event.target.value as CurrencyCode)} value={currency}>
                {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>
              {t('form.category')}
              <select onChange={(event) => setCategory(event.target.value as typeof category)} value={category}>
                {INCOME_CATEGORIES.map((item) => <option key={item} value={item}>{t(`category.${item}`)}</option>)}
              </select>
            </label>
            <label>
              {t('form.receivedOn')}
              <input
                onChange={(event) => setReceivedOn(event.target.value)}
                required
                type="date"
                value={receivedOn}
              />
            </label>
          </div>
          <label>
            {t('form.note')} <span className="field-note">{t('form.optional')}</span>
            <textarea
              maxLength={500}
              onChange={(event) => setDescription(event.target.value)}
              placeholder={t('form.notePlaceholder')}
              rows={3}
              value={description}
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="modal-actions">
            <button className="button button-quiet" onClick={onClose} type="button">{t('form.cancel')}</button>
            <button className="button button-primary" disabled={saving} type="submit">
              {saving ? t('form.saving') : income ? t('form.save') : t('form.add')}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function DashboardPage() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const language = currentLanguage();
  const [filters, setFilters] = useState<IncomeFilters>(() => ({
    ...initialFilters,
    display_currency: loadDisplayCurrency(),
  }));
  const [searchText, setSearchText] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof listIncomes>> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ cause: unknown; action: FailedAction } | null>(null);
  const [editing, setEditing] = useState<Income | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setFilters((current) => current.q === searchText
        ? current
        : { ...current, q: searchText, page: 1 });
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [searchText]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    listIncomes(filters, controller.signal)
      .then((response) => {
        setResult(response);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (cause instanceof Error && cause.name === 'AbortError') return;
        setError({ cause, action: 'load' });
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [filters, refresh]);

  function changeFilter<Key extends keyof IncomeFilters>(key: Key, value: IncomeFilters[Key]) {
    setFilters((current) => {
      if (key === 'page') {
        return { ...current, page: Number(value) };
      }

      return { ...current, [key]: value, page: 1 };
    });
  }

  function changeSort(field: IncomeSortField) {
    setFilters((current) => ({
      ...current,
      sort_by: field,
      sort_order: current.sort_by === field && current.sort_order === 'desc' ? 'asc' : 'desc',
      page: 1,
    }));
  }

  function changeDisplayCurrency(currency: CurrencyCode) {
    saveDisplayCurrency(currency);
    // Only the presentation changes, so filters and page are kept.
    setFilters((current) => ({ ...current, display_currency: currency }));
  }

  async function saveIncome(input: IncomeInput) {
    setBusy(true);
    try {
      if (editing) await updateIncome(editing.id, input);
      else await createIncome(input);
      setEditing(null);
      setAdding(false);
      setRefresh((current) => current + 1);
    } finally {
      setBusy(false);
    }
  }

  async function removeIncome(income: Income) {
    if (!window.confirm(t('confirm.delete', { name: income.source }))) return;
    setBusy(true);
    setError(null);
    try {
      await deleteIncome(income.id);
      if (result?.data.length === 1 && filters.page > 1) {
        setFilters((current) => ({ ...current, page: current.page - 1 }));
      } else {
        setRefresh((current) => current + 1);
      }
    } catch (cause) {
      setError({ cause, action: 'delete' });
    } finally {
      setBusy(false);
    }
  }

  const page = result?.pagination.page ?? filters.page;
  const totalPages = result?.pagination.total_pages ?? 0;
  const totalItems = result?.pagination.total_items ?? 0;
  // Use the currency of the loaded data, so figures and symbols never mismatch.
  const shownCurrency = result?.display_currency ?? 'USD';
  const unconverted = result?.unconverted_count ?? 0;
  const convertedItems = totalItems - unconverted;
  const filtered = Boolean(filters.q || filters.category || filters.from || filters.to);
  const range = `${totalItems === 0 ? 0 : (page - 1) * filters.per_page + 1}–${Math.min(page * filters.per_page, totalItems)}`;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a aria-label={t('app.homeLink')} className="brand" href="/">
          <span className="brand-mark">f.</span>
          <span className="brand-name">fin<span>well</span></span>
        </a>
        <div className="workspace-label">{t('nav.workspace')}</div>
        <nav aria-label={t('nav.main')} className="side-nav">
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">◫</span>{t('nav.overview')}</span>
          <a aria-current="page" className="nav-item nav-item-active" href="#income"><span className="nav-icon">↗</span>{t('nav.income')}</a>
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">↘</span>{t('nav.expenses')}</span>
          <span aria-disabled="true" className="nav-item nav-item-muted"><span className="nav-icon">▤</span>{t('nav.reports')}</span>
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-tip">
            <span className="tip-spark">✳</span>
            <strong>{t('sidebar.tipTitle')}</strong>
            <span>{t('sidebar.tipText')}</span>
          </div>
          <div className="profile">
            <span className="avatar">Y</span>
            <span><strong>{t('sidebar.workspaceName')}</strong><small>{t('sidebar.accountType')}</small></span>
            <span className="profile-menu">···</span>
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">{t('breadcrumb.workspace')} <span>/</span> <strong>{t('nav.income')}</strong></div>
          <div className="topbar-right">
            <LanguageSwitcher />
            <select
              aria-label={t('currency.display')}
              className="language-switcher"
              onChange={(event) => changeDisplayCurrency(event.target.value as CurrencyCode)}
              value={filters.display_currency}
            >
              {CURRENCIES.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
            <span aria-label={t('sidebar.profile')} className="avatar avatar-small">Y</span>
          </div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow">{t('header.eyebrow')}</p>
              <h1>{t('header.title')} <span className="title-dot">.</span></h1>
              <p className="page-subtitle">{t('header.subtitle')}</p>
            </div>
            <button className="button button-primary add-button" onClick={() => setAdding(true)} type="button">
              <span className="plus">+</span> {t('header.addIncome')}
            </button>
          </section>

          <section aria-label={t('summary.label')} className="summary-grid">
            <article className="summary-card summary-main">
              <div className="summary-label">{t('summary.total')} <span className="summary-icon">↗</span></div>
              <div className="summary-value">{loading && !result ? '—' : formatMoney(result?.total_amount_cents ?? 0, language, shownCurrency)}</div>
              <div className="summary-foot"><span className="summary-accent">↗</span> {result?.rates_as_of ? t('summary.ratesAsOf', { date: formatDate(result.rates_as_of, language) }) : t('summary.totalFoot')}</div>
              <div aria-hidden="true" className="summary-decoration"><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /></div>
            </article>
            <article className="summary-card">
              <div className="summary-label">{t('summary.found')} <span className="summary-icon summary-icon-soft">▦</span></div>
              <div className="summary-value summary-value-dark">{loading && !result ? '—' : totalItems}</div>
              <div className="summary-foot">{t('summary.foundFoot')}</div>
            </article>
            <article className="summary-card">
              <div className="summary-label">{t('summary.average')} <span className="summary-icon summary-icon-soft">◷</span></div>
              <div className="summary-value summary-value-dark">{loading && !result ? '—' : formatMoney(convertedItems > 0 ? Math.round((result?.total_amount_cents ?? 0) / convertedItems) : 0, language, shownCurrency)}</div>
              <div className="summary-foot">{t('summary.averageFoot')}</div>
            </article>
          </section>

          {result?.incomplete && (
            <p className="conversion-warning" role="status">⚠ {t('summary.incomplete', { count: unconverted })}</p>
          )}

          <section aria-label={t('list.label')} className="transactions-panel" id="income">
            <div className="panel-heading">
              <div>
                <h2>{t('list.title')}</h2>
                <p>{t('list.subtitle')}</p>
              </div>
              <span className="record-count">{t('list.count', { count: totalItems })}</span>
            </div>

            <div className="toolbar">
              <label className="search-box">
                <span aria-hidden="true" className="search-icon">⌕</span>
                <input
                  aria-label={t('filters.searchLabel')}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder={t('filters.searchPlaceholder')}
                  value={searchText}
                />
              </label>
              <label className="filter-control">
                <span className="filter-label">{t('filters.category')}</span>
                <select aria-label={t('filters.categoryLabel')} onChange={(event) => changeFilter('category', event.target.value)} value={filters.category}>
                  <option value="">{t('filters.allCategories')}</option>
                  {INCOME_CATEGORIES.map((category) => <option key={category} value={category}>{t(`category.${category}`)}</option>)}
                </select>
              </label>
              <label className="filter-control date-filter">
                <span className="filter-label">{t('filters.from')}</span>
                <input aria-label={t('filters.fromLabel')} onChange={(event) => changeFilter('from', event.target.value)} type="date" value={filters.from} />
              </label>
              <label className="filter-control date-filter">
                <span className="filter-label">{t('filters.to')}</span>
                <input aria-label={t('filters.toLabel')} onChange={(event) => changeFilter('to', event.target.value)} type="date" value={filters.to} />
              </label>
              <button
                aria-label={t('filters.sortLabel')}
                className="sort-toggle"
                onClick={() => changeFilter('sort_order', filters.sort_order === 'desc' ? 'asc' : 'desc')}
                type="button"
              >
                {filters.sort_order === 'desc' ? '↓' : '↑'} {t('filters.sort')}
              </button>
            </div>

            <div aria-live="polite" className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th><button onClick={() => changeSort('source')} type="button">{t('table.source')} <span>↕</span></button></th>
                    <th><button onClick={() => changeSort('category')} type="button">{t('table.category')} <span>↕</span></button></th>
                    <th><button onClick={() => changeSort('received_on')} type="button">{t('table.date')} <span>↕</span></button></th>
                    <th className="amount-heading"><button onClick={() => changeSort('amount')} type="button">{t('table.amount')} <span>↕</span></button></th>
                    <th><span className="sr-only">{t('table.actions')}</span></th>
                  </tr>
                </thead>
                <tbody>
                  {loading && !result && Array.from({ length: 4 }, (_, index) => (
                    <tr className="skeleton-row" key={`skeleton-${index}`}>
                      <td colSpan={5}><span /></td>
                    </tr>
                  ))}
                  {result?.data.map((income) => (
                    <tr key={income.id}>
                      <td>
                        <div className="source-cell">
                          <span className={`source-avatar source-${income.category.toLowerCase()}`}>{income.source.trim().charAt(0).toUpperCase()}</span>
                          <span><strong>{income.source}</strong><small>{income.description || t('table.received')}</small></span>
                        </div>
                      </td>
                      <td><span className={categoryClass(income.category)}><i />{t(`category.${income.category}`)}</span></td>
                      <td className="date-cell">{formatDate(income.received_on, language)}</td>
                      <td className="amount-cell">
                        +{formatMoney(income.amount_cents, language, income.currency)}
                        {income.currency !== shownCurrency && income.converted_amount_cents !== undefined && (
                          <small className="converted-amount">
                            {income.converted_amount_cents === null
                              ? t('currency.noRate')
                              : `≈ ${formatMoney(income.converted_amount_cents, language, shownCurrency)}`}
                          </small>
                        )}
                      </td>
                      <td>
                        <div className="row-actions">
                          <button aria-label={t('table.editLabel', { name: income.source })} className="row-action" disabled={busy} onClick={() => setEditing(income)} type="button">{t('table.edit')}</button>
                          <button aria-label={t('table.deleteLabel', { name: income.source })} className="row-action row-action-delete" disabled={busy} onClick={() => void removeIncome(income)} type="button">{t('table.delete')}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {!loading && result?.data.length === 0 && (
                    <tr><td className="empty-cell" colSpan={5}>
                      <span className="empty-icon">↗</span>
                      <strong>{filtered ? t('empty.filteredTitle') : t('empty.title')}</strong>
                      <span>{filtered ? t('empty.filteredHint') : t('empty.hint')}</span>
                      {!filtered && (
                        <button className="button button-primary empty-add" onClick={() => setAdding(true)} type="button">{t('empty.addFirst')}</button>
                      )}
                    </td></tr>
                  )}
                  {error && (
                    <tr><td className="empty-cell error-cell" colSpan={5}>
                      <strong>{t('errors.loadTitle')}</strong><span>{errorMessage(error.cause, error.action)}</span>
                      <button className="button button-quiet" onClick={() => setRefresh((current) => current + 1)} type="button">{t('errors.retry')}</button>
                    </td></tr>
                  )}
                </tbody>
              </table>
            </div>
            <footer className="table-footer">
              <span>
                <Trans
                  components={{ strong: <strong /> }}
                  i18nKey="table.showing"
                  values={{ range, total: totalItems }}
                />
              </span>
              <div className="pagination">
                <button aria-label={t('table.previousPage')} disabled={page <= 1 || loading} onClick={() => changeFilter('page', page - 1)} type="button">←</button>
                <span>
                  <Trans
                    components={{ strong: <strong /> }}
                    i18nKey="table.page"
                    values={{ page, pages: Math.max(totalPages, 1) }}
                  />
                </span>
                <button aria-label={t('table.nextPage')} disabled={page >= totalPages || loading} onClick={() => changeFilter('page', page + 1)} type="button">→</button>
              </div>
            </footer>
          </section>
          <p className="page-footnote">{t('list.footnote', { currency: shownCurrency })}</p>
        </div>
      </main>

      {(adding || editing) && (
        <IncomeForm
          defaultCurrency={filters.display_currency}
          income={editing}
          onClose={() => {
            if (!busy) {
              setAdding(false);
              setEditing(null);
            }
          }}
          onSave={saveIncome}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<DashboardPage />} />
    </Routes>
  );
}
