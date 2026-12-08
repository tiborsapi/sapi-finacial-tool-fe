import { describe, expect, it } from 'vitest';
import { addDays, amountToCents, centsToAmount, formatDate, formatMoney } from './format';

describe('amountToCents', () => {
  it.each([
    ['1', 100],
    ['1.5', 150],
    ['1.05', 105],
    [' 4200.50 ', 420050],
    ['0.01', 1],
  ])('parses %j as %i cents', (input, cents) => {
    expect(amountToCents(input)).toBe(cents);
  });

  it.each(['', '0', '0.00', '-1', '1.234', '1,50', 'abc', '1e3', '99999999999999999'])(
    'rejects %j',
    (input) => {
      expect(amountToCents(input)).toBeNull();
    },
  );
});

describe('money formatting', () => {
  it('formats cents as US dollars', () => {
    expect(formatMoney(150000)).toBe('$1,500.00');
    expect(formatMoney(5)).toBe('$0.05');
  });

  it('turns cents back into an editable amount', () => {
    expect(centsToAmount(150000)).toBe('1500.00');
    expect(amountToCents(centsToAmount(12345))).toBe(12345);
  });
});

describe('date helpers', () => {
  it('formats a calendar date without shifting it by the time zone', () => {
    expect(formatDate('2026-01-01')).toBe('Jan 1, 2026');
  });

  it.each([
    ['2026-12-06', 14, '2026-12-20'],
    ['2026-12-25', 14, '2027-01-08'],
    ['2028-02-28', 1, '2028-02-29'],
    ['2026-03-01', -1, '2026-02-28'],
  ])('adds days to %s (%i → %s)', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });
});
