/** Tiny builders for hand-made positioned lines (parser unit tests). */
import type { Line, TextItem } from '../text';
import { COL, textWidth } from './statements';

export const at = (x: number, s: string): TextItem => ({ s, x, y: 0, w: textWidth(s) });
export const dateCell = (s: string) => at(COL.date, s);
export const descCell = (s: string) => at(COL.desc, s);
const right = (r: number, s: string): TextItem => ({ s, x: r - textWidth(s), y: 0, w: textWidth(s) });
export const debitCell = (s: string) => right(COL.debitRight, s);
export const creditCell = (s: string) => right(COL.creditRight, s);
export const header = (): TextItem[] => [dateCell('Data'), descCell('Descriere'), debitCell('Debit'), creditCell('Credit')];

/** Lines from rows of cells, top to bottom on page 1. A string is a description cell. */
export function lines(...rows: (TextItem | string)[][]): Line[] {
  return rows.map((cells, k) => {
    const y = 800 - k * 12;
    return { y, page: 1, items: cells.map((c) => ({ ...(typeof c === 'string' ? descCell(c) : c), y })) };
  });
}
