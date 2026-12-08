/** Expected reader results for the made-up test files (shared by line and PDF tests). */
import type { Statement } from '../readStatement';

export function summary(st: Statement) {
  return st.rows.map((r) => ({ date: r.t.date, dir: r.t.dir, amt: r.amt, who: r.who, cat: r.cat, on: r.on }));
}

/** Expected results shared with the PDF tests. */
export const EXPECTED = {
  monthly: [
    { date: '2026-01-05', dir: 'out', amt: 10, who: 'Example Market One Some City', cat: 'groceries', on: true },
    { date: '2026-01-05', dir: 'out', amt: 42.5, who: 'Example Pizza Place Some City', cat: 'eating', on: true },
    { date: '2026-01-10', dir: 'in', amt: 4200.5, who: 'Example Employer', cat: 'salary', on: true },
    { date: '2026-01-10', dir: 'out', amt: 200, who: 'Cash withdrawal · Central Square', cat: 'cash', on: true },
    { date: '2026-01-15', dir: 'out', amt: 1250, who: 'Example Home Store Some Street City', cat: 'home', on: true },
    { date: '2026-01-15', dir: 'out', amt: 5, who: 'Pachet IZI', cat: 'fees', on: true },
    { date: '2026-02-02', dir: 'in', amt: 900.25, who: 'Example Client', cat: 'freelance', on: true },
    { date: '2026-02-02', dir: 'out', amt: 650, who: 'Example Landlord', cat: 'home', on: true },
    { date: '2026-02-12', dir: 'out', amt: 75.3, who: 'Petrom Station 12 Some City', cat: 'fuel', on: true },
    { date: '2026-03-10', dir: 'in', amt: 4200.5, who: 'Example Employer', cat: 'salary', on: true },
    { date: '2026-03-10', dir: 'out', amt: 19.99, who: 'Netflix.Com 100 Market Street', cat: 'subs', on: true },
    { date: '2026-03-10', dir: 'out', amt: 1.5, who: 'Comision plata OP', cat: 'fees', on: true },
  ],
} as const;
