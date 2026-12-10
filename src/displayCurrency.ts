import { CURRENCIES, type CurrencyCode } from './incomeApi';

export const DISPLAY_CURRENCY_STORAGE_KEY = 'finwell.displayCurrency';

// Storage can be unavailable (private mode, test runtimes); fall back to USD.
export function loadDisplayCurrency(): CurrencyCode {
  try {
    const stored = window.localStorage.getItem(DISPLAY_CURRENCY_STORAGE_KEY);
    return CURRENCIES.find((code) => code === stored) ?? 'USD';
  } catch {
    return 'USD';
  }
}

export function saveDisplayCurrency(currency: CurrencyCode) {
  try {
    window.localStorage.setItem(DISPLAY_CURRENCY_STORAGE_KEY, currency);
  } catch {
    // The choice still applies until the page is closed.
  }
}
