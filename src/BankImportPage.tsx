import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  createImport,
  deleteImport,
  findDuplicates,
  getContext,
  listImports,
  revertImport,
  type ImportBatch,
} from './bankImport/api';
import { readStatementInBrowser, type StatementReader } from './bankImport/browserReader';
import { categoriesFor, exKey, findCategory, SKIP } from './bankImport/categorize';
import { PasswordRequiredError } from './bankImport/pdfLines';
import type { Row, Statement } from './bankImport/readStatement';
import {
  applyDuplicates,
  buildPayload,
  checkMessage,
  checkResult,
  isAlreadyImported,
  isDepositBlocked,
  isImportable,
  needsCategory,
  setCategory,
  setPrincipal,
  toggleRow,
  totals,
} from './bankImport/review';
import { toCents } from './bankImport/text';
import { formatMoney } from './money';
import { Sidebar } from './Sidebar';

type Phase = 'idle' | 'reading' | 'password' | 'review' | 'importing';
type Filter = 'all' | 'needs' | 'in' | 'out' | 'off';

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'needs', label: 'Needs a category' },
  { id: 'in', label: 'In' },
  { id: 'out', label: 'Out' },
  { id: 'off', label: 'Not imported' },
];

const lei = (amount: number) => formatMoney(toCents(amount), 'RON');

function formatDay(date: string | null) {
  if (!date) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(`${date}T00:00:00`));
}

function rowStatus(r: Row): string | null {
  if (r.dup === 'ref' || r.dup === 'same') return 'Already imported';
  if (r.dup === 'renamed') return 'Already imported (the earlier entry takes this name)';
  if (r.dup === 'manual') return 'You may have added this by hand';
  return null;
}

/** Reads a Banca Transilvania statement on this device, lets the user review every row, then saves the chosen rows. */
export function BankImportPage({ reader = readStatementInBrowser }: { reader?: StatementReader }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [file, setFile] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [password, setPassword] = useState('');
  const [passwordWrong, setPasswordWrong] = useState(false);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [changedKeys, setChangedKeys] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<Filter>('all');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [history, setHistory] = useState<ImportBatch[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [reverting, setReverting] = useState<ImportBatch | null>(null);
  const [revertWord, setRevertWord] = useState('');
  const [revertError, setRevertError] = useState('');

  const loadHistory = useCallback(() => {
    listImports()
      .then((batches) => {
        setHistory(batches);
        setHistoryError('');
      })
      .catch((failure: unknown) => setHistoryError(failure instanceof Error ? failure.message : 'Could not load the import history.'));
  }, []);

  useEffect(loadHistory, [loadHistory]);

  async function read(bytes: Uint8Array, pass?: string) {
    setPhase('reading');
    setError('');
    setNotice('');
    try {
      const context = await getContext();
      const depositLedger = Object.fromEntries(
        Object.entries(context.deposit_ledger).map(([account, d]) => [account, { amount: d.amount_cents / 100, date: d.opened_on ?? '' }]),
      );
      // pdf.js takes ownership of the buffer it is given, so always pass a copy.
      const st = await reader(bytes.slice(), { password: pass, learned: context.learned, depositLedger });
      const { matches } = await findDuplicates(
        st.rows.map((r) => ({ direction: r.t.dir, received_on: r.t.date, amount_cents: toCents(r.amt), name: r.who.slice(0, 120), bank_ref: r.t.ref })),
      );
      setStatement(st);
      setRows(applyDuplicates(st.rows, matches));
      setChangedKeys(new Set());
      setFilter('all');
      setPassword('');
      setPasswordWrong(false);
      setPhase('review');
    } catch (failure) {
      if (failure instanceof PasswordRequiredError) {
        setPasswordWrong(failure.wrongPassword);
        setPhase('password');
        return;
      }
      setError(failure instanceof Error ? failure.message : 'Could not read this statement.');
      setPhase('idle');
    }
  }

  async function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    if (!chosen) return;
    if (!/\.pdf$/i.test(chosen.name) && chosen.type !== 'application/pdf') {
      setError('Choose the PDF statement exported from BT Pay.');
      return;
    }
    const bytes = new Uint8Array(await chosen.arrayBuffer());
    setFile({ name: chosen.name, bytes });
    await read(bytes);
  }

  function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (file) void read(file.bytes, password);
  }

  function cancelReview() {
    setPhase('idle');
    setStatement(null);
    setRows([]);
    setFile(null);
    setChangedKeys(new Set());
    setPassword('');
  }

  function changeCategory(row: Row, cat: string) {
    const result = setCategory(rows, row.i, cat);
    setRows(result.rows);
    setChangedKeys((current) => new Set(current).add(exKey(row.t.dir, row.who)));
    setNotice(result.others > 0 ? `Also changed ${result.others} other ${result.others === 1 ? 'row' : 'rows'} named “${row.who}”.` : '');
  }

  async function runImport() {
    if (!statement || !file) return;
    setPhase('importing');
    setError('');
    try {
      const batch = await createImport(buildPayload(file.name, statement, rows, changedKeys));
      setNotice(`Imported ${batch.imported} ${batch.imported === 1 ? 'row' : 'rows'} from ${batch.file_name}.`);
      setStatement(null);
      setRows([]);
      setFile(null);
      setPhase('idle');
      loadHistory();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not import this statement.');
      setPhase('review');
    }
  }

  function startRevert(batch: ImportBatch) {
    if (!window.confirm(`Revert the import of ${batch.file_name}? This removes its ${batch.imported} imported entries.`)) return;
    setReverting(batch);
    setRevertWord('');
    setRevertError('');
  }

  async function confirmRevert(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reverting || revertWord !== 'REVERT') return;
    try {
      await revertImport(reverting.id);
      setNotice(`Reverted the import of ${reverting.file_name}.`);
      setReverting(null);
      loadHistory();
    } catch (failure) {
      setRevertError(failure instanceof Error ? failure.message : 'Could not revert this import.');
    }
  }

  async function removeFromHistory(batch: ImportBatch) {
    if (!window.confirm(`Remove ${batch.file_name} from the history?`)) return;
    try {
      await deleteImport(batch.id);
      loadHistory();
    } catch (failure) {
      setHistoryError(failure instanceof Error ? failure.message : 'Could not remove this import.');
    }
  }

  const sums = useMemo(() => totals(rows), [rows]);
  const check = statement ? checkResult(statement.check) : null;
  const visible = rows.filter((r) => {
    if (filter === 'needs') return needsCategory(r);
    if (filter === 'in') return r.t.dir === 'in';
    if (filter === 'out') return r.t.dir === 'out';
    if (filter === 'off') return !isImportable(r);
    return true;
  });
  const period = statement?.check.period ?? [];
  const periodText = period.length
    ? `${formatDay(period.map((p) => p[0]).filter(Boolean).sort()[0] ?? null)} – ${formatDay(period.map((p) => p[1]).filter(Boolean).sort().pop() ?? null)}`
    : 'Unknown period';

  return (
    <div className="app-shell">
      <Sidebar active="import" />
      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">Workspace <span>/</span> <strong>Bank import</strong></div>
          <div className="topbar-right"><span aria-label="Profile" className="avatar avatar-small">Y</span></div>
        </header>

        <div className="page-content">
          <section className="welcome-row">
            <div>
              <p className="eyebrow">BANCA TRANSILVANIA STATEMENT</p>
              <h1>Bank import <span className="title-dot">.</span></h1>
              <p className="page-subtitle">
                Your statement is read on this device. The PDF never leaves your browser; only the rows you import are saved, in this app.
              </p>
            </div>
            <label className={`button button-primary add-button${phase === 'reading' || phase === 'importing' ? ' button-disabled' : ''}`}>
              <span className="plus">⇪</span> Choose statement PDF
              <input
                accept="application/pdf,.pdf"
                aria-label="Statement PDF"
                className="sr-only"
                disabled={phase === 'reading' || phase === 'importing'}
                onChange={(event) => void chooseFile(event)}
                type="file"
              />
            </label>
          </section>

          {notice && <p className="form-notice" role="status">{notice}</p>}
          {error && <p className="form-error" role="alert">{error}</p>}
          {phase === 'reading' && <p className="form-notice" role="status">Reading the statement on this device…</p>}

          {phase === 'password' && (
            <form aria-label="Statement password" className="transactions-panel import-password" onSubmit={submitPassword}>
              <h2>This statement is password protected</h2>
              <p>BT sends emailed statements with a password. It is used only to open the file here and is not saved.</p>
              <label>
                Statement password
                <input autoComplete="off" autoFocus onChange={(event) => setPassword(event.target.value)} type="password" value={password} />
              </label>
              {passwordWrong && <p className="form-error" role="alert">That password is not correct. Try again.</p>}
              <div className="modal-actions">
                <button className="button button-quiet" onClick={cancelReview} type="button">Cancel</button>
                <button className="button button-primary" disabled={!password} type="submit">Open statement</button>
              </div>
            </form>
          )}

          {(phase === 'review' || phase === 'importing') && statement && check && (
            <section aria-label="Review statement" className="transactions-panel">
              <div className="panel-heading">
                <div>
                  <h2>{file?.name}</h2>
                  <p>{periodText} · {rows.length} transactions{statement.holder ? ` · ${statement.holder}` : ''}</p>
                </div>
              </div>

              <p className={`check-banner check-${check.kind}`} role="status">{checkMessage(check)}</p>

              <div aria-label="Import summary" className="summary-grid import-summary">
                <article className="summary-card"><div className="summary-label">ROWS TO IMPORT</div><div className="summary-value summary-value-dark">{sums.toImport}</div></article>
                <article className="summary-card"><div className="summary-label">MONEY IN</div><div className="summary-value summary-value-dark">{formatMoney(sums.inCents, 'RON')}</div></article>
                <article className="summary-card"><div className="summary-label">MONEY OUT</div><div className="summary-value summary-value-dark">{formatMoney(sums.outCents, 'RON')}</div></article>
                <article className="summary-card"><div className="summary-label">ALREADY IN THE APP</div><div className="summary-value summary-value-dark">{sums.already}</div></article>
              </div>

              <div aria-label="Filter rows" className="filter-tabs" role="group">
                {FILTERS.map((f) => (
                  <button aria-pressed={filter === f.id} className={`filter-tab${filter === f.id ? ' filter-tab-active' : ''}`} key={f.id} onClick={() => setFilter(f.id)} type="button">
                    {f.label}{f.id === 'needs' ? ` (${sums.needs})` : ''}
                  </button>
                ))}
              </div>

              <div className="table-wrap">
                <table aria-label="Statement rows">
                  <thead>
                    <tr><th><span className="sr-only">Import</span></th><th>DATE</th><th>NAME</th><th>CATEGORY</th><th className="amount-heading">AMOUNT</th></tr>
                  </thead>
                  <tbody>
                    {visible.map((r) => {
                      const status = rowStatus(r);
                      const locked = isAlreadyImported(r) || (!!r.dep && r.dep.kind !== 'close');
                      const mismatch = check.kind === 'mismatch' && check.dates.has(r.t.date);
                      const amber = needsCategory(r) || mismatch;
                      const cat = findCategory(r.t.dir, r.cat);
                      return (
                        <tr className={`review-row${amber ? ' row-amber' : ''}`} data-testid={`row-${r.i}`} key={r.i}>
                          <td>
                            <input
                              aria-label={`Import ${r.who} on ${r.t.date}`}
                              checked={isImportable(r)}
                              disabled={locked || r.cat === SKIP || isDepositBlocked(r) || r.amt <= 0}
                              onChange={() => setRows(toggleRow(rows, r.i))}
                              type="checkbox"
                            />
                          </td>
                          <td className="date-cell">{formatDay(r.t.date)}</td>
                          <td>
                            <strong>{r.who}</strong>
                            <small className="review-sub">{[r.note, r.t.type].filter(Boolean).join(' · ')}</small>
                            {r.dep && <small className="review-sub review-dep">{r.dep.text}</small>}
                            {r.dep?.kind === 'close' && (r.dep.prin == null || r.typedPrincipal) && !isAlreadyImported(r) && (
                              <label className="principal-field">
                                You put in
                                <input
                                  aria-label={`Principal for ${r.dep.acct ?? 'deposit'}`}
                                  inputMode="decimal"
                                  min="0"
                                  onChange={(event) => setRows(setPrincipal(rows, r.i, event.target.value ? Number(event.target.value) : null))}
                                  step="0.01"
                                  type="number"
                                />
                                lei
                              </label>
                            )}
                            {status && <small className={`review-sub review-dup review-dup-${r.dup}`}>{status}</small>}
                            {mismatch && <small className="review-sub review-mismatch">This day doesn't add up to the bank's totals.</small>}
                          </td>
                          <td>
                            {locked || r.dep ? (
                              <span className="category">{r.cat === SKIP ? "Don't import" : `${cat?.icon ?? ''} ${cat?.label ?? r.cat}`}</span>
                            ) : (
                              <select aria-label={`Category for ${r.who} on ${r.t.date}`} onChange={(event) => changeCategory(r, event.target.value)} value={r.cat}>
                                {categoriesFor(r.t.dir).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.label}</option>)}
                                <option value={SKIP}>✕ Don't import</option>
                              </select>
                            )}
                          </td>
                          <td className={`amount-cell amount-${r.t.dir === 'in' ? 'income' : 'expense'}`}>
                            {r.t.dir === 'in' ? '+' : '−'}{lei(r.amt)}
                          </td>
                        </tr>
                      );
                    })}
                    {visible.length === 0 && (
                      <tr><td className="empty-cell" colSpan={5}><strong>No rows here</strong><span>Try another filter.</span></td></tr>
                    )}
                  </tbody>
                </table>
              </div>
              <footer className="table-footer">
                <span>{sums.toImport} of {rows.length} rows will be imported.</span>
                <div className="modal-actions">
                  <button className="button button-quiet" disabled={phase === 'importing'} onClick={cancelReview} type="button">Cancel</button>
                  <button className="button button-primary" disabled={phase === 'importing' || sums.toImport === 0} onClick={() => void runImport()} type="button">
                    {phase === 'importing' ? 'Importing…' : `Import ${sums.toImport} ${sums.toImport === 1 ? 'row' : 'rows'}`}
                  </button>
                </div>
              </footer>
            </section>
          )}

          <section aria-label="Import history" className="transactions-panel">
            <div className="panel-heading">
              <div>
                <h2>Import history</h2>
                <p>An import can be reverted for 30 days. Entries you typed by hand are never touched.</p>
              </div>
            </div>
            {historyError && <p className="form-error" role="alert">{historyError}</p>}
            <div className="table-wrap">
              <table aria-label="Imports">
                <thead>
                  <tr><th>FILE</th><th>IMPORTED</th><th>PERIOD</th><th>ROWS</th><th>IN / OUT</th><th>DAYS CHECKED</th><th><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {history?.map((batch) => (
                    <tr key={batch.id}>
                      <td><strong>{batch.file_name}</strong></td>
                      <td>{new Date(batch.imported_at).toLocaleString('en-GB')}</td>
                      <td>{formatDay(batch.period_from)} – {formatDay(batch.period_to)}</td>
                      <td>{batch.imported} imported · {batch.left_out} left out · {batch.already_present} already there <small className="review-sub">of {batch.rows_read} read</small></td>
                      <td>+{formatMoney(batch.total_in_cents, 'RON')} / −{formatMoney(batch.total_out_cents, 'RON')}</td>
                      <td>{batch.days_checked - batch.days_mismatched} of {batch.days_checked} match</td>
                      <td>
                        {batch.reverted_at ? (
                          <>
                            <span className="badge badge-muted">Reverted</span>{' '}
                            <button className="row-action" onClick={() => void removeFromHistory(batch)} type="button">Remove from history</button>
                          </>
                        ) : batch.can_revert ? (
                          <button aria-label={`Revert ${batch.file_name}`} className="row-action row-action-delete" onClick={() => startRevert(batch)} type="button">Revert</button>
                        ) : (
                          <span className="badge badge-muted" title="Imports can be reverted for 30 days">Locked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {history?.length === 0 && (
                    <tr><td className="empty-cell" colSpan={7}><strong>No imports yet</strong><span>Choose a statement PDF to start.</span></td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      {reverting && (
        <div className="modal-backdrop">
          <section aria-labelledby="revert-title" aria-modal="true" className="modal" role="dialog">
            <div className="modal-heading">
              <div>
                <p className="eyebrow">REVERT IMPORT</p>
                <h2 id="revert-title">Remove {reverting.imported} imported entries?</h2>
              </div>
              <button aria-label="Close dialog" className="icon-button" onClick={() => setReverting(null)} type="button">×</button>
            </div>
            <form className="income-form" onSubmit={(event) => void confirmRevert(event)}>
              <p className="field-help">This removes every entry of {reverting.file_name}, including ones you recategorized. Type REVERT in capitals to confirm.</p>
              <label>
                Type REVERT
                <input autoComplete="off" autoFocus onChange={(event) => setRevertWord(event.target.value)} value={revertWord} />
              </label>
              {revertError && <p className="form-error" role="alert">{revertError}</p>}
              <div className="modal-actions">
                <button className="button button-quiet" onClick={() => setReverting(null)} type="button">Cancel</button>
                <button className="button button-primary row-action-delete" disabled={revertWord !== 'REVERT'} type="submit">Revert import</button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
