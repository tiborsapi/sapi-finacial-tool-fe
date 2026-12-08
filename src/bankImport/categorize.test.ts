import { describe, expect, it } from 'vitest';
import { BANK_CATEGORIES, BT_RULES_IN, BT_RULES_OUT, btGuess, btKey, categoriesFor, exKey, findCategory, SKIP } from './categorize';
import type { Direction } from './parse';

const guess = (dir: Direction, type: string, who = '', note = '', holder: string | null = null, learned = {}) =>
  btGuess({ dir, type }, who, note, btKey({ dir, type }, who), holder, learned);

describe('category catalog', () => {
  it('maps every category to an app category of the right kind', () => {
    const appOut = ['Rent', 'Food', 'Transport', 'Utilities', 'Health', 'Other'];
    const appIn = ['Salary', 'Freelance', 'Investments', 'Business', 'Other'];
    for (const c of BANK_CATEGORIES) expect(c.dir === 'out' ? appOut : appIn).toContain(c.app);
  });

  it('has an entry for every category a rule can produce', () => {
    for (const [cat] of BT_RULES_OUT) if (cat !== SKIP) expect(findCategory('out', cat)).toBeDefined();
    for (const [cat] of BT_RULES_IN) if (cat !== SKIP) expect(findCategory('in', cat)).toBeDefined();
  });

  it('splits the lists by direction', () => {
    expect(categoriesFor('out')).toHaveLength(17);
    expect(categoriesFor('in')).toHaveLength(7);
  });
});

describe('Step 6: rules for money out', () => {
  it.each([
    ['Transfer intern - canal electronic', '', SKIP],
    ['Schimb valutar', '', SKIP],
    ['Pachet IZI', 'Pachet IZI', 'fees'],
    ['Comision plata OP', '', 'fees'],
    ['Retragere de numerar de la ATM', 'Cash withdrawal · X', 'cash'],
    ['Plata la POS', 'Petrom Station', 'fuel'],
    ['Plata la POS', 'Hostinger', 'work'],
    ['Plata la POS', 'Spotify', 'subs'],
    ['Plata la POS', 'Glovo', 'eating'],
    ['Plata la POS', 'Kaufland', 'groceries'],
    ['Plata la POS', 'Bolt', 'transport'],
    ['Plata la POS', 'Orange', 'bills'],
    ['Plata la POS', 'Ikea', 'home'],
    ['Plata la POS', 'Catena', 'health'],
    ['Plata la POS', 'Booking.Com', 'travel'],
    ['Plata la POS', 'Cinema City', 'fun'],
    ['Plata la POS', 'Carturesti', 'education'],
    ['Plata la POS', 'Florarie', 'gifts'],
    ['Plata la POS', 'Emag', 'shopping'],
    ['Plata la POS', 'Unknown Place', 'other'],
  ])('%s / %s → %s', (type, who, cat) => {
    expect(guess('out', type, who).cat).toBe(cat);
  });

  it('pitfall: "comision tranzactie 0.00" is never read as a bank fee (the detail text is not matched)', () => {
    expect(guess('out', 'Plata la POS non-BT cu card MASTERCARD', 'Corner Place').cat).toBe('other');
  });

  it('pitfall: a Market Street address is not groceries; subscriptions come first', () => {
    expect(guess('out', 'Plata la POS', 'Example Software 100 Market Street').cat).toBe('other');
    expect(guess('out', 'Plata la POS', 'Netflix.Com 100 Market Street').cat).toBe('subs');
    expect(guess('out', 'Plata la POS', 'Market Central').cat).toBe('groceries');
  });

  it('pitfall: a delivery from Timișoara stays Eating out; TIM excludes Timis/Timisoara', () => {
    expect(guess('out', 'Plata la POS', 'Glovo Timișoara').cat).toBe('eating');
    expect(guess('out', 'Plata la POS', 'Something Timisoara').cat).toBe('other');
    expect(guess('out', 'Plata la POS', 'Tim Shop').cat).toBe('groceries');
  });

  it('named places beat general words (a cafe counted as Fun, a clothing chain with a food word)', () => {
    expect(guess('out', 'Plata la POS', 'Meron Cafe').cat).toBe('fun');
    expect(guess('out', 'Plata la POS', 'New Yorker Food Court').cat).toBe('shopping');
  });

  it('matches the note too (but not for fees, cash and own transfers)', () => {
    expect(guess('out', 'Plata OP', 'Example Landlord', 'chirie februarie').cat).toBe('home');
    expect(guess('out', 'Plata OP', 'Example', 'comision').cat).toBe('other');
  });
});

describe('Step 6: rules for money in', () => {
  it.each([
    ['Transfer intre conturi', 'X', SKIP],
    ['Depunere numerar ATM', 'Cash deposit', 'lesson'],
    ['Incasare OP', 'Example Company', 'other'],
    ['Incasare OP Procesare borderou', 'Example Payroll', 'salary'],
    ['Restituire', 'Shop', 'refund'],
    ['Dobanda creditoare', 'BT', 'invest'],
    ['Incasare OP', 'Stripe Payments', 'freelance'],
    ['Incasare OP', 'X', 'other'],
  ])('%s / %s → %s', (type, who, cat) => {
    expect(guess('in', type, who).cat).toBe(cat);
  });

  it('reads gifts from the note', () => {
    expect(guess('in', 'Incasare P2P', 'Someone', 'la multi ani').cat).toBe('gift');
  });

  it('a rule for money out never applies to money in', () => {
    expect(guess('in', 'Incasare OP', 'Kaufland').cat).toBe('other');
  });
});

describe('Step 6/7: own money and family (holder POPESCU ION)', () => {
  const holder = 'POPESCU ION';
  it('the holder as payer is own money: Don\'t import', () => {
    expect(guess('in', 'Incasare P2P BTPay', 'Popescu Ion', '', holder)).toEqual({ cat: SKIP, how: 'own' });
    expect(guess('in', 'Incasare P2P BTPay', 'Ion Popescu', '', holder)).toEqual({ cat: SKIP, how: 'own' });
  });

  it('someone with the holder\'s surname is Side & family money', () => {
    expect(guess('in', 'Incasare P2P BTPay', 'Popescu Maria', '', holder)).toEqual({ cat: 'lesson', how: 'family' });
  });

  it('others land in Other until labelled', () => {
    expect(guess('in', 'Incasare P2P BTPay', 'Ionescu Dan', '', holder)).toEqual({ cat: 'other', how: 'none' });
  });

  it('own-account transfers keep their rule even with the holder name', () => {
    expect(guess('in', 'Transfer intern', 'Popescu Ion', '', holder).how).toBe('rule');
  });

  it('a one-word holder never marks payments as own money', () => {
    expect(guess('in', 'Incasare', 'Popescu', '', 'POPESCU').cat).toBe('lesson');
  });

  it('money out is never treated as family', () => {
    expect(guess('out', 'Plata P2P', 'Popescu Maria', '', holder).cat).toBe('other');
  });
});

describe('Step 6: remembered choices', () => {
  it('builds the exact key from direction and plain-text name', () => {
    expect(exKey('in', 'Popescu  Mária')).toBe('in=POPESCU MARIA');
  });

  it('builds the loose key from the first two meaningful words', () => {
    expect(btKey({ dir: 'out', type: 'Plata' }, 'SC Example Shop SRL Cluj')).toBe('out:EXAMPLE SHOP');
    expect(btKey({ dir: 'out', type: 'Pachet IZI' }, '')).toBe('out:PACHET IZI');
  });

  it('an exact remembered choice wins over every rule', () => {
    expect(guess('out', 'Plata la POS', 'Kaufland', '', null, { 'out=KAUFLAND': 'fun' })).toEqual({ cat: 'fun', how: 'learned' });
  });

  it('the loose key is used when there is no exact one', () => {
    expect(guess('in', 'Incasare P2P', 'Ionescu Dan Mihai', '', 'POPESCU ION', { 'in:IONESCU DAN': 'gift' }).cat).toBe('gift');
  });

  it('a remembered choice beats the holder checks', () => {
    expect(guess('in', 'Incasare P2P', 'Popescu Maria', '', 'POPESCU ION', { 'in=POPESCU MARIA': 'gift' }).cat).toBe('gift');
  });
});
