import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import { BankImportPage } from './BankImportPage';
import type { ImportBatch, ImportPayload } from './bankImport/api';
import { DEPOSITS_1, MONTHLY, P2P_FAMILY, toLines, type StatementFile } from './bankImport/fixtures/statements';
import { PasswordRequiredError } from './bankImport/pdfLines';
import { readLines, type ReadOptions } from './bankImport/readStatement';
import type { StatementReader } from './bankImport/browserReader';

/** A tiny in-memory backend for the import endpoints. */
const fetchMock = vi.fn<typeof fetch>();
let history: ImportBatch[];
let context: { learned: Record<string, string>; deposit_ledger: Record<string, { amount_cents: number; opened_on: string | null; closed: boolean }> };
let matches: unknown[] | null;
let imports: ImportPayload[];
let importFailure: string | null;
let requests: { url: string; method: string; body: string | null }[];

function json(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}

function batch(overrides: Partial<ImportBatch> = {}): ImportBatch {
  return {
    id: 'b-1', file_name: 'old.pdf', imported_at: '2026-03-01T10:00:00Z', period_from: '2026-01-01', period_to: '2026-01-31',
    rows_read: 10, imported: 8, left_out: 1, already_present: 1, total_in_cents: 100, total_out_cents: 200, days_checked: 5,
    days_mismatched: 0, category_totals: {}, reverted_at: null, revert_deadline: '2026-03-31T10:00:00Z', can_revert: true,
    ...overrides,
  };
}

beforeEach(() => {
  history = [];
  context = { learned: {}, deposit_ledger: {} };
  matches = null;
  imports = [];
  importFailure = null;
  requests = [];
  fetchMock.mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : null;
    requests.push({ url, method, body });
    if (url === '/api/imports' && method === 'GET') return json(history);
    if (url === '/api/imports/context') return json(context);
    if (url === '/api/imports/duplicates') {
      const rows = JSON.parse(body!).rows as unknown[];
      return json({ matches: matches ?? rows.map(() => null) });
    }
    if (url === '/api/imports' && method === 'POST') {
      if (importFailure) return json({ error: importFailure }, 409);
      const payload = JSON.parse(body!) as ImportPayload;
      imports.push(payload);
      const created = batch({ id: `b-${imports.length + 1}`, file_name: payload.file_name, imported: payload.rows.length });
      history = [created, ...history];
      return json(created, 201);
    }
    const revert = url.match(/^\/api\/imports\/(.+)\/revert$/);
    if (revert) {
      history = history.map((b) => (b.id === revert[1] ? { ...b, reverted_at: '2026-03-02T10:00:00Z', can_revert: false } : b));
      return json(history.find((b) => b.id === revert[1]));
    }
    const remove = url.match(/^\/api\/imports\/([^/]+)$/);
    if (remove && method === 'DELETE') {
      history = history.filter((b) => b.id !== remove[1]);
      return { ok: true, status: 204, json: async () => null } as Response;
    }
    return json({ error: `unexpected ${method} ${url}` }, 500);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** A reader that turns the chosen "PDF" into one of the made-up statements. */
function readerFor(file: StatementFile): StatementReader & { calls: ReadOptions[] } {
  const calls: ReadOptions[] = [];
  const reader = (async (_data: Uint8Array, options: ReadOptions) => {
    calls.push(options);
    return readLines(toLines(file), options);
  }) as StatementReader & { calls: ReadOptions[] };
  reader.calls = calls;
  return reader;
}

function renderPage(reader: StatementReader) {
  return render(<MemoryRouter><BankImportPage reader={reader} /></MemoryRouter>);
}

async function choose(name = 'statement.pdf', type = 'application/pdf') {
  const file = new File(['%PDF-1.7 made up'], name, { type });
  // jsdom's File has no arrayBuffer(); browsers do.
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode('%PDF-1.7 made up').buffer });
  fireEvent.change(screen.getByLabelText('Statement PDF'), { target: { files: [file] } });
}

const rowsTable = () => screen.getByRole('table', { name: 'Statement rows' });

describe('reading and reviewing a statement', () => {
  it('shows the self-check, the summary and every row', async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    expect(await screen.findByText("✓ All 6 days match the bank's daily totals and running balance. Nothing was missed.")).toBeInTheDocument();
    const summary = screen.getByLabelText('Import summary');
    expect(within(summary).getByText('ROWS TO IMPORT').nextSibling).toHaveTextContent('12');
    expect(within(summary).getByText('MONEY IN').nextSibling).toHaveTextContent('9,301.25 lei');
    expect(within(summary).getByText('MONEY OUT').nextSibling).toHaveTextContent('2,254.29 lei');
    expect(within(rowsTable()).getAllByRole('checkbox')).toHaveLength(12);
    expect(screen.getByText(/statement\.pdf/)).toBeInTheDocument();
    expect(screen.getByText(/01 Jan 2026 – 31 Mar 2026 · 12 transactions · POPESCU ION/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 12 rows' })).toBeEnabled();
  });

  it('passes remembered choices and the deposit ledger to the reader', async () => {
    context = { learned: { 'in=IONESCU DAN': 'gift' }, deposit_ledger: { DEPC0003: { amount_cents: 300000, opened_on: '2026-02-07', closed: false } } };
    const reader = readerFor(P2P_FAMILY);
    renderPage(reader);
    await choose();
    await screen.findByRole('table', { name: 'Statement rows' });
    expect(reader.calls[0]).toMatchObject({ learned: { 'in=IONESCU DAN': 'gift' }, depositLedger: { DEPC0003: { amount: 3000, date: '2026-02-07' } } });
    expect(within(rowsTable()).getByLabelText('Category for Ionescu Dan on 2026-03-02')).toHaveValue('gift');
  });

  it('filters by needs-a-category, direction and not-imported', async () => {
    renderPage(readerFor(P2P_FAMILY));
    await choose();
    await screen.findByRole('table', { name: 'Statement rows' });
    fireEvent.click(screen.getByRole('button', { name: 'Needs a category (1)' }));
    expect(within(rowsTable()).getAllByRole('checkbox')).toHaveLength(1);
    expect(within(rowsTable()).getByText('Ionescu Dan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Not imported' }));
    expect(within(rowsTable()).getByText('Popescu Ion')).toBeInTheDocument();
    expect(within(rowsTable()).getAllByRole('checkbox')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Out' }));
    expect(within(rowsTable()).getByText('No rows here')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'In' }));
    expect(within(rowsTable()).getAllByRole('checkbox')).toHaveLength(5);
  });

  it('changing one category changes the rows with the same name and says how many', async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    const select = await screen.findByLabelText('Category for Example Employer on 2026-01-10');
    fireEvent.change(select, { target: { value: 'freelance' } });
    expect(screen.getByText('Also changed 1 other row named “Example Employer”.')).toBeInTheDocument();
    expect(screen.getByLabelText('Category for Example Employer on 2026-03-10')).toHaveValue('freelance');
  });

  it("Don't import unticks the row and lowers the count", async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    fireEvent.change(await screen.findByLabelText('Category for Pachet IZI on 2026-01-15'), { target: { value: '__skip' } });
    expect(screen.getByLabelText('Import Pachet IZI on 2026-01-15')).not.toBeChecked();
    expect(screen.getByLabelText('Import Pachet IZI on 2026-01-15')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Import 11 rows' })).toBeInTheDocument();
  });

  it('unticking a row leaves it out', async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    fireEvent.click(await screen.findByLabelText('Import Comision plata OP on 2026-03-10'));
    expect(screen.getByRole('button', { name: 'Import 11 rows' })).toBeInTheDocument();
  });

  it('marks rows already in the app and possible hand-typed duplicates', async () => {
    matches = [{ kind: 'ref', record_id: 'r1' }, { kind: 'manual', record_id: 'r2' }, ...Array(10).fill(null)];
    renderPage(readerFor(MONTHLY));
    await choose();
    expect(await screen.findByText('Already imported')).toBeInTheDocument();
    expect(screen.getByText('You may have added this by hand')).toBeInTheDocument();
    expect(screen.getByLabelText('Import Example Market One Some City on 2026-01-05')).toBeDisabled();
    const manual = screen.getByLabelText('Import Example Pizza Place Some City on 2026-01-05');
    expect(manual).not.toBeChecked();
    expect(manual).toBeEnabled();
    const summary = screen.getByLabelText('Import summary');
    expect(within(summary).getByText('ALREADY IN THE APP').nextSibling).toHaveTextContent('1');
    expect(screen.getByRole('button', { name: 'Import 10 rows' })).toBeInTheDocument();
  });

  it('sends only name, date, amount, direction and reference to the duplicate check', async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    await screen.findByRole('table', { name: 'Statement rows' });
    const sent = JSON.parse(requests.find((r) => r.url === '/api/imports/duplicates')!.body!);
    expect(Object.keys(sent.rows[0]).sort()).toEqual(['amount_cents', 'bank_ref', 'direction', 'name', 'received_on']);
  });

  it('asks for the principal of a deposit opened before the statement', async () => {
    renderPage(readerFor(DEPOSITS_1));
    await choose();
    expect(await screen.findByText('Deposit returned · DEPB0002. How much did you put in? Only the interest counts.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Needs a category (1)' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 1 row' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Principal for DEPB0002'), { target: { value: '2000' } });
    expect(screen.getByText('Got back 2050.00 lei, put in 2000.00 lei · DEPB0002')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Import 2 rows' })).toBeInTheDocument();
    expect(screen.getByText('Money moved into a deposit · DEPA0001 (not spending)')).toBeInTheDocument();
    expect(screen.getByText('Deposit cancelled, your money came back · DEPD0004 (not income)')).toBeInTheDocument();
  });

  it('warns and marks the days that do not add up', async () => {
    const bad: StatementFile = { ...MONTHLY, statements: [{ ...MONTHLY.statements[0], days: [{ ...MONTHLY.statements[0].days[0], printedTotals: { d: 99, c: 0 } }, ...MONTHLY.statements[0].days.slice(1)] }, ...MONTHLY.statements.slice(1)] };
    renderPage(readerFor(bad));
    await choose();
    expect(await screen.findByText("⚠ 1 of 6 days don't add up to the bank's daily totals. Those days are marked; check them before importing.")).toBeInTheDocument();
    expect(screen.getAllByText("This day doesn't add up to the bank's totals.")).toHaveLength(2);
    expect(screen.getByTestId('row-0')).toHaveClass('row-amber');
  });

  it('warns when the columns were not found', async () => {
    renderPage(readerFor({ ...MONTHLY, noHeader: true }));
    await choose();
    expect(await screen.findByText("⚠ Couldn't find the Debit/Credit columns, so money in/out was guessed from the wording. Please check.")).toBeInTheDocument();
  });

  it('refuses a file that is not a PDF and never reads it', async () => {
    const reader = readerFor(MONTHLY);
    renderPage(reader);
    await choose('notes.txt', 'text/plain');
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose the PDF statement exported from BT Pay.');
    expect(reader.calls).toHaveLength(0);
  });

  it('shows a reading error and stays ready for another file', async () => {
    renderPage(async () => { throw new Error('Invalid PDF structure.'); });
    await choose();
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid PDF structure.');
    expect(screen.getByLabelText('Statement PDF')).toBeEnabled();
  });

  it('cancel drops the review without saving anything', async () => {
    renderPage(readerFor(MONTHLY));
    await choose();
    await screen.findByRole('table', { name: 'Statement rows' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('table', { name: 'Statement rows' })).not.toBeInTheDocument();
    expect(imports).toHaveLength(0);
  });
});

describe('password-protected statements', () => {
  it('asks for the password, says when it is wrong, then opens the statement', async () => {
    const calls: (string | undefined)[] = [];
    const reader: StatementReader = async (_data, options) => {
      calls.push(options.password);
      if (options.password !== 'right') throw new PasswordRequiredError(options.password !== undefined);
      return readLines(toLines(MONTHLY), options);
    };
    renderPage(reader);
    await choose();
    expect(await screen.findByText('This statement is password protected')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open statement' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Statement password', { selector: 'input' }), { target: { value: 'wrong' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open statement' }));
    expect(await screen.findByText('That password is not correct. Try again.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Statement password', { selector: 'input' }), { target: { value: 'right' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open statement' }));
    expect(await screen.findByRole('table', { name: 'Statement rows' })).toBeInTheDocument();
    expect(calls).toEqual([undefined, 'wrong', 'right']);
    // the password is never sent to the backend
    expect(requests.some((r) => (r.body ?? '').includes('right'))).toBe(false);
  });
});

describe('importing', () => {
  it('sends the reviewed rows only, then shows the new import in the history', async () => {
    renderPage(readerFor(MONTHLY));
    await choose('my-statement.pdf');
    fireEvent.change(await screen.findByLabelText('Category for Example Employer on 2026-01-10'), { target: { value: 'freelance' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import 12 rows' }));
    expect(await screen.findByText('Imported 12 rows from my-statement.pdf.')).toBeInTheDocument();
    expect(imports).toHaveLength(1);
    const payload = imports[0];
    expect(payload.rows).toHaveLength(12);
    expect(payload.learned).toEqual([{ key: 'in=EXAMPLE EMPLOYER', direction: 'in', bank_category: 'freelance' }]);
    const body = requests.find((r) => r.url === '/api/imports' && r.method === 'POST')!.body!;
    for (const secret of ['%PDF', 'POPESCU ION', 'valoare tranzactie', 'TID:']) expect(body).not.toContain(secret);
    expect(screen.queryByRole('table', { name: 'Statement rows' })).not.toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'Imports' })).getByText('my-statement.pdf')).toBeInTheDocument();
  });

  it('keeps the review open when the import is refused', async () => {
    importFailure = 'A transaction of this statement is already in the app';
    renderPage(readerFor(MONTHLY));
    await choose();
    fireEvent.click(await screen.findByRole('button', { name: 'Import 12 rows' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('A transaction of this statement is already in the app');
    expect(screen.getByRole('table', { name: 'Statement rows' })).toBeInTheDocument();
  });

  it('cannot import when nothing is ticked', async () => {
    matches = Array(12).fill({ kind: 'ref', record_id: 'x' });
    renderPage(readerFor(MONTHLY));
    await choose();
    expect(await screen.findByRole('button', { name: 'Import 0 rows' })).toBeDisabled();
  });
});

describe('history and revert', () => {
  it('shows an empty history', async () => {
    renderPage(readerFor(MONTHLY));
    expect(await screen.findByText('No imports yet')).toBeInTheDocument();
  });

  it('reverts only after a confirmation and the typed word REVERT', async () => {
    history = [batch()];
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage(readerFor(MONTHLY));
    fireEvent.click(await screen.findByRole('button', { name: 'Revert old.pdf' }));
    expect(confirm).toHaveBeenCalledWith('Revert the import of old.pdf? This removes its 8 imported entries.');
    const dialog = screen.getByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'Revert import' });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Type REVERT'), { target: { value: 'revert' } });
    expect(submit).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText('Type REVERT'), { target: { value: 'REVERT' } });
    fireEvent.click(submit);
    expect(await screen.findByText('Reverted the import of old.pdf.')).toBeInTheDocument();
    expect(requests.find((r) => r.url === '/api/imports/b-1/revert')!.body).toBe('{"confirm":"REVERT"}');
    expect(await screen.findByText('Reverted')).toBeInTheDocument();
  });

  it('does nothing when the confirmation is declined', async () => {
    history = [batch()];
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage(readerFor(MONTHLY));
    fireEvent.click(await screen.findByRole('button', { name: 'Revert old.pdf' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows Locked after 30 days and lets a reverted import be removed', async () => {
    history = [batch({ id: 'old', file_name: 'locked.pdf', can_revert: false }), batch({ id: 'gone', file_name: 'reverted.pdf', reverted_at: '2026-03-02T10:00:00Z', can_revert: false })];
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage(readerFor(MONTHLY));
    expect(await screen.findByText('Locked')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revert locked.pdf' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove from history' }));
    await waitFor(() => expect(screen.queryByText('reverted.pdf')).not.toBeInTheDocument());
    expect(requests.some((r) => r.url === '/api/imports/gone' && r.method === 'DELETE')).toBe(true);
  });

  it('shows a history loading error', async () => {
    fetchMock.mockImplementationOnce(async () => json({ error: 'Database unavailable' }, 500));
    renderPage(readerFor(MONTHLY));
    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable');
  });
});

describe('navigation', () => {
  it('the sidebar links to the bank import page', async () => {
    render(<MemoryRouter initialEntries={['/import']}><App /></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: /Bank import/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bank import/ })).toHaveAttribute('aria-current', 'page');
  });
});
