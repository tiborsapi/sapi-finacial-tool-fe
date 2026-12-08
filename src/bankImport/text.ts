/**
 * Text helpers for Banca Transilvania statements (doc: "Step 1" helper table).
 * Everything here runs in the browser; no statement text leaves the device.
 */

/** A positioned text run from the PDF: text, left edge, baseline and width. */
export interface TextItem {
  s: string;
  x: number;
  y: number;
  w: number;
}

/** One rebuilt line: its items sorted left to right. */
export interface Line {
  y: number;
  page: number;
  items: TextItem[];
}

/** An amount such as 1,250.00 or 1.250,00 (thousands groups, two decimals). */
export const AMT_RE = /^-?\d{1,3}(?:[.,\s]\d{3})*[.,]\d{2}$/;

/** A date in the Data column: dd/mm/yyyy. */
export const DATE_RE = /^(\d{2})\/(\d{2})\/(\d{4})$/;

/**
 * Amount text to a number. Every `.`, `,` and space is removed except the last
 * separator, which is the decimal point: 1,250.00 and 1.250,00 both give 1250.
 */
export function btNum(s: string): number {
  const t = String(s).replace(/\s/g, '');
  return +(t.slice(0, -3).replace(/[.,]/g, '') + '.' + t.slice(-2));
}

/** dd/mm/yyyy to yyyy-mm-dd, or null when the text is not a date. */
export function btDate(s: string): string | null {
  const m = String(s).match(DATE_RE);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Accent-free uppercase copy. All pattern matching runs on this form. */
export function btPlain(s: string | null | undefined): string {
  return String(s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase();
}

/** Amount in lei to integer cents, rounded (never a fractional cent). */
export function toCents(value: number): number {
  return Math.round(value * 100);
}
