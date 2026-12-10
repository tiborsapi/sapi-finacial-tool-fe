import i18n from 'i18next';
import LanguageDetector from 'i18next-browser-languagedetector';
import { initReactI18next } from 'react-i18next';
import { en, type Messages } from './en';
import { hu } from './hu';

/**
 * Supported languages. To add one: create its dictionary typed as `Messages`
 * and add an entry here.
 */
export const LANGUAGES = {
  en: { name: 'English', locale: 'en-US', messages: en },
  hu: { name: 'Magyar', locale: 'hu-HU', messages: hu },
} as const;

export type Language = keyof typeof LANGUAGES;

export const LANGUAGE_STORAGE_KEY = 'finwell.language';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: { translation: Messages };
  }
}

export function currentLanguage(): Language {
  return i18n.resolvedLanguage === 'hu' ? 'hu' : 'en';
}

function updateDocument() {
  document.documentElement.lang = currentLanguage();
  document.title = i18n.t('app.title');
}

i18n.on('languageChanged', updateDocument);

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: Object.fromEntries(
      Object.entries(LANGUAGES).map(([code, { messages }]) => [code, { translation: messages }]),
    ),
    supportedLngs: Object.keys(LANGUAGES),
    // Treat regional variants such as "hu-HU" as "hu".
    nonExplicitSupportedLngs: true,
    load: 'languageOnly',
    fallbackLng: 'en',
    // Dictionaries are bundled, so initialise before the first render.
    initAsync: false,
    detection: {
      order: ['localStorage', 'navigator'],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ['localStorage'],
    },
    // React already escapes rendered text.
    interpolation: { escapeValue: false },
  });

export default i18n;
