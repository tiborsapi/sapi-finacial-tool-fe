/**
 * Step 1 of the BT reader: read the PDF as positioned text and rebuild lines.
 * Runs locally with pdf.js; the PDF is never uploaded anywhere.
 */
import type { Line, TextItem } from './text';

/** The part of pdf.js this reader needs (so tests can pass the node build). */
export interface PdfJsLike {
  getDocument(src: {
    data: Uint8Array;
    password?: string;
    isEvalSupported?: boolean;
    disableFontFace?: boolean;
    useSystemFonts?: boolean;
    stopAtErrors?: boolean;
    verbosity?: number;
  }): { promise: Promise<PdfDocLike> };
}

interface PdfDocLike {
  numPages: number;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: Array<{ str?: string; transform?: number[]; width?: number }> }>;
  }>;
  destroy?(): Promise<void>;
}

/** Thrown when the PDF needs a password (none given, or the given one is wrong). */
export class PasswordRequiredError extends Error {
  constructor(public readonly wrongPassword: boolean) {
    super(wrongPassword ? 'The statement password is not correct.' : 'This statement is password protected.');
    this.name = 'PasswordRequiredError';
  }
}

/** Two items belong to one line when their baselines differ by less than this. */
export const LINE_TOLERANCE = 3;

/** Group positioned items into lines (top to bottom, then left to right). */
export function groupLines(raw: TextItem[], page: number): Line[] {
  const items = raw
    .filter((i) => i.s && i.s.trim())
    .map((i) => ({ ...i, s: i.s.replace(/\s+/g, ' ').trim() }));
  items.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of items) {
    const L = lines[lines.length - 1];
    if (L && Math.abs(L.y - it.y) < LINE_TOLERANCE) L.items.push(it);
    else lines.push({ y: it.y, page, items: [it] });
  }
  lines.forEach((l) => l.items.sort((a, b) => a.x - b.x));
  return lines;
}

export async function pdfLines(pdfjsLib: PdfJsLike, data: Uint8Array, password?: string): Promise<Line[]> {
  let doc: PdfDocLike;
  try {
    doc = await pdfjsLib.getDocument({
      data,
      password,
      isEvalSupported: false,
      disableFontFace: true,
      useSystemFonts: false,
      stopAtErrors: false,
      verbosity: 0, // errors only: no console noise about fonts we never render
    }).promise;
  } catch (error) {
    if (error && typeof error === 'object' && (error as { name?: string }).name === 'PasswordException') {
      // pdf.js code 1 = password needed, 2 = incorrect password.
      throw new PasswordRequiredError((error as { code?: number }).code === 2);
    }
    throw error;
  }
  const out: Line[] = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      const items: TextItem[] = tc.items
        .filter((i) => i.str && i.str.trim() && i.transform)
        .map((i) => ({ s: i.str as string, x: i.transform![4], y: i.transform![5], w: i.width ?? 0 }));
      out.push(...groupLines(items, p));
    }
  } finally {
    await doc.destroy?.();
  }
  return out;
}
