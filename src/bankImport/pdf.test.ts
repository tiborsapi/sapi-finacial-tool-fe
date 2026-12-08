// @vitest-environment node
/// <reference types="node" />
/** Reads the generated made-up PDFs with the real pdf.js, as the browser does. */
import { readFile } from 'node:fs/promises';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.js';
import { describe, expect, it } from 'vitest';
import { EXPECTED, summary } from './fixtures/expected';
import { DAILY, FIXTURE_PASSWORD, MONTHLY, toLines } from './fixtures/statements';
import { groupLines, PasswordRequiredError, pdfLines, type PdfJsLike } from './pdfLines';
import { readStatement } from './readStatement';

const lib = pdfjs as unknown as PdfJsLike;
const fixture = async (name: string) => new Uint8Array(await readFile(new URL(`./fixtures/pdf/${name}.pdf`, import.meta.url)));
const text = (lines: { items: { s: string }[] }[]) => lines.map((l) => l.items.map((i) => i.s).join(' '));

describe('Step 1: positioned text from a real PDF', () => {
  it('rebuilds the same lines, in the same order, that the statement prints', async () => {
    const lines = await pdfLines(lib, await fixture(DAILY.name));
    expect(text(lines)).toEqual(text(toLines(DAILY)));
  });

  it('keeps every page, in order', async () => {
    const lines = await pdfLines(lib, await fixture(MONTHLY.name));
    const pages = [...new Set(lines.map((l) => l.page))];
    expect(pages.length).toBeGreaterThan(2);
    expect(pages).toEqual([...pages].sort((a, b) => a - b));
  });

  it('reads the three-month statement exactly like the doc expects', async () => {
    const st = await readStatement(lib, await fixture(MONTHLY.name));
    expect(st.check).toMatchObject({ days: 6, bad: [], balBad: 0, cols: true });
    expect(summary(st)).toEqual(EXPECTED.monthly);
  });
});

describe('Step 1: password-protected statements', () => {
  it('asks for the password when none is given', async () => {
    await expect(pdfLines(lib, await fixture(`${MONTHLY.name}-password`))).rejects.toEqual(new PasswordRequiredError(false));
  });

  it('reports a wrong password', async () => {
    const error = await pdfLines(lib, await fixture(`${MONTHLY.name}-password`), 'wrong').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PasswordRequiredError);
    expect((error as PasswordRequiredError).wrongPassword).toBe(true);
  });

  it('with the password, gives the same result as the open file', async () => {
    const st = await readStatement(lib, await fixture(`${MONTHLY.name}-password`), { password: FIXTURE_PASSWORD });
    expect(summary(st)).toEqual(EXPECTED.monthly);
  });

  it('passes other PDF errors through unchanged', async () => {
    await expect(pdfLines(lib, new TextEncoder().encode('not a pdf'))).rejects.not.toBeInstanceOf(PasswordRequiredError);
  });
});

describe('line grouping', () => {
  it('joins items less than 3 units apart vertically and sorts them left to right', () => {
    const lines = groupLines(
      [
        { s: 'B', x: 50, y: 700, w: 5 },
        { s: 'A', x: 10, y: 701.5, w: 5 },
        { s: 'C', x: 10, y: 690, w: 5 },
        { s: '  ', x: 10, y: 680, w: 5 },
        { s: 'D  E', x: 60, y: 699, w: 5 },
      ],
      1,
    );
    expect(text(lines)).toEqual(['A B D E', 'C']);
  });

  it('measures the distance from the line\'s first item, so a slow drift starts a new line', () => {
    const lines = groupLines([{ s: 'A', x: 0, y: 701.5, w: 1 }, { s: 'B', x: 5, y: 699.5, w: 1 }, { s: 'C', x: 9, y: 698, w: 1 }], 1);
    expect(text(lines)).toEqual(['A B', 'C']);
  });

  it('starts a new line at exactly 3 units', () => {
    const lines = groupLines([{ s: 'A', x: 0, y: 700, w: 1 }, { s: 'B', x: 0, y: 697, w: 1 }], 1);
    expect(lines).toHaveLength(2);
  });
});
