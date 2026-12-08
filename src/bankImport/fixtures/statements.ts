/**
 * Made-up Banca Transilvania statements for tests. Every name, number and amount
 * here is invented. The same models are rendered two ways:
 *  - `toLines()` → positioned lines, fed straight to the parser in unit tests;
 *  - `scripts/make-bt-fixtures.ts` → real PDFs (pdf.js tests and the E2E suite).
 *
 * This file must stay free of imports: the fixture script runs it with plain node.
 */

export type Dir = 'in' | 'out';

export interface Op {
  name: string;
  /** Amount in lei. */
  amount: number;
  dir: Dir;
  details?: string[];
  ref?: string | null;
  /** The amount sits alone on the line above the operation name. */
  amountFirst?: boolean;
}

export interface Day {
  /** dd/mm/yyyy */
  date: string;
  ops: Op[];
  /** Print these RULAJ ZI totals instead of the true ones (mismatch tests). */
  printedTotals?: { d: number; c: number };
  /** Print this SOLD FINAL ZI instead of the true one (balance mismatch tests). */
  printedBalance?: number;
}

export interface Stmt {
  number: number;
  /** dd/mm/yyyy */
  from: string;
  to: string;
  opening: number;
  days: Day[];
}

export interface StatementFile {
  name: string;
  holder: string;
  statements: Stmt[];
  /** Start a new page after this many lines (page furniture + header repeat). */
  linesPerPage?: number;
  /** Leave out the Data/Descriere/Debit/Credit header (fallback tests). */
  noHeader?: boolean;
}

/** One cell of a logical line. Right-aligned cells end at `x`. */
export interface Cell {
  x: number;
  text: string;
  align?: 'right';
}

export const COL = { date: 40, desc: 95, debitRight: 430, creditRight: 520 } as const;

/** 1250 → "1,250.00" (BT format: comma thousands, dot decimals). */
export function fmt(n: number): string {
  const [int, dec] = (Math.round(n * 100) / 100).toFixed(2).split('.');
  return int.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + '.' + dec;
}

const round = (n: number) => Math.round(n * 100) / 100;

const desc = (text: string): Cell => ({ x: COL.desc, text });
const date = (text: string): Cell => ({ x: COL.date, text });
const amountCell = (n: number, dir: Dir): Cell => ({
  x: dir === 'out' ? COL.debitRight : COL.creditRight,
  text: fmt(n),
  align: 'right',
});
const headerCells = (): Cell[] => [
  date('Data'),
  desc('Descriere'),
  { x: COL.debitRight, text: 'Debit', align: 'right' },
  { x: COL.creditRight, text: 'Credit', align: 'right' },
];

/** The statement as pages of logical lines, exactly as the PDF prints them. */
export function toPages(file: StatementFile): Cell[][][] {
  const body: Cell[][] = [];
  const refPrefix = 'T' + file.name.replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 20);
  for (const st of file.statements) {
    body.push([{ x: 40, text: 'BANCA TRANSILVANIA' }, { x: 250, text: 'Info clienti: 0800 000 000' }, { x: 400, text: 'Tiparit: 2026-04-02 10:00:00' }]);
    body.push([{ x: 40, text: file.holder }, { x: 330, text: 'Client: CT00000' }]);
    body.push([{ x: 40, text: 'Informatii noi pentru clientii BT' }]);
    body.push([{ x: 40, text: `EXTRAS CONT Numarul: ${st.number} din ${st.from} - ${st.to}` }]);
    body.push([{ x: 40, text: 'CONT K00RONCRT0000000000 Valuta RON Cod IBAN: RO00BTRL0000000000000000' }]);
    if (!file.noHeader) body.push(headerCells());
    body.push([desc('SOLD ANTERIOR'), amountCell(st.opening, 'in')]);
    let balance = st.opening;
    for (const day of st.days) {
      let d = 0;
      let c = 0;
      day.ops.forEach((op, i) => {
        const first = i === 0 ? [date(day.date)] : [];
        if (op.amountFirst) {
          body.push([...first, amountCell(op.amount, op.dir)]);
          body.push([desc(op.name)]);
        } else {
          body.push([...first, desc(op.name), amountCell(op.amount, op.dir)]);
        }
        for (const line of op.details ?? []) body.push([desc(line)]);
        if (op.ref !== null) body.push([desc(`REF: ${op.ref ?? refPrefix + String(body.length).padStart(6, '0')}`)]);
        if (op.dir === 'out') d = round(d + op.amount);
        else c = round(c + op.amount);
      });
      balance = round(balance - d + c);
      const printed = day.printedTotals ?? { d, c };
      body.push([date(day.date), desc('RULAJ ZI'), amountCell(printed.d, 'out'), amountCell(printed.c, 'in')]);
      body.push([desc('SOLD FINAL ZI'), amountCell(day.printedBalance ?? balance, 'in')]);
    }
    const totD = round(st.days.flatMap((x) => x.ops).filter((o) => o.dir === 'out').reduce((s, o) => s + o.amount, 0));
    const totC = round(st.days.flatMap((x) => x.ops).filter((o) => o.dir === 'in').reduce((s, o) => s + o.amount, 0));
    body.push([date(st.to), desc('RULAJ TOTAL CONT'), amountCell(totD, 'out'), amountCell(totC, 'in')]);
    body.push([desc('SOLD FINAL CONT'), amountCell(balance, 'in')]);
    body.push([desc('TOTAL DISPONIBIL')]);
    body.push([amountCell(balance, 'in')]); // the balance alone on its own line
    body.push([desc('din care'), amountCell(balance, 'in')]);
    body.push([desc('Fonduri proprii'), amountCell(balance, 'in')]);
    body.push([desc('Credit neutilizat'), amountCell(0, 'in')]);
    body.push([{ x: 40, text: 'Acest extras de cont este valabil fara semnatura si stampila.' }]);
  }
  const per = file.linesPerPage ?? 55;
  const pages: Cell[][][] = [];
  for (let i = 0; i < body.length; i += per) {
    const page = body.slice(i, i + per);
    if (i > 0) {
      const repeat: Cell[][] = [[{ x: 40, text: 'BANCA TRANSILVANIA' }, { x: 470, text: `Pagina ${pages.length + 1}` }]];
      if (!file.noHeader) repeat.push(headerCells());
      page.unshift(...repeat);
    }
    pages.push(page);
  }
  return pages;
}

/** Approximate text width used for line fixtures (the PDF uses real font metrics). */
export const textWidth = (s: string) => s.length * 4.4;

export interface PositionedLine {
  y: number;
  page: number;
  items: { s: string; x: number; y: number; w: number }[];
}

/** Positioned lines, as pdf.js + line grouping would give them. */
export function toLines(file: StatementFile): PositionedLine[] {
  return toPages(file).flatMap((page, p) =>
    page.map((cells, k) => {
      const y = 800 - k * 12;
      return {
        y,
        page: p + 1,
        items: cells.map((cell) => {
          const w = textWidth(cell.text);
          return { s: cell.text, x: cell.align === 'right' ? cell.x - w : cell.x, y, w };
        }),
      };
    }),
  );
}

// ---------------------------------------------------------------- test files

const HOLDER = 'POPESCU ION';

/** Test file 1: monthly statements, three months; every day must match. */
export const MONTHLY: StatementFile = {
  name: 'monthly-3-months',
  holder: HOLDER,
  linesPerPage: 40,
  statements: [
    {
      number: 1,
      from: '01/01/2026',
      to: '31/01/2026',
      opening: 500,
      days: [
        {
          date: '05/01/2026',
          ops: [
            {
              name: 'Plata la POS non-BT cu card MASTERCARD',
              amount: 10,
              dir: 'out',
              details: [
                'EPOS 03/01/2026 000000000000001 TID:00000001 EXAMPLE MARKET ONE',
                'SOME CITY RO 00000000 valoare tranzactie: 10.00 RON',
                'RRN:000000000001 comision tranzactie 0.00 RON; POPESCU ION;',
              ],
            },
            {
              name: 'Plata la POS non-BT cu card MASTERCARD',
              amount: 42.5,
              dir: 'out',
              details: [
                'EPOS 04/01/2026 000000000000002 TID: Example Pizza Place SOME CITY RO 00000000',
                'valoare tranzactie: 42.50 RON RRN:000000000002 comision tranzactie 0.00',
                'RON; POPESCU ION;',
              ],
            },
          ],
        },
        {
          date: '10/01/2026',
          ops: [
            {
              name: 'Incasare OP - canal electronic',
              amount: 4200.5,
              dir: 'in',
              details: ['/ROC/salariu ianuarie;EXAMPLE EMPLOYER SRL;RO00BANK0000000000000001;BANKROBU;', 'Procesare borderou plati'],
            },
            {
              name: 'Retragere de numerar de la ATM',
              amount: 200,
              dir: 'out',
              details: ['ATM 10/01/2026 00000003 CENTRAL SQUARE valoare tranzactie: 200.00 RON'],
            },
          ],
        },
        {
          date: '15/01/2026',
          ops: [
            {
              name: 'Plata la POS',
              amount: 1250,
              dir: 'out',
              details: ['POS 14/01/2026 123 AB12CD EXAMPLE HOME STORE S R L SOME STREET CITY ROM 00000000 RRN: 123'],
            },
            { name: 'Pachet IZI', amount: 5, dir: 'out', details: ['Comision pachet ianuarie'] },
          ],
        },
      ],
    },
    {
      number: 2,
      from: '01/02/2026',
      to: '28/02/2026',
      opening: 3193,
      days: [
        {
          date: '02/02/2026',
          ops: [
            {
              name: 'Incasare OP - canal electronic',
              amount: 900.25,
              dir: 'in',
              details: ['/ROC/factura 12;EXAMPLE CLIENT SRL;RO00BANK0000000000000002;BANKROBU;'],
            },
            {
              name: 'Plata OP inter - canal electronic',
              amount: 650,
              dir: 'out',
              details: ['/ROC/chirie februarie;EXAMPLE LANDLORD;RO00BANK0000000000000003;BANKROBU;'],
            },
          ],
        },
        {
          date: '12/02/2026',
          ops: [
            {
              name: 'Plata la POS non-BT cu card VISA',
              amount: 75.3,
              dir: 'out',
              details: ['EPOS 11/02/2026 000000000000004 TID:00000004 PETROM STATION 12 SOME CITY RO 00000000', 'valoare tranzactie: 75.30 RON RRN:000000000004'],
            },
          ],
        },
      ],
    },
    {
      number: 3,
      from: '01/03/2026',
      to: '31/03/2026',
      opening: 3367.95,
      days: [
        {
          date: '10/03/2026',
          ops: [
            {
              name: 'Incasare OP - canal electronic',
              amount: 4200.5,
              dir: 'in',
              details: ['/ROC/salariu martie;EXAMPLE EMPLOYER SRL;RO00BANK0000000000000001;BANKROBU;', 'Procesare borderou plati'],
            },
            {
              name: 'Plata la POS non-BT cu card MASTERCARD',
              amount: 19.99,
              dir: 'out',
              details: ['EPOS 09/03/2026 000000000000005 TID:00000005 NETFLIX.COM 100 MARKET STREET RO 00000000', 'valoare tranzactie: 19.99 RON'],
            },
            { name: 'Comision plata OP', amount: 1.5, dir: 'out', details: ['Comision OP'] },
          ],
        },
      ],
    },
  ],
};

/** Test file 2: daily statements concatenated, each with the full summary block. */
export const DAILY: StatementFile = {
  name: 'daily-3-days',
  holder: HOLDER,
  statements: [
    {
      number: 21,
      from: '20/01/2026',
      to: '20/01/2026',
      opening: 100,
      days: [{ date: '20/01/2026', ops: [{ name: 'Plata la POS', amount: 12.4, dir: 'out', details: ['POS 19/01/2026 123 KAUFLAND 1234 SOME CITY RO 00000000'] }] }],
    },
    {
      number: 22,
      from: '21/01/2026',
      to: '21/01/2026',
      opening: 87.6,
      days: [{ date: '21/01/2026', ops: [{ name: 'Incasare P2P BTPay', amount: 50, dir: 'in', details: ['P2P BTPay;IONESCU DAN;'] }] }],
    },
    {
      number: 23,
      from: '22/01/2026',
      to: '22/01/2026',
      opening: 137.6,
      days: [
        {
          date: '22/01/2026',
          ops: [{ name: 'Plata la POS', amount: 7.6, dir: 'out', details: ['POS 21/01/2026 123 STARBUCKS 4 SOME CITY RO 00000000'] }],
        },
      ],
    },
  ],
};

/** Test file 3: an operation whose amount sits alone on the line above its name. */
export const AMOUNT_FIRST: StatementFile = {
  name: 'amount-before-description',
  holder: HOLDER,
  statements: [
    {
      number: 4,
      from: '01/02/2026',
      to: '28/02/2026',
      opening: 300,
      days: [
        {
          date: '03/02/2026',
          ops: [
            {
              name: 'Plata la POS non-BT cu card MASTERCARD',
              amount: 33.33,
              dir: 'out',
              amountFirst: true,
              details: ['EPOS 02/02/2026 000000000000006 TID:00000006 EXAMPLE BOOKSHOP SOME CITY RO 00000000'],
            },
          ],
        },
      ],
    },
  ],
};

/** Test file 4a: deposits A (open + mature), B (mature, no opening), C (open), D (cancel). */
export const DEPOSITS_1: StatementFile = {
  name: 'deposits-1',
  holder: HOLDER,
  statements: [
    {
      number: 5,
      from: '01/01/2026',
      to: '31/03/2026',
      opening: 10000,
      days: [
        { date: '05/01/2026', ops: [{ name: 'Constituire depozit', amount: 1000, dir: 'out', details: ['Pentru contul: DEPA0001'] }] },
        { date: '05/02/2026', ops: [{ name: 'Maturizare depozit', amount: 1040, dir: 'in', details: ['Pentru contul: DEPA0001'] }] },
        { date: '06/02/2026', ops: [{ name: 'Maturizare depozit', amount: 2050, dir: 'in', details: ['Pentru contul: DEPB0002'] }] },
        { date: '07/02/2026', ops: [{ name: 'Constituire depozit', amount: 3000, dir: 'out', details: ['Pentru contul: DEPC0003'] }] },
        { date: '08/02/2026', ops: [{ name: 'Desfiintare depozit', amount: 500, dir: 'in', details: ['Pentru contul: DEPD0004'] }] },
      ],
    },
  ],
};

/** Test file 4b: deposit C matures; its opening is known from file 4a's import. */
export const DEPOSITS_2: StatementFile = {
  name: 'deposits-2',
  holder: HOLDER,
  statements: [
    {
      number: 6,
      from: '01/04/2026',
      to: '30/04/2026',
      opening: 9590,
      days: [{ date: '07/04/2026', ops: [{ name: 'Maturizare depozit', amount: 3120, dir: 'in', details: ['Pentru contul: DEPC0003'] }] }],
    },
  ],
};

/** Test file 5: P2P and family money for holder POPESCU ION. */
export const P2P_FAMILY: StatementFile = {
  name: 'p2p-family',
  holder: HOLDER,
  statements: [
    {
      number: 7,
      from: '01/03/2026',
      to: '31/03/2026',
      opening: 200,
      days: [
        {
          date: '02/03/2026',
          ops: [
            { name: 'Incasare P2P BTPay', amount: 150, dir: 'in', details: ['Incasare P2P de la POPESCU MARIA;', 'P2P BTPay;POPESCU MARIA;'] },
            { name: 'Incasare P2P BTPay', amount: 60, dir: 'in', details: ['P2P BTPay;IONESCU DAN;'] },
            { name: 'Incasare P2P BTPay', amount: 300, dir: 'in', details: ['P2P BTPay;POPESCU ION;'] },
          ],
        },
        {
          date: '05/03/2026',
          ops: [
            { name: 'Incasare OP - canal electronic', amount: 3100, dir: 'in', details: ['Procesare borderou;EXAMPLE PAYROLL;'] },
            { name: 'Depunere numerar ATM', amount: 400, dir: 'in', details: ['ATM 05/03/2026 00000009 NORTH MALL'] },
          ],
        },
      ],
    },
  ],
};

export const ALL_FILES = [MONTHLY, DAILY, AMOUNT_FIRST, DEPOSITS_1, DEPOSITS_2, P2P_FAMILY];

/** Password of the encrypted copy of MONTHLY (made up, test-only). */
export const FIXTURE_PASSWORD = 'made-up-test-pass';
