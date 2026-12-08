/** The doc's test files, read from positioned lines (the PDF versions are in pdf.test.ts). */
import { describe, expect, it } from 'vitest';
import { SKIP } from './categorize';
import { AMOUNT_FIRST, DAILY, DEPOSITS_1, DEPOSITS_2, MONTHLY, P2P_FAMILY, toLines } from './fixtures/statements';
import { EXPECTED, summary } from './fixtures/expected';
import { readLines } from './readStatement';

describe('doc test files (from lines)', () => {
  it('1. monthly, three months: every day matches and every row has a name', () => {
    const st = readLines(toLines(MONTHLY));
    expect(st.check).toMatchObject({ days: 6, bad: [], balBad: 0, cols: true });
    expect(st.holder).toBe('POPESCU ION');
    expect(summary(st)).toEqual(EXPECTED.monthly);
    expect(st.rows.every((r) => r.who && r.t.ref)).toBe(true);
  });

  it('2. daily statements: only the real transactions, no balance rows', () => {
    const st = readLines(toLines(DAILY));
    expect(st.rows.map((r) => r.amt)).toEqual([12.4, 50, 7.6]);
    expect(st.check.bad).toEqual([]);
  });

  it('3. amount before description: one transaction, named correctly', () => {
    const st = readLines(toLines(AMOUNT_FIRST));
    expect(summary(st)).toEqual([{ date: '2026-02-03', dir: 'out', amt: 33.33, who: 'Example Bookshop Some City', cat: 'shopping', on: true }]);
  });

  it('4. deposits: interest only, unknown principal asks, cancel never imported; file 2 uses the ledger', () => {
    const st = readLines(toLines(DEPOSITS_1));
    expect(st.rows.map((r) => [r.dep?.kind, r.dep?.acct, r.amt, r.on, r.cat])).toEqual([
      ['open', 'DEPA0001', 1000, false, SKIP],
      ['close', 'DEPA0001', 40, true, 'invest'],
      ['close', 'DEPB0002', 0, false, 'invest'],
      ['open', 'DEPC0003', 3000, false, SKIP],
      ['cancel', 'DEPD0004', 500, false, SKIP],
    ]);
    expect(st.rows[2].dep?.prin).toBeNull();

    const second = readLines(toLines(DEPOSITS_2), { depositLedger: { DEPC0003: { amount: 3000, date: '2026-02-07' } } });
    expect(second.rows[0]).toMatchObject({ amt: 120, on: true, who: 'Deposit interest' });
  });

  it('5. P2P and family for holder POPESCU ION', () => {
    const st = readLines(toLines(P2P_FAMILY));
    expect(st.rows.map((r) => [r.who, r.cat, r.on])).toEqual([
      ['Popescu Maria', 'lesson', true],
      ['Ionescu Dan', 'other', true],
      ['Popescu Ion', SKIP, false],
      ['Example Payroll', 'salary', true],
      ['Cash deposit · North Mall', 'lesson', true],
    ]);
  });

  it('applies remembered choices from earlier imports', () => {
    const st = readLines(toLines(P2P_FAMILY), { learned: { 'in=IONESCU DAN': 'gift' } });
    expect(st.rows[1]).toMatchObject({ cat: 'gift', how: 'learned' });
  });
});
