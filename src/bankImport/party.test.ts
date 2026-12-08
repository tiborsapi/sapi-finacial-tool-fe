import { describe, expect, it } from 'vitest';
import { btParty, cleanName, extractNote, titleCase } from './party';

const out = (detail: string, type = 'Plata la POS') => btParty({ detail, type, dir: 'out' });
const inn = (detail: string, type = 'Incasare OP') => btParty({ detail, type, dir: 'in' });

describe('Step 5: the doc examples', () => {
  it.each([
    ['EPOS 02/01/2026 123 TID:00001234 EXAMPLE SHOP CITY RO 00000000 valoare tranzactie: 10.00 RON', 'Example Shop City'],
    ['EPOS 02/01/2026 123 TID: Example Food  City RO 00000000 valoare tranzactie: 10.00 RON', 'Example Food City'],
    ['POS 05/01/2026 123 AB12CD EXAMPLE PLACE S R L SOME STREET CITY ROM 00000000 RRN: 123', 'Example Place Some Street City'],
  ])('%s → %s', (detail, name) => {
    expect(out(detail).who).toBe(name);
  });

  it('reads the company before an IBAN and the /ROC/ note', () => {
    expect(inn('/ROC/factura 12;EXAMPLE COMPANY SRL;RO00BANK0000000000000000;BANKROBU;')).toEqual({ who: 'Example Company', note: 'factura 12' });
  });

  it('reads the last ;NAME; segment of a P2P transfer', () => {
    expect(inn('Incasare P2P; POPESCU MARIA;', 'Incasare P2P BTPay').who).toBe('Popescu Maria');
  });
});

describe('Step 5: rules in order', () => {
  it('rule 1 wins over rule 2 when there is a TID', () => {
    expect(out('EPOS 02/01/2026 1 TID:9 SHOP A;OTHER NAME;RO00BANK0000000000000000;').who).toBe('Shop A');
  });

  it('rule 3 skips segments about fees and currencies', () => {
    expect(inn('P2P;POPESCU MARIA;comision tranzactie;RON 5;').who).toBe('Popescu Maria');
  });

  it('rule 3 is not used for card lines (POS/EPOS)', () => {
    expect(out('POS 05/01/2026 123 SHOP ONE;comision;').who).toBe('Shop One');
  });

  it('rule 4 removes a leading code that contains a digit', () => {
    expect(out('POS 05/01/2026 123 AB12CD CORNER BAKERY RRN: 5').who).toBe('Corner Bakery');
  });
});

describe('Step 5: cash', () => {
  it('names an ATM withdrawal with its place', () => {
    expect(out('ATM 10/01/2026 00000003 CENTRAL SQUARE valoare tranzactie: 200.00 RON', 'Retragere de numerar de la ATM')).toEqual({ who: 'Cash withdrawal · Central Square', note: '' });
  });

  it('names a cash deposit', () => {
    expect(inn('ATM 05/03/2026 00000009 NORTH MALL', 'Depunere numerar ATM').who).toBe('Cash deposit · North Mall');
  });

  it('works without a place', () => {
    expect(inn('', 'Depunere numerar').who).toBe('Cash deposit');
  });
});

describe('Step 5: cleaning and fallbacks', () => {
  it.each([
    ['TID: SHOP', 'SHOP'],
    ['SHOP RRN:123 more', 'SHOP'],
    ['SHOP CITY RO 00000000 rest', 'SHOP CITY'],
    ['EXAMPLE S.R.L. CITY', 'EXAMPLE CITY'],
    ['EXAMPLE SRL', 'EXAMPLE'],
    ['EXAMPLE C.I.F. 123456', 'EXAMPLE'],
    ['EXAMPLE 1234567', 'EXAMPLE'],
    ['EXAMPLE CITY RO', 'EXAMPLE CITY'],
    ['A   B', 'A B'],
  ])('cleans %j to %j', (raw, clean) => {
    expect(cleanName(raw)).toBe(clean);
  });

  it('writes the name in title case and cuts it to 80 characters', () => {
    expect(titleCase('NETFLIX.COM ex-ample')).toBe('Netflix.Com Ex-Ample');
    expect(out(`TID:1 ${'A'.repeat(100)}`).who).toHaveLength(80);
  });

  it('falls back to the operation name, then to Money in / Money out', () => {
    expect(out('Comision pachet', 'Pachet IZI').who).toBe('Pachet IZI');
    // the reference implementation title-cases this fallback
    expect(btParty({ detail: '', type: '', dir: 'in' }).who).toBe('Money In');
    expect(btParty({ detail: '', type: '', dir: 'out' }).who).toBe('Money Out');
  });

  it('removes /RFB/ parts from the note and cuts it to 80 characters', () => {
    expect(extractNote('/ROC/plata 7 //RFB/X1 ;x')).toBe('plata 7');
    expect(extractNote('/ROC/a/RFB/Y;')).toBe('a');
    expect(extractNote('no note')).toBe('');
    expect(inn(`/ROC/${'n'.repeat(100)};NAME ONE;RO00BANK0000000000000000;`).note).toHaveLength(80);
  });
});
