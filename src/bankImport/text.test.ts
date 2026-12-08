import { describe, expect, it } from 'vitest';
import { AMT_RE, DATE_RE, btDate, btNum, btPlain, toCents } from './text';

describe('amount pattern and value (Step 1 helper)', () => {
  it.each([
    ['0.01', 0.01],
    ['10.00', 10],
    ['1,250.00', 1250],
    ['1.250,00', 1250],
    ['1 250.00', 1250],
    ['12,345,678.90', 12345678.9],
    ['-5.50', -5.5],
    ['999.99', 999.99],
  ])('reads %s as %d', (text, value) => {
    expect(AMT_RE.test(text)).toBe(true);
    expect(btNum(text)).toBeCloseTo(value, 2);
  });

  it.each(['10', '10.0', '10.000', '1250.00', '1,25.00', 'abc', '12.50 RON', '', '1,2345.00'])('rejects %j', (text) => {
    expect(AMT_RE.test(text)).toBe(false);
  });

  it('keeps cents exact when converting to integer cents', () => {
    expect(toCents(btNum('4,200.50'))).toBe(420050);
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents(19.99)).toBe(1999);
  });
});

describe('dates', () => {
  it('turns dd/mm/yyyy into yyyy-mm-dd', () => {
    expect(btDate('05/01/2026')).toBe('2026-01-05');
    expect(DATE_RE.test('31/12/2025')).toBe(true);
  });

  it.each(['5/1/2026', '2026-01-05', '05/01/26', 'RULAJ ZI', ''])('rejects %j', (text) => {
    expect(btDate(text)).toBeNull();
  });
});

describe('plain text', () => {
  it('removes Romanian accents and upper-cases', () => {
    expect(btPlain('Plată la Timișoara, țară')).toBe('PLATA LA TIMISOARA, TARA');
    expect(btPlain('încasare âĂ')).toBe('INCASARE AA');
  });

  it('treats null and undefined as empty', () => {
    expect(btPlain(null)).toBe('');
    expect(btPlain(undefined)).toBe('');
  });
});
