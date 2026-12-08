/**
 * The whole BT pipeline: PDF bytes → rows for the review screen.
 * Duplicate matching, review and saving are done by the app (Step 8).
 */
import { btGuess, btKey, SKIP, type GuessHow } from './categorize';
import { btDeposits, type DepositInfo, type DepositLedger } from './deposits';
import { btParse, type Check, type Tx } from './parse';
import { btParty } from './party';
import { pdfLines, type PdfJsLike } from './pdfLines';
import type { Line } from './text';

/** One reviewable row. */
export interface Row {
  i: number;
  t: Tx;
  who: string;
  note: string;
  key: string;
  /** Bank category id, or "__skip" for "Don't import". */
  cat: string;
  how: GuessHow;
  /** Ticked for import. */
  on: boolean;
  /** Amount to import in lei (for a matured deposit: only the interest). */
  amt: number;
  dep?: DepositInfo;
  dup?: DuplicateMark;
  /** The record a duplicate matched. */
  dupId?: string;
  /** The user typed this deposit's principal (save it for later imports). */
  typedPrincipal?: boolean;
}

export type DuplicateMark = 'ref' | 'same' | 'renamed' | 'manual';

export interface Statement {
  rows: Row[];
  check: Check;
  holder: string | null;
}

export interface ReadOptions {
  password?: string;
  learned?: Record<string, string>;
  depositLedger?: DepositLedger;
}

/** Lines → rows. Separate from the PDF step so it can be tested without a PDF. */
export function readLines(lines: Line[], { learned = {}, depositLedger = {} }: ReadOptions = {}): Statement {
  const { txs, chk } = btParse(lines);
  const holder = chk.holder || null;
  const rows: Row[] = txs.map((t, i) => {
    const { who, note } = btParty(t);
    const key = btKey(t, who);
    const g = btGuess(t, who, note, key, holder, learned);
    return { i, t, who, note, key, cat: g.cat, how: g.how, on: g.cat !== SKIP, amt: t.amount };
  });
  btDeposits(rows, depositLedger);
  return { rows, check: chk, holder };
}

export async function readStatement(pdfjsLib: PdfJsLike, data: Uint8Array, options: ReadOptions = {}): Promise<Statement> {
  return readLines(await pdfLines(pdfjsLib, data, options.password), options);
}
