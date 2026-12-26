/*
 * Shared Core — Language & Translation Helper
 * What it does: Follows the device language or the person's choice (7 languages),
 * sets text direction (LTR/RTL), and translates UI strings with t().
 * Branch: main
 * Connects to: ./language-choice.js, ./boot-appearance.js, /i18n/*.json, /i18n/atlas/*.json, /i18n/ai/*.json and every page
 */

import { chooseLanguage, languages } from './language-choice.js';

const key = 'one-step:app-language';
let saved;
try {
  saved = localStorage.getItem(key);
} catch {
  // The language can still be picked on the current page.
}
const requested = new URLSearchParams(location.search).get('lang');
export const appLanguage = chooseLanguage({
  linkLanguage: requested, savedLanguage: saved, deviceLanguages: navigator.languages,
});
export const direction = (language) => language === 'ar' ? 'rtl' : 'ltr';
document.documentElement.lang = appLanguage === 'zh' ? 'zh-Hans' : appLanguage;
document.documentElement.dir = direction(appLanguage);

// An explicit language on a shared link takes precedence over the saved preference.
export function localizedLink(path) {
  const url = new URL(path, location.href);
  if (Object.hasOwn(languages, requested)) url.searchParams.set('lang', appLanguage);
  return url.href;
}

// A changed number makes browsers fetch the word lists again. boot-appearance.js uses the same one.
const LIST_VERSION = '?v=translations-16';
const wordListAddress = (folder) => new URL('./i18n/' + folder + appLanguage + '.json' + LIST_VERSION, import.meta.url).href;

let translations = {};
if (appLanguage !== 'en') {
  try {
    // The World Atlas has its own, smaller word list: <html data-words="atlas/">.
    const wordList = document.documentElement.dataset.words || '';
    const href = wordListAddress(wordList);
    // boot-appearance.js has already started this download at the top of the page.
    const early = window.lcpcEarlyTranslation;
    const response = await (early?.address === href ? early.download : fetch(href));
    if (response.ok) translations = await response.json();
  } catch {
    // English is the fallback for an unavailable translation file.
  }
}

/** Adds the words of one big page, like 'ai/', so other pages do not have to download them. */
export async function addWords(folder) {
  if (appLanguage === 'en') return;
  const response = await fetch(wordListAddress(folder)).catch(() => null);
  if (response?.ok) translations = { ...translations, ...await response.json() };
}

export function t(source, fields = {}) {
  return (translations[source] || source).replace(/\{([a-z]+)\}/gi, (match, name) => fields[name] ?? match);
}

export function localizeStatic(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let next = walker.nextNode(); next; next = walker.nextNode()) {
    if (next.parentElement?.closest('script, style, textarea, [data-i18n-skip]')) continue;
    const original = next.nodeValue.trim();
    if (original && translations[original]) next.nodeValue = next.nodeValue.replace(original, t(original));
  }
  for (const node of root.querySelectorAll('[aria-label], [placeholder], [title]')) {
    for (const attribute of ['aria-label', 'placeholder', 'title']) {
      if (node.hasAttribute(attribute)) node.setAttribute(attribute, t(node.getAttribute(attribute)));
    }
  }
}

// A title like "Life in Play · Town Square" can also be translated part by part.
document.title = translations[document.title] || document.title.split(' · ').map((part) => t(part)).join(' · ');
localizeStatic(document.body);
// The smartwatch page has no scripts, so every language has its own page.
if (appLanguage !== 'en') {
  for (const link of document.querySelectorAll('a[href$="watch.html"]')) {
    // Only the page name changes, so the link can never lead to another website.
    link.pathname = link.pathname.replace(/watch\.html$/, `watch-${appLanguage}.html`);
  }
}

const picker = document.createElement('select');
picker.className = 'language-picker';
picker.setAttribute('aria-label', t('App language'));
for (const [code, name] of Object.entries(languages)) {
  const option = new Option(name, code, false, code === appLanguage);
  option.lang = code === 'zh' ? 'zh-Hans' : code;
  option.dir = direction(code);
  picker.append(option);
}
const headerTools = document.querySelector('[data-header-tools]') || document.querySelector('.site-header nav');
headerTools?.append(picker);
picker.addEventListener('change', () => {
  const url = new URL(location.href);
  try {
    localStorage.setItem(key, picker.value);
    url.searchParams.delete('lang');
  } catch {
    url.searchParams.set('lang', picker.value);
  }
  if (url.href === location.href) location.reload();
  else location.assign(url.href);
});
