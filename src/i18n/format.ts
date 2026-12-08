import { LANGUAGES, type Language } from './index';

export function formatMoney(cents: number, language: Language, currency = 'USD') {
  return new Intl.NumberFormat(LANGUAGES[language].locale, {
    style: 'currency',
    currency,
  }).format(cents / 100);
}

export function formatDate(date: string, language: Language) {
  return new Intl.DateTimeFormat(LANGUAGES[language].locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(`${date}T00:00:00`));
}

/** Value for the amount input, using the language's decimal separator. */
export function amountInputValue(cents: number, language: Language) {
  const value = (cents / 100).toFixed(2);
  return language === 'hu' ? value.replace('.', ',') : value;
}

/**
 * Parses a typed amount into cents. Both "." and "," are accepted as the
 * decimal separator; thousands separators are rejected.
 */
export function amountToCents(value: string) {
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
