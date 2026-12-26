/*
 * World Atlas — Numbers and dates
 * What it does: Writes numbers, months and times the way the chosen language does.
 * Branch: main
 * Connects to: ./atlas.js, ./atlas-journey.js, ../shared/i18n.js
 */
import { appLanguage, t } from './i18n.js';

// "nu-latn" keeps the digits 0 to 9 in every language, so they look the same as on the map and in the sources.
const NUMBER_LOCALE = appLanguage === 'en' ? 'en-US' : `${appLanguage}-u-nu-latn`;
const DATE_LOCALE = appLanguage === 'en' ? 'en-GB' : NUMBER_LOCALE;
const YEAR = 2026;
const BIG_WEIGHT = 100_000;
const TWO_DECIMALS = { maximumFractionDigits: 2 };

// Places of these topics in the figures of a country.
const INCOME = 3;
const CARBON = 4;
const RECYCLING = 9;

export function formatNumber(amount, options = TWO_DECIMALS) {
  return new Intl.NumberFormat(NUMBER_LOCALE, options).format(amount);
}

export function formatFigure(amount, topic) {
  if (amount == null) return t('No data');
  if (topic === INCOME) return '$' + formatNumber(amount);
  if (topic === CARBON || topic === RECYCLING) return t('{amount} t', { amount: formatNumber(amount) });
  return formatNumber(amount) + '%';
}

/** The same figure for a small tile, where a big weight needs a short form like 1.2M t. */
export function shortFigure(amount, topic) {
  if (topic !== RECYCLING || amount == null || amount < BIG_WEIGHT) return formatFigure(amount, topic);
  return t('{amount} t', { amount: formatNumber(amount, { notation: 'compact', maximumFractionDigits: 1 }) });
}

/** Month 0 is January. */
export function monthName(month) {
  return new Intl.DateTimeFormat(DATE_LOCALE, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(YEAR, month));
}

export function worldTime(date) {
  const options = { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' };
  return new Intl.DateTimeFormat(DATE_LOCALE, options).format(date) + ' UTC';
}

export function sortByName(names) {
  const order = new Intl.Collator(NUMBER_LOCALE);
  return names.sort((first, second) => order.compare(t(first), t(second)));
}
