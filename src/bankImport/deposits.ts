/**
 * Step 7 of the BT reader: deposits. Only the interest of a matured deposit is
 * income; opening and cancelling a deposit just moves the user's own money.
 */
import { SKIP } from './categorize';
import type { Row } from './readStatement';
import { btPlain } from './text';

export const DEP_OPEN = /CONSTITUIRE DEPOZIT|ALIMENTARE DEPOZIT/;
export const DEP_CLOSE = /MATURIZARE|LICHIDARE DEPOZIT|SCADENTA DEPOZIT/;
export const DEP_CANCEL = /DESFIINTARE DEPOZIT|ANULARE DEPOZIT|LICHIDARE ANTICIPATA/;

export interface DepositInfo {
  kind: 'open' | 'close' | 'cancel';
  acct: string | null;
  /** For a matured deposit: the principal put in (null = unknown, ask the user). */
  prin?: number | null;
  text: string;
}

/** Saved deposit openings from earlier imports: { account: { amount, date } }. */
export type DepositLedger = Record<string, { amount: number; date: string }>;

export const fmtLei = (n: number) => (Math.round(n * 100) / 100).toFixed(2) + ' lei';

export function depositAccount(detail: string): string | null {
  return (detail.match(/Pentru contul:?\s*([A-Z0-9]+)/i) || [])[1] || null;
}

/** Mark deposit openings, cancellations and maturities. Mutates the rows. */
export function btDeposits(rows: Row[], ledger: DepositLedger = {}): void {
  const opened: Record<string, Row> = {};
  rows.forEach((r) => {
    const op = btPlain(r.t.type);
    const acct = depositAccount(r.t.detail);
    if (DEP_CANCEL.test(op)) {
      r.dep = {
        kind: 'cancel',
        acct,
        text: `Deposit cancelled, your money came back${acct ? ' · ' + acct : ''} (not income)`,
      };
      r.cat = SKIP;
      r.on = false;
    } else if (r.t.dir === 'out' && DEP_OPEN.test(op)) {
      r.dep = { kind: 'open', acct, text: `Money moved into a deposit${acct ? ' · ' + acct : ''} (not spending)` };
      r.cat = SKIP;
      r.on = false;
      if (acct) opened[acct] = r;
    } else if (r.t.dir === 'in' && DEP_CLOSE.test(op)) {
      const o =
        acct && opened[acct] && opened[acct].t.date <= r.t.date
          ? opened[acct].t.amount
          : acct && ledger[acct]
            ? ledger[acct].amount
            : null;
      r.dep = { kind: 'close', acct, prin: o, text: '' };
      btDepApply(r);
    }
  });
}

/** Compute the interest of a matured deposit. Call again after the user types the principal. */
export function btDepApply(r: Row): void {
  const d = r.dep as DepositInfo;
  const acct = d.acct ? ' · ' + d.acct : '';
  if (d.prin == null) {
    d.text = `Deposit returned${acct}. How much did you put in? Only the interest counts.`;
    r.cat = 'invest';
    r.on = false;
    r.amt = 0;
    return;
  }
  const interest = Math.round((r.t.amount - d.prin) * 100) / 100;
  r.amt = Math.max(0, interest);
  r.cat = 'invest';
  r.on = interest > 0 && !r.dup;
  r.who = 'Deposit interest';
  r.note = `Deposit interest${acct} · got back ${fmtLei(r.t.amount)}, put in ${fmtLei(d.prin)}`;
  d.text =
    interest > 0
      ? `Got back ${fmtLei(r.t.amount)}, put in ${fmtLei(d.prin)}${acct}`
      : `Got back ${fmtLei(r.t.amount)}, put in ${fmtLei(d.prin)}: no interest${acct}`;
}
