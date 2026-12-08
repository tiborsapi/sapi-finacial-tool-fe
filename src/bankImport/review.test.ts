import { describe, expect, it } from 'vitest';
import { SKIP } from './categorize';
import { DEPOSITS_1, MONTHLY, P2P_FAMILY, toLines } from './fixtures/statements';
import { readLines } from './readStatement';
import {
  applyDuplicates,
  buildPayload,
  checkMessage,
  badDays,
  checkResult,
  isImportable,
  needsCategory,
  setCategory,
  setPrincipal,
  toggleRow,
  totals,
} from './review';

const monthly = () => readLines(toLines(MONTHLY));

describe('duplicates on the review screen', () => {
  it('unticks rows already in the app and keeps the matched record id', () => {
    const st = monthly();
    const rows = applyDuplicates(st.rows, [{ kind: 'ref', record_id: 'a' }, { kind: 'manual', record_id: 'b' }, ...st.rows.slice(2).map(() => null)]);
    expect(rows[0]).toMatchObject({ dup: 'ref', dupId: 'a', on: false });
    expect(isImportable(rows[0])).toBe(false);
    // a hand-typed match is unticked but the user may tick it again
    expect(rows[1]).toMatchObject({ dup: 'manual', on: false });
    expect(isImportable(toggleRow(rows, 1)[1])).toBe(true);
    // the original rows are not changed
    expect(st.rows[0].dup).toBeUndefined();
  });

  it('a duplicate deposit interest stays unticked', () => {
    const st = readLines(toLines(DEPOSITS_1));
    const rows = applyDuplicates(st.rows, st.rows.map((_, i) => (i === 1 ? { kind: 'same' as const, record_id: 'x' } : null)));
    expect(rows[1]).toMatchObject({ amt: 40, on: false });
  });
});

describe('changing a category', () => {
  it('changes every row with the same name and direction, and counts the others', () => {
    const { rows, others } = setCategory(monthly().rows, 2, 'freelance');
    expect(others).toBe(1);
    expect(rows.filter((r) => r.who === 'Example Employer').map((r) => r.cat)).toEqual(['freelance', 'freelance']);
    expect(rows.find((r) => r.who === 'Example Client')?.cat).toBe('freelance'); // already freelance by rule
  });

  it('does not touch rows already in the app', () => {
    const st = monthly();
    const marked = applyDuplicates(st.rows, st.rows.map((r) => (r.i === 9 ? { kind: 'ref' as const, record_id: 'x' } : null)));
    const { rows, others } = setCategory(marked, 2, 'freelance');
    expect(others).toBe(0);
    expect(rows[9].cat).toBe('salary');
  });

  it("Don't import unticks; choosing a category again ticks", () => {
    const skipped = setCategory(monthly().rows, 0, SKIP).rows;
    expect(skipped[0]).toMatchObject({ cat: SKIP, on: false });
    expect(isImportable(skipped[0])).toBe(false);
    expect(setCategory(skipped, 0, 'groceries').rows[0]).toMatchObject({ cat: 'groceries', on: true });
  });

  it('an unknown row index changes nothing', () => {
    const rows = monthly().rows;
    expect(setCategory(rows, 999, 'fun')).toEqual({ rows, others: 0 });
  });
});

describe('deposits on the review screen', () => {
  it('a typed principal makes the interest importable; clearing it blocks it again', () => {
    const rows = readLines(toLines(DEPOSITS_1)).rows;
    expect(needsCategory(rows[2])).toBe(true);
    const typed = setPrincipal(rows, 2, 2000);
    expect(typed[2]).toMatchObject({ amt: 50, on: true, typedPrincipal: true });
    expect(isImportable(typed[2])).toBe(true);
    expect(needsCategory(typed[2])).toBe(false);
    const cleared = setPrincipal(typed, 2, null);
    expect(isImportable(cleared[2])).toBe(false);
    expect(setPrincipal(typed, 2, -5)[2].dep?.prin).toBeNull();
  });

  it('openings and cancellations never import, even when ticked', () => {
    const rows = readLines(toLines(DEPOSITS_1)).rows;
    expect(isImportable({ ...rows[0], on: true })).toBe(false);
    expect(isImportable({ ...rows[4], on: true })).toBe(false);
  });
});

describe('totals and the self-check banner', () => {
  it('sums only importable rows, in cents', () => {
    expect(totals(monthly().rows)).toEqual({ toImport: 12, inCents: 930125, outCents: 225429, already: 0, needs: 0 });
  });

  it('counts rows needing a category', () => {
    expect(totals(readLines(toLines(P2P_FAMILY)).rows).needs).toBe(1);
  });

  it('shows the three messages from the guide', () => {
    expect(checkMessage(checkResult(monthly().check))).toBe("✓ All 6 days match the bank's daily totals and running balance. Nothing was missed.");
    const bad = checkResult({ days: 6, bad: [{ date: '2026-01-05', want: [1, 0], got: [2, 0] }], bal: 6, balBad: 0, period: [], cols: true });
    expect(checkMessage(bad)).toBe("⚠ 1 of 6 days don't add up to the bank's daily totals. Those days are marked; check them before importing.");
    expect(bad.kind === 'mismatch' && [...bad.dates]).toEqual(['2026-01-05']);
    expect(checkMessage(checkResult({ days: 0, bad: [], bal: 0, balBad: 0, period: [], cols: false }))).toBe(
      "⚠ Couldn't find the Debit/Credit columns, so money in/out was guessed from the wording. Please check.",
    );
    expect(checkResult({ days: 2, bad: [], bal: 2, balBad: 1, period: [], cols: true }).kind).toBe('mismatch');
  });

  it('counts a day once when both its totals and its balance are off', () => {
    const both = { days: 6, bad: [{ date: '2026-01-05', want: [99, 0] as [number, number], got: [52.5, 0] as [number, number] }], bal: 6, balBad: 1, period: [], cols: true };
    expect(badDays(both)).toBe(1);
    expect(checkMessage(checkResult(both))).toContain('⚠ 1 of 6 days');
    expect(badDays({ ...both, bad: [], balBad: 2 })).toBe(2);
  });
});

describe('the import payload', () => {
  it('holds only the saved fields: no detail text, holder, operation names or PDF', () => {
    const st = monthly();
    const payload = buildPayload('statement.pdf', st, st.rows, new Set());
    const text = JSON.stringify(payload);
    for (const secret of ['POPESCU ION', 'RRN', 'TID:', 'valoare tranzactie', 'RO00BANK', 'Plata la POS', '%PDF']) {
      expect(text).not.toContain(secret);
    }
    expect(payload).toMatchObject({
      file_name: 'statement.pdf',
      period_from: '2026-01-01',
      period_to: '2026-03-31',
      rows_read: 12,
      left_out: 0,
      already_present: 0,
      days_checked: 6,
      days_mismatched: 0,
      learned: [],
      deposits: [],
      renames: [],
    });
    expect(payload.rows[2]).toEqual({
      direction: 'in', received_on: '2026-01-10', amount_cents: 420050, name: 'Example Employer',
      note: 'salariu ianuarie', bank_category: 'salary', bank_ref: payload.rows[2].bank_ref,
    });
    expect(Object.keys(payload.rows[0]).sort()).toEqual(['amount_cents', 'bank_category', 'bank_ref', 'direction', 'name', 'note', 'received_on']);
  });

  it('remembers changed categories under the exact-name key', () => {
    const st = monthly();
    const { rows } = setCategory(st.rows, 0, 'fun');
    const payload = buildPayload('s.pdf', st, rows, new Set(['out=EXAMPLE MARKET ONE SOME CITY']));
    expect(payload.learned).toEqual([{ key: 'out=EXAMPLE MARKET ONE SOME CITY', direction: 'out', bank_category: 'fun' }]);
  });

  it('counts already-present and left-out rows and sends renames', () => {
    const st = monthly();
    let rows = applyDuplicates(st.rows, st.rows.map((r) => (r.i === 0 ? { kind: 'renamed' as const, record_id: 'rec-1' } : r.i === 1 ? { kind: 'manual' as const, record_id: 'rec-2' } : null)));
    rows = setCategory(rows, 5, SKIP).rows;
    const payload = buildPayload('s.pdf', st, rows, new Set());
    expect(payload).toMatchObject({ rows_read: 12, already_present: 1, left_out: 2 });
    expect(payload.rows).toHaveLength(9);
    expect(payload.renames).toEqual([{ record_id: 'rec-1', direction: 'out', name: 'Example Market One Some City' }]);
  });

  it('records deposit openings, closings, cancellations and typed principals', () => {
    const st = readLines(toLines(DEPOSITS_1));
    const rows = setPrincipal(st.rows, 2, 2000);
    const payload = buildPayload('d.pdf', st, rows, new Set());
    expect(payload.deposits).toEqual([
      { account: 'DEPA0001', kind: 'open', amount_cents: 100000, date: '2026-01-05' },
      { account: 'DEPA0001', kind: 'close', amount_cents: null, date: '2026-02-05' },
      { account: 'DEPB0002', kind: 'principal', amount_cents: 200000, date: null },
      { account: 'DEPC0003', kind: 'open', amount_cents: 300000, date: '2026-02-07' },
      { account: 'DEPD0004', kind: 'cancel', amount_cents: null, date: '2026-02-08' },
    ]);
    expect(payload.rows.map((r) => [r.name, r.amount_cents, r.bank_category])).toEqual([
      ['Deposit interest', 4000, 'invest'],
      ['Deposit interest', 5000, 'invest'],
    ]);
  });
});
