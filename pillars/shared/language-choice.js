/*
 * What it does: Lists the site's languages and picks one: the link's, then the person's choice, then the device's.
 * Branch: main
 * Connects to: ./i18n.js, tests/language-choice.test.mjs
 */
export const languages = {
  en: 'English', ar: 'العربية', es: 'Español', fr: 'Français',
  zh: '简体中文', hi: 'हिन्दी', pt: 'Português',
};

const isKnown = (language) => Object.hasOwn(languages, language);

/** Devices add a country, like "pt-BR", so only the first part counts. Unknown languages fall back to English. */
export function chooseLanguage({ linkLanguage, savedLanguage, deviceLanguages = [] }) {
  const device = deviceLanguages.map((name) => name.toLowerCase().split('-')[0]);
  return [linkLanguage, savedLanguage, ...device].find((language) => language && isKnown(language)) || 'en';
}
