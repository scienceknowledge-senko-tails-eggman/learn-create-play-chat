/*
 * Explore — AI Guide parts
 * What it does: Small pieces that every tab of the AI Guide uses: prices, dates, difficulty, layer labels and lists.
 * Branch: main
 * Connects to: ./page-parts.js, ./ai-guide.js, ../shared/i18n.js
 */
import { appLanguage, t } from './i18n.js';
import { makeElement, makePicture } from './page-parts.js';

// "nu-latn" keeps the digits 0 to 9 in every language, so prices look the same as on the official pages.
const NUMBER_LOCALE = appLanguage === 'en' ? 'en-US' : `${appLanguage}-u-nu-latn`;
const DATE_LOCALE = appLanguage === 'en' ? 'en-GB' : NUMBER_LOCALE;
const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];

export function money(amount) {
  const digits = Number.isInteger(amount) ? 0 : 2;
  const options = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  return '$' + new Intl.NumberFormat(NUMBER_LOCALE, options).format(amount);
}

export function longDate(date) {
  return new Intl.DateTimeFormat(DATE_LOCALE, { dateStyle: 'long', timeZone: 'UTC' }).format(Date.parse(date));
}

/** Difficulty from 1 to 3, as filled dots and as a word. */
export function difficulty(level) {
  const label = makeElement('span', undefined, 'ai-difficulty');
  label.append(makePicture('●'.repeat(level) + '○'.repeat(DIFFICULTIES.length - level), 'ai-dots'), t(DIFFICULTIES[level - 1]));
  return label;
}

/** The coloured label of a layer. Its number and words say the same as its colour. */
export function layerLabel(layers, id) {
  const position = layers.findIndex((layer) => layer.id === id);
  const label = makeElement('span', `${position + 1}. ${t(layers[position].name)}`, 'ai-layer-label');
  label.dataset.layer = id;
  return label;
}

/** A list of names with their explanation. Empty explanations are left out. */
export function factList(facts) {
  const list = makeElement('dl', undefined, 'ai-facts');
  for (const [name, value] of facts) {
    if (!value) continue;
    const description = makeElement('dd');
    description.append(value);
    list.append(makeElement('dt', name), description);
  }
  return list;
}

export function outsideLink(address, words) {
  const link = makeElement('a', words, 'ai-link');
  link.href = address;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}
