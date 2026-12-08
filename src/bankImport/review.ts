/**
 * Review-screen logic (Step 8), kept apart from React so it can be tested alone:
 * which rows are importable, duplicate marks, category changes and the payload.
 */
import type { DuplicateMatch, ImportPayload } from './api';
import { exKey, SKIP } from './categorize';
import { btDepApply } from './deposits';
import type { Check } from './parse';
import type { Row, Statement } from './readStatement';
import { toCents } from './text';

/** Already in the app: unticked and locked (a hand-typed match is left to the user). */
export const isAlreadyImported = (r: Row) => r.dup === 'ref' || r.dup === 'same' || r.dup === 'renamed';

/** Deposit rows that never import: openings, cancellations, and maturities without a principal. */
export const isDepositBlocked = (r: Row) =>
  !!r.dep && (r.dep.kind !== 'close' || r.dep.prin == null);

export const isImportable = (r: Row) =>
  r.on && r.cat !== SKIP && r.amt > 0 && !isAlreadyImported(r) && !isDepositBlocked(r);

/** Still on Other (or a deposit waiting for its principal): the user should decide. */
export const needsCategory = (r: Row) =>
  !isAlreadyImported(r) && ((r.cat === 'other' && !r.dep) || (r.dep?.kind === 'close' && r.dep.prin == null));

export function cloneRow(r: Row): Row {
  return { ...r, t: { ...r.t }, dep: r.dep && { ...r.dep } };
}

/** Mark rows the app already holds and untick them. */
export function applyDuplicates(rows: Row[], matches: (DuplicateMatch | null)[]): Row[] {
  return rows.map((original, i) => {
    const m = matches[i];
    if (!m) return original;
    const r = cloneRow(original);
    r.dup = m.kind;
    r.dupId = m.record_id;
    r.on = false;
    if (r.dep?.kind === 'close' && r.dep.prin != null) btDepApply(r);
    return r;
  });
}

/**
 * Changing one row changes every other row in this import with exactly the same
 * name and direction (except rows already in the app). Returns the new rows and
 * how many other rows changed.
 */
export function setCategory(rows: Row[], index: number, cat: string): { rows: Row[]; others: number } {
  const target = rows.find((r) => r.i === index);
  if (!target) return { rows, others: 0 };
  const key = exKey(target.t.dir, target.who);
  let others = 0;
  const next = rows.map((original) => {
    const same = original.i === index || (!isAlreadyImported(original) && !original.dep && exKey(original.t.dir, original.who) === key);
    if (!same || original.cat === cat) return original;
    const r = cloneRow(original);
    const wasSkip = r.cat === SKIP;
    r.cat = cat;
    r.how = 'learned';
    if (cat === SKIP) r.on = false;
    else if (wasSkip) r.on = true;
    if (r.i !== index) others += 1;
    return r;
  });
  return { rows: next, others };
}

/** The user typed what they put into a deposit; recompute its interest. */
export function setPrincipal(rows: Row[], index: number, lei: number | null): Row[] {
  return rows.map((original) => {
    if (original.i !== index || original.dep?.kind !== 'close') return original;
    const r = cloneRow(original);
    r.dep!.prin = lei != null && Number.isFinite(lei) && lei > 0 ? lei : null;
    r.typedPrincipal = r.dep!.prin != null;
    btDepApply(r);
    return r;
  });
}

export function toggleRow(rows: Row[], index: number): Row[] {
  return rows.map((r) => (r.i === index ? { ...cloneRow(r), on: !r.on } : r));
}

export interface Totals {
  toImport: number;
  inCents: number;
  outCents: number;
  already: number;
  needs: number;
}

export function totals(rows: Row[]): Totals {
  const sel = rows.filter(isImportable);
  return {
    toImport: sel.length,
    inCents: sel.filter((r) => r.t.dir === 'in').reduce((s, r) => s + toCents(r.amt), 0),
    outCents: sel.filter((r) => r.t.dir === 'out').reduce((s, r) => s + toCents(r.amt), 0),
    already: rows.filter(isAlreadyImported).length,
    needs: rows.filter(needsCategory).length,
  };
}

export type CheckResult =
  | { kind: 'ok'; days: number }
  | { kind: 'mismatch'; bad: number; days: number; dates: Set<string> }
  | { kind: 'guessed' };

/**
 * Days that don't add up. A wrong daily total also breaks that day's running-balance
 * check, so the two counts overlap; the larger one is the number of distinct days.
 */
export function badDays(check: Check): number {
  return Math.max(check.bad.length, check.balBad);
}

export function checkResult(check: Check): CheckResult {
  if (!check.cols) return { kind: 'guessed' };
  const bad = badDays(check);
  if (bad === 0) return { kind: 'ok', days: check.days };
  const dates = new Set(check.bad.map((b) => b.date).filter((d): d is string => !!d));
  return { kind: 'mismatch', bad, days: Math.max(check.days, bad), dates };
}

export function checkMessage(result: CheckResult): string {
  switch (result.kind) {
    case 'ok':
      return `✓ All ${result.days} days match the bank's daily totals and running balance. Nothing was missed.`;
    case 'mismatch':
      return `⚠ ${result.bad} of ${result.days} days don't add up to the bank's daily totals. Those days are marked; check them before importing.`;
    case 'guessed':
      return "⚠ Couldn't find the Debit/Credit columns, so money in/out was guessed from the wording. Please check.";
  }
}

/**
 * What is sent to the local backend: only the fields that are saved. The PDF, its
 * full detail text, the holder and the operation names never leave the browser.
 */
export function buildPayload(fileName: string, statement: Statement, rows: Row[], changedKeys: Set<string>): ImportPayload {
  const selected = rows.filter(isImportable);
  const periods = statement.check.period;
  const froms = periods.map((p) => p[0]).filter((d): d is string => !!d).sort();
  const tos = periods.map((p) => p[1]).filter((d): d is string => !!d).sort();
  const already = rows.filter(isAlreadyImported).length;

  const learned = new Map<string, ImportPayload['learned'][number]>();
  for (const r of rows) {
    const key = exKey(r.t.dir, r.who);
    if (changedKeys.has(key) && !r.dep) learned.set(key, { key, direction: r.t.dir, bank_category: r.cat });
  }

  const deposits: ImportPayload['deposits'] = [];
  for (const r of rows) {
    if (!r.dep?.acct || isAlreadyImported(r)) continue;
    if (r.dep.kind === 'open') deposits.push({ account: r.dep.acct, kind: 'open', amount_cents: toCents(r.t.amount), date: r.t.date });
    if (r.dep.kind === 'cancel') deposits.push({ account: r.dep.acct, kind: 'cancel', amount_cents: null, date: r.t.date });
    if (r.dep.kind === 'close' && r.dep.prin != null) {
      if (r.typedPrincipal) deposits.push({ account: r.dep.acct, kind: 'principal', amount_cents: toCents(r.dep.prin), date: null });
      else deposits.push({ account: r.dep.acct, kind: 'close', amount_cents: null, date: r.t.date });
    }
  }

  return {
    file_name: fileName,
    period_from: froms[0] ?? null,
    period_to: tos[tos.length - 1] ?? null,
    rows_read: rows.length,
    left_out: rows.length - selected.length - already,
    already_present: already,
    days_checked: statement.check.days,
    days_mismatched: Math.min(badDays(statement.check), statement.check.days),
    rows: selected.map((r) => ({
      direction: r.t.dir,
      received_on: r.t.date,
      amount_cents: toCents(r.amt),
      name: r.who.slice(0, 120),
      note: r.note || null,
      bank_category: r.cat,
      bank_ref: r.t.ref,
    })),
    learned: [...learned.values()],
    deposits,
    renames: rows
      .filter((r) => r.dup === 'renamed' && r.dupId)
      .map((r) => ({ record_id: r.dupId as string, direction: r.t.dir, name: r.who.slice(0, 120) })),
  };
}
