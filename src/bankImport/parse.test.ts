import { describe, expect, it } from 'vitest';
import { btParse } from './parse';
import { at, creditCell, dateCell, debitCell, descCell, header, lines } from './fixtures/lines';
import { AMOUNT_FIRST, DAILY, MONTHLY, toLines, type StatementFile } from './fixtures/statements';

const opening = (amount: string) => ['SOLD ANTERIOR', creditCell(amount)];

describe('Step 2: Debit and Credit columns', () => {
  it('reads money out from the Debit column and money in from the Credit column', () => {
    const { txs, chk } = btParse(
      lines(
        header(),
        [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')],
        ['REF: R1'],
        [descCell('Incasare OP'), creditCell('20.00')],
        ['REF: R2'],
      ),
    );
    expect(chk.cols).toBe(true);
    expect(txs.map((t) => [t.dir, t.amount])).toEqual([
      ['out', 10],
      ['in', 20],
    ]);
  });

  it('never reads a number inside the description as an amount', () => {
    const { txs } = btParse(
      lines(
        header(),
        [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')],
        [descCell('valoare tranzactie:'), at(200, '99.00'), at(240, 'EUR')],
        ['REF: R1'],
      ),
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].amount).toBe(10);
    expect(txs[0].detail).toBe('valoare tranzactie: 99.00 EUR');
  });

  it('re-measures the columns when the header appears again with another layout', () => {
    const moved = [at(40, 'Data'), at(95, 'Descriere'), at(500, 'Debit'), at(600, 'Credit')];
    const { txs } = btParse(
      lines(
        header(),
        [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')],
        ['REF: R1'],
        moved,
        [descCell('Plata la POS'), at(500, '30.00')], // right edge on the moved Debit column
        ['REF: R2'],
      ),
    );
    expect(txs.map((t) => t.dir)).toEqual(['out', 'out']);
  });
});

describe('Step 3: walking the lines', () => {
  it('reads the holder from the first "<name> Client:" line, ignoring bank lines', () => {
    const { chk } = btParse(
      lines([at(40, 'BANCA TRANSILVANIA'), at(330, 'Client: X')], [at(40, 'POPESCU ION'), at(330, 'Client: CT00000')], [at(40, 'OTHER NAME'), at(330, 'Client: CT1')]),
    );
    expect(chk.holder).toBe('POPESCU ION');
  });

  it('records each statement period', () => {
    const { chk } = btParse(lines([at(40, 'EXTRAS CONT Numarul: 7 din 01/01/2026 - 31/01/2026')]));
    expect(chk.period).toEqual([['2026-01-01', '2026-01-31']]);
  });

  it('closes a transaction on its REF line, keeps the reference and drops amount-less text after it', () => {
    const { txs } = btParse(
      lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], ['EPOS 03/01/2026 1 TID:1 SHOP'], ['REF: 000AAAA000000001'], ['stray text']),
    );
    // the stray line after REF starts a new transaction that never gets an amount, so it is dropped
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ ref: '000AAAA000000001', detail: 'EPOS 03/01/2026 1 TID:1 SHOP' });
  });

  it('keeps the text in front of a trailing REF as detail (REF. variant too)', () => {
    const { txs } = btParse(lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], ['RRN:1 comision 0.00 REF. ABC123']));
    expect(txs[0]).toMatchObject({ ref: 'ABC123', detail: 'RRN:1 comision 0.00' });
  });

  it('pitfall: a detail line starting with an operation word does not split the transaction', () => {
    const { txs } = btParse(
      lines(header(), [dateCell('02/03/2026'), descCell('Incasare P2P BTPay'), creditCell('150.00')], ['Incasare P2P de la POPESCU MARIA;'], ['P2P BTPay;POPESCU MARIA;'], ['REF: R1']),
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].detail).toBe('Incasare P2P de la POPESCU MARIA; P2P BTPay;POPESCU MARIA;');
  });

  it('starts a new transaction when an operation line with an amount follows one without REF', () => {
    const { txs } = btParse(
      lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], ['SHOP ONE'], [descCell('Plata la POS'), debitCell('20.00')], ['SHOP TWO']),
    );
    expect(txs.map((t) => [t.amount, t.detail])).toEqual([
      [10, 'SHOP ONE'],
      [20, 'SHOP TWO'],
    ]);
  });

  it('reads an amount that comes first, alone on the line above the operation name', () => {
    const { txs } = btParse(lines(header(), [dateCell('03/02/2026'), debitCell('33.33')], ['Plata la POS'], ['EPOS 02/02/2026 6 TID:6 BOOKS'], ['REF: R1']));
    expect(txs).toEqual([{ date: '2026-02-03', type: 'Plata la POS', detail: 'EPOS 02/02/2026 6 TID:6 BOOKS', amount: 33.33, dir: 'out', ref: 'R1' }]);
  });

  it('uses the first detail line as the name when there is no operation name', () => {
    const { txs } = btParse(lines(header(), [dateCell('03/02/2026'), debitCell('5.00')], ['note REF: R9']));
    // the amount came first and the next line already closes it: its text becomes the name
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ type: 'note', detail: '', ref: 'R9' });
  });

  it('drops a transaction without any name and counts it as unreadable', () => {
    const { txs, chk } = btParse(lines(header(), [dateCell('03/02/2026'), debitCell('5.00')], ['REF: R9']));
    expect(txs).toHaveLength(0);
    expect(chk.nameless).toBe(1);
  });

  it('drops text that never got an amount', () => {
    const { txs } = btParse(lines(header(), [dateCell('03/02/2026'), descCell('Plata la POS')], ['REF: R1']));
    expect(txs).toHaveLength(0);
  });

  it('continues a transaction across page furniture and a repeated header', () => {
    const { txs } = btParse(
      lines(
        header(),
        [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')],
        ['EPOS 03/01/2026 1 TID:1 EXAMPLE SHOP'],
        [at(40, 'BANCA TRANSILVANIA'), at(470, 'Pagina 2')],
        [at(40, 'Info clienti: 0800')],
        header(),
        ['SOME CITY RO 00000000'],
        ['REF: R1'],
      ),
    );
    expect(txs).toHaveLength(1);
    expect(txs[0].detail).toBe('EPOS 03/01/2026 1 TID:1 EXAMPLE SHOP SOME CITY RO 00000000');
  });

  it('sets the date from a date alone on its line', () => {
    const { txs } = btParse(lines(header(), [dateCell('07/01/2026')], [descCell('Plata la POS'), debitCell('1.00')], ['REF: R1']));
    expect(txs[0].date).toBe('2026-01-07');
  });

  it('ignores a transaction with no date yet', () => {
    const { txs } = btParse(lines(header(), [descCell('Plata la POS'), debitCell('1.00')], ['REF: R1']));
    expect(txs).toHaveLength(0);
  });

  it('pitfall: the balance alone under TOTAL DISPONIBIL is never a transaction', () => {
    const { txs, chk } = btParse(
      lines(
        header(),
        opening('100.00'),
        [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')],
        ['REF: R1'],
        [dateCell('05/01/2026'), descCell('RULAJ ZI'), debitCell('10.00'), creditCell('0.00')],
        ['SOLD FINAL ZI', creditCell('90.00')],
        ['TOTAL DISPONIBIL'],
        [creditCell('90.00')],
        ['din care', creditCell('90.00')],
        ['Fonduri proprii', creditCell('90.00')],
      ),
    );
    expect(txs).toHaveLength(1);
    // only the lone amount counts as ignored; "din care" and "Fonduri proprii" are summary lines
    expect(chk.ignored).toBe(1);
    expect(chk.bad).toEqual([]);
  });

  it('pitfall: concatenated daily statements are reopened by SOLD ANTERIOR', () => {
    const { txs, chk } = btParse(toLines(DAILY));
    expect(txs.map((t) => t.amount)).toEqual([12.4, 50, 7.6]);
    expect(chk).toMatchObject({ days: 3, bad: [], bal: 3, balBad: 0 });
    expect(chk.ignored).toBeGreaterThan(0);
  });

  it('skips empty lines', () => {
    const { txs } = btParse(lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], [at(95, ' ')], ['REF: R1']));
    expect(txs[0].detail).toBe('');
  });
});

describe('Step 3 fallback: no Debit/Credit header', () => {
  it('takes the amount at the end of the operation line and guesses the direction from the wording', () => {
    const { txs, chk } = btParse(
      lines(
        [dateCell('05/01/2026'), descCell('Plata la POS 10.00')],
        ['REF: R1'],
        [descCell('Incasare OP 1,250.00')],
        ['REF: R2'],
        [descCell('Dobanda creditoare 0.40')],
        ['REF: R3'],
        [descCell('Shop name 5.00')], // not an operation word: no amount, dropped
        ['REF: R4'],
      ),
    );
    expect(chk.cols).toBe(false);
    expect(txs.map((t) => [t.type, t.amount, t.dir])).toEqual([
      ['Plata la POS', 10, 'out'],
      ['Incasare OP', 1250, 'in'],
      ['Dobanda creditoare', 0.4, 'in'],
    ]);
  });
});

describe('Step 4: verification against the bank totals', () => {
  it('every day of the three-month statement matches', () => {
    const { txs, chk } = btParse(toLines(MONTHLY));
    expect(txs).toHaveLength(12);
    expect(chk).toMatchObject({ days: 6, bad: [], bal: 6, balBad: 0, holder: 'POPESCU ION', cols: true });
    expect(chk.period).toHaveLength(3);
  });

  it('reports a day whose transactions do not add up to RULAJ ZI', () => {
    const file: StatementFile = {
      ...AMOUNT_FIRST,
      statements: [{ ...AMOUNT_FIRST.statements[0], days: [{ ...AMOUNT_FIRST.statements[0].days[0], printedTotals: { d: 40, c: 0 } }] }],
    };
    const { chk } = btParse(toLines(file));
    expect(chk.days).toBe(1);
    expect(chk.bad).toEqual([{ date: '2026-02-03', want: [40, 0], got: [33.33, 0] }]);
  });

  it('accepts a difference below half a ban, rejects one of 0.005 or more', () => {
    const day = (d: string) =>
      btParse(lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], ['REF: R1'], [dateCell('05/01/2026'), descCell('RULAJ ZI'), debitCell(d), creditCell('0.00')])).chk.bad;
    expect(day('10.00')).toEqual([]);
    expect(day('10.01')).toHaveLength(1);
  });

  it('counts a missing RULAJ ZI amount as zero', () => {
    const { chk } = btParse(
      lines(header(), [dateCell('05/01/2026'), descCell('Incasare OP'), creditCell('7.00')], ['REF: R1'], [dateCell('05/01/2026'), descCell('RULAJ ZI'), creditCell('7.00')]),
    );
    expect(chk).toMatchObject({ days: 1, bad: [] });
  });

  it('reports a running-balance mismatch on SOLD FINAL ZI', () => {
    const file: StatementFile = {
      ...AMOUNT_FIRST,
      statements: [{ ...AMOUNT_FIRST.statements[0], days: [{ ...AMOUNT_FIRST.statements[0].days[0], printedBalance: 999 }] }],
    };
    const { chk } = btParse(toLines(file));
    expect(chk).toMatchObject({ bal: 1, balBad: 1, bad: [] });
  });

  it('reports money read after the last RULAJ ZI as an orphan mismatch', () => {
    const { chk } = btParse(lines(header(), [dateCell('05/01/2026'), descCell('Plata la POS'), debitCell('10.00')], ['REF: R1']));
    expect(chk.bad).toEqual([{ date: '2026-01-05', want: [0, 0], got: [10, 0] }]);
  });
});
