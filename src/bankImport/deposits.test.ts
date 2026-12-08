import { describe, expect, it } from 'vitest';
import { SKIP } from './categorize';
import { btDepApply, btDeposits, depositAccount, fmtLei } from './deposits';
import type { Tx } from './parse';
import type { Row } from './readStatement';

function row(type: string, dir: 'in' | 'out', amount: number, date: string, acct?: string): Row {
  const t: Tx = { date, type, detail: acct ? `Pentru contul: ${acct}` : '', amount, dir, ref: null };
  return { i: 0, t, who: type, note: '', key: '', cat: 'other', how: 'none', on: true, amt: amount };
}

describe('Step 7: deposits', () => {
  it('reads the deposit account from the detail', () => {
    expect(depositAccount('Pentru contul: DEPA0001')).toBe('DEPA0001');
    expect(depositAccount('pentru contul DEPA0001 x')).toBe('DEPA0001');
    expect(depositAccount('nothing')).toBeNull();
  });

  it('an opening is not spending and is never imported', () => {
    const open = row('Constituire depozit', 'out', 1000, '2026-01-05', 'A');
    btDeposits([open]);
    expect(open).toMatchObject({ cat: SKIP, on: false, dep: { kind: 'open', acct: 'A' } });
  });

  it('a maturity with its opening in the same file imports only the interest', () => {
    const rows = [row('Constituire depozit', 'out', 1000, '2026-01-05', 'A'), row('Maturizare depozit', 'in', 1040, '2026-02-05', 'A')];
    btDeposits(rows);
    expect(rows[1]).toMatchObject({ amt: 40, cat: 'invest', on: true, who: 'Deposit interest', note: 'Deposit interest · A · got back 1040.00 lei, put in 1000.00 lei' });
    expect(rows[1].dep?.text).toBe('Got back 1040.00 lei, put in 1000.00 lei · A');
  });

  it('an opening dated after the maturity is not its principal', () => {
    const rows = [row('Maturizare depozit', 'in', 1040, '2026-01-01', 'A'), row('Constituire depozit', 'out', 1000, '2026-02-05', 'A')];
    btDeposits(rows);
    expect(rows[0].dep?.prin).toBeNull();
  });

  it('uses the saved opening from an earlier import', () => {
    const r = row('Maturizare depozit', 'in', 3120, '2026-04-07', 'C');
    btDeposits([r], { C: { amount: 3000, date: '2026-02-07' } });
    expect(r).toMatchObject({ amt: 120, on: true });
  });

  it('an unknown principal asks "how much did you put in" and is not imported until filled', () => {
    const r = row('Maturizare depozit', 'in', 2050, '2026-02-06', 'B');
    btDeposits([r]);
    expect(r).toMatchObject({ amt: 0, on: false, cat: 'invest', dep: { prin: null } });
    expect(r.dep?.text).toMatch(/How much did you put in/);
    r.dep!.prin = 2000;
    btDepApply(r);
    expect(r).toMatchObject({ amt: 50, on: true });
  });

  it('shows but does not import a deposit with no interest', () => {
    const r = row('Scadenta depozit', 'in', 1000, '2026-02-06', 'E');
    btDeposits([r], { E: { amount: 1000, date: '2026-01-01' } });
    expect(r).toMatchObject({ amt: 0, on: false });
    expect(r.dep?.text).toBe('Got back 1000.00 lei, put in 1000.00 lei: no interest · E');
  });

  it('does not tick an interest row already in the app', () => {
    const r = row('Maturizare depozit', 'in', 1040, '2026-02-05', 'A');
    r.dup = 'ref';
    btDeposits([r], { A: { amount: 1000, date: '2026-01-01' } });
    expect(r).toMatchObject({ amt: 40, on: false });
  });

  it('a cancelled deposit is never imported', () => {
    const r = row('Desfiintare depozit', 'in', 500, '2026-02-08', 'D');
    btDeposits([r]);
    expect(r).toMatchObject({ cat: SKIP, on: false, dep: { kind: 'cancel', acct: 'D' } });
  });

  it('a rollover is two separate events, not netted', () => {
    const rows = [row('Lichidare depozit', 'in', 1010, '2026-03-01', 'F'), row('Constituire depozit', 'out', 1005, '2026-03-01', 'G')];
    btDeposits(rows, { F: { amount: 1000, date: '2026-02-01' } });
    expect(rows[0]).toMatchObject({ amt: 10, on: true });
    expect(rows[1]).toMatchObject({ cat: SKIP, on: false, dep: { acct: 'G' } });
  });

  it('formats lei with two decimals', () => {
    expect(fmtLei(40)).toBe('40.00 lei');
    expect(fmtLei(0.005)).toBe('0.01 lei');
  });
});
