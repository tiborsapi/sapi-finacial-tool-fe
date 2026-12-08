/**
 * Steps 2-4 of the BT reader: find the Debit/Credit columns, walk the lines into
 * transactions and verify every day against the bank's own totals.
 * Ported from the reference implementation; the order of the rules is the logic.
 */
import { AMT_RE, DATE_RE, btDate, btNum, btPlain, type Line, type TextItem } from './text';

export type Direction = 'in' | 'out';
type Side = 'd' | 'c';

/** One transaction read from the statement. */
export interface Tx {
  date: string;
  /** Operation name, e.g. "Plata la POS non-BT cu card MASTERCARD". */
  type: string;
  /** All detail lines joined with single spaces. */
  detail: string;
  /** Amount in lei. */
  amount: number;
  dir: Direction;
  ref: string | null;
}

export interface DayMismatch {
  date: string | null;
  /** [debit, credit] printed by the bank on RULAJ ZI (0 for orphans). */
  want: [number, number];
  /** [debit, credit] summed from the transactions that were read. */
  got: [number, number];
}

/** The self-check result (Step 4). */
export interface Check {
  /** Days that had a RULAJ ZI line with an amount. */
  days: number;
  bad: DayMismatch[];
  /** SOLD FINAL ZI lines checked against the running balance. */
  bal: number;
  balBad: number;
  /** Statement periods seen in EXTRAS CONT headers, as [from, to]. */
  period: [string | null, string | null][];
  /** Account holder (surname first), read from the header. */
  holder?: string;
  /** Transactions dropped because no name could be found. */
  nameless?: number;
  /** Amounts seen while closed (after day totals or a summary): never imported. */
  ignored?: number;
  /** False when no Debit/Credit header was found and directions were guessed. */
  cols: boolean;
  lastDay?: { d: number; c: number };
}

interface Columns {
  deb: number;
  cred: number;
  zone: number;
  desc: number;
}

interface ColumnAmount {
  v: number;
  side: Side;
  it: TextItem;
}

interface Building {
  date: string | null;
  type: string;
  lines: string[];
  amt: number | null;
  side: Side | null;
  ref: string | null;
  done?: boolean;
}

/** Operation words: a line starting with one of these may start a transaction. */
export const BT_START =
  /^(Plata|Incasare|Transfer|Retragere|Depunere|Comision|Pachet|Taxa|Dobanda|Schimb|Anulare|Rambursare|Returnare|Restituire|Rata|Abonament|Alimentare|Debitare|Creditare|Impozit|Cumparare|Constituire|Lichidare|Prima|Bonus|Cashback|Reversare|Storno)\b/i;

/** Credit words, used only when no header was found (fallback direction). */
export const BT_IN_WORDS =
  /^(Incasare|Depunere|Dobanda (creditoare|bonificata)|Anulare|Restituire|Rambursare|Returnare|Creditare|Lichidare depozit|Cashback|Reversare|Storno)/i;

/** Page furniture: skipped, but a transaction may continue across it. */
export const BT_CHROME =
  /^(BANCA TRANSILVANIA|Info clienti|www\.bancatransilvania|Pagina\s*\d|Page\s*\d|EXTRAS CONT|CONT\s|Cod IBAN|Valuta|Client:|Fondurile pe care|Comisioanele aplicate|Informatii noi|comision Transfond|Acest extras|Tiparit|Generat)/i;

const SUMMARY =
  /RULAJ TOTAL CONT|SOLD FINAL CONT|TOTAL DISPONIBIL|^DIN CARE|FONDURI PROPRII|CREDIT NEUTILIZAT|VALABIL FARA SEMNATURA|SUME BLOCATE|^TOTAL\b/;

/** A difference of 0.005 lei or more is a mismatch. */
const TOLERANCE = 0.005;

function lastAmount(items: TextItem[]): { v: number } | undefined {
  const x = items.filter((i) => AMT_RE.test(i.s)).pop();
  return x && { v: btNum(x.s) };
}

/** Read the statement lines into transactions and the self-check result. */
export function btParse(lines: Line[]): { txs: Tx[]; chk: Check } {
  let cols: Columns | null = null;
  let date: string | null = null;
  let cur: Building | null = null;
  let prevBal: number | null = null;
  let acc = { d: 0, c: 0 };
  // closed: after a day's totals or a statement summary nothing is a transaction
  // until a new date or a new statement starts.
  let closed = false;
  const txs: Tx[] = [];
  const chk: Check = { days: 0, bad: [], bal: 0, balBad: 0, period: [], cols: false };

  const amtsOf = (items: TextItem[]): ColumnAmount[] => {
    if (!cols) return [];
    const c = cols;
    return items
      .filter((i) => AMT_RE.test(i.s) && i.x + i.w > c.zone)
      .map((i) => ({
        v: btNum(i.s),
        side: Math.abs(i.x + i.w - c.deb) <= Math.abs(i.x + i.w - c.cred) ? 'd' : 'c',
        it: i,
      }));
  };

  const finish = () => {
    if (cur && cur.amt != null && cur.date) {
      if (!cur.type.trim() && cur.lines.length) cur.type = cur.lines.shift() as string;
      if (!cur.type.trim()) {
        chk.nameless = (chk.nameless || 0) + 1;
        cur = null;
        return;
      }
      const side: Side = cur.side || (BT_IN_WORDS.test(cur.type) ? 'c' : 'd');
      txs.push({
        date: cur.date,
        type: cur.type.trim(),
        detail: cur.lines.join(' ').replace(/\s+/g, ' ').trim(),
        amount: cur.amt,
        dir: side === 'c' ? 'in' : 'out',
        ref: cur.ref || null,
      });
      acc[side] += cur.amt;
    }
    cur = null;
  };

  for (const ln of lines) {
    const raw = ln.items.map((i) => i.s).join(' ');
    const up = btPlain(raw);

    // 1. Header line: measure the columns.
    if (/\bDEBIT\b/.test(up) && /\bCREDIT\b/.test(up) && /DESCRIERE/.test(up)) {
      const f = (w: string) => ln.items.find((i) => btPlain(i.s) === w);
      const d = f('DEBIT');
      const c = f('CREDIT');
      const ds = f('DESCRIERE');
      if (d && c) {
        const deb = d.x + d.w;
        const cred = c.x + c.w;
        cols = { deb, cred, zone: deb - (cred - deb) * 0.95, desc: ds ? ds.x : 90 };
      }
      continue;
    }

    // 2. Holder name, once per file. Keep going with this line.
    if (!chk.holder) {
      const hm = raw.match(/^(.+?)\s+Client:\s*\S+/i);
      if (hm && !/BANCA|INFO/i.test(hm[1])) chk.holder = hm[1].trim();
    }
    const pm = up.match(/EXTRAS CONT.*?(\d{2}\/\d{2}\/\d{4})\s*-\s*(\d{2}\/\d{2}\/\d{4})/);
    if (pm) chk.period.push([btDate(pm[1]), btDate(pm[2])]);

    // 3. Split into column amounts and the rest.
    const am = amtsOf(ln.items);
    const amtSet = new Set(am.map((a) => a.it));
    const restItems = ln.items.filter((i) => !amtSet.has(i));

    // 4. RULAJ ZI: check the day's totals.
    if (/RULAJ ZI/.test(up)) {
      finish();
      const d = am.find((a) => a.side === 'd');
      const c = am.find((a) => a.side === 'c');
      if (d || c) {
        chk.days++;
        const ok =
          Math.abs((d ? d.v : 0) - acc.d) < TOLERANCE && Math.abs((c ? c.v : 0) - acc.c) < TOLERANCE;
        if (!ok) chk.bad.push({ date, want: [d ? d.v : 0, c ? c.v : 0], got: [acc.d, acc.c] });
      }
      const dm = up.match(/(\d{2}\/\d{2}\/\d{4})/);
      if (dm) date = btDate(dm[1]);
      chk.lastDay = { d: d ? d.v : acc.d, c: c ? c.v : acc.c };
      acc = { d: 0, c: 0 };
      closed = true;
      continue;
    }

    // 5. SOLD FINAL ZI: check the running balance.
    if (/SOLD FINAL ZI/.test(up)) {
      finish();
      const b = am[0] || lastAmount(ln.items);
      if (b && prevBal != null && chk.lastDay) {
        chk.bal++;
        if (Math.abs(prevBal - chk.lastDay.d + chk.lastDay.c - b.v) > TOLERANCE) chk.balBad++;
      }
      if (b) prevBal = b.v;
      continue;
    }

    // 6. SOLD ANTERIOR: a new starting balance; reopens.
    if (/SOLD ANTERIOR/.test(up)) {
      finish();
      const b = am[0] || lastAmount(ln.items);
      if (b) prevBal = b.v;
      acc = { d: 0, c: 0 };
      closed = false;
      continue;
    }

    // 7. Statement summary: closes.
    if (SUMMARY.test(up)) {
      finish();
      closed = true;
      continue;
    }

    // 8. Page furniture: skip without finishing (a transaction may cross a page).
    if (BT_CHROME.test(raw) || /^DATA DESCRIERE/.test(up)) continue;

    // 9. Date in the Data column.
    let items = restItems;
    if (
      items.length &&
      DATE_RE.test(items[0].s) &&
      (!cols || items[0].x < cols.desc - 2 || items.length === 1)
    ) {
      date = btDate(items[0].s);
      items = items.slice(1);
      closed = false;
      if (!items.length && !am.length) {
        finish();
        continue;
      }
    }

    // 10. Still closed: e.g. the balance alone under TOTAL DISPONIBIL.
    if (closed) {
      if (am.length) chk.ignored = (chk.ignored || 0) + 1;
      continue;
    }

    const text = items.map((i) => i.s).join(' ').trim();

    // 11. Reference line closes the transaction.
    if (/^REF[:.]/i.test(text) || /\bREF[:.]\s*\S+$/i.test(text)) {
      if (cur) {
        const c: Building = cur;
        const r = text.match(/REF[:.]\s*(\S+)/i);
        if (r) c.ref = r[1];
        const pre = text.replace(/\s*REF[:.]\s*\S+$/i, '');
        if (pre) c.lines.push(pre);
        c.done = true;
        if (am.length && c.amt == null) {
          c.amt = am[0].v;
          c.side = am[0].side;
        }
      }
      continue;
    }

    // 12. Empty line.
    if (!text && !am.length) continue;

    // 13. Start, continue or name the transaction.
    if (cur && !cur.done && !cur.type && !cur.lines.length && text) {
      cur.type = text; // the amount came first, on its own line
    } else if (!cur || cur.done || (BT_START.test(text) && cur.amt != null && am.length)) {
      finish();
      cur = { date, type: text, lines: [], amt: null, side: null, ref: null };
    } else if (text) {
      cur.lines.push(text);
    }

    // 14. Amount.
    const b: Building = cur as Building;
    if (am.length && b.amt == null) {
      b.amt = am[0].v;
      b.side = am[0].side;
    } else if (!cols && b.amt == null) {
      const m = text.match(/(\d{1,3}(?:,\d{3})*\.\d{2})$/);
      if (m && BT_START.test(b.type)) {
        b.amt = btNum(m[1]);
        b.type = b.type.replace(m[1], '').trim();
      }
    }
  }
  finish();
  // Orphans: money read after the last RULAJ ZI.
  if (acc.d || acc.c) chk.bad.push({ date, want: [0, 0], got: [acc.d, acc.c] });
  chk.cols = !!cols;
  return { txs, chk };
}
