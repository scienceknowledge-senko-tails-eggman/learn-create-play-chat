/*
 * Shared Core — Language & Translation Helper
 * What it does: Detects and stores the active UI language (7 languages),
 * sets text direction (LTR/RTL), and translates UI strings with t().
 * Branch: main (Shared core used by all 5 pillars)
 * Connects to: /i18n/*.json and every pillar page
 */

export const languages = {
  en: 'English', ar: 'العربية', es: 'Español', fr: 'Français',
  zh: '简体中文', hi: 'हिन्दी', pt: 'Português',
};

const key = 'one-step:app-language';
let saved;
try {
  saved = localStorage.getItem(key);
} catch {
  // The language can still be picked on the current page.
}
const requested = new URLSearchParams(location.search).get('lang');
export const appLanguage = Object.hasOwn(languages, requested) ? requested
  : Object.hasOwn(languages, saved) ? saved : 'en';
export const direction = (language) => language === 'ar' ? 'rtl' : 'ltr';
document.documentElement.lang = appLanguage === 'zh' ? 'zh-Hans' : appLanguage;
document.documentElement.dir = direction(appLanguage);

// An explicit language on a shared link takes precedence over the saved preference.
export function localizedLink(path) {
  const url = new URL(path, location.href);
  if (Object.hasOwn(languages, requested)) url.searchParams.set('lang', appLanguage);
  return url.href;
}

let translations = {};
if (appLanguage !== 'en') {
  try {
    const response = await fetch(new URL('./i18n/' + appLanguage + '.json?v=translations-4', import.meta.url));
    if (response.ok) translations = await response.json();
  } catch {
    // English is the fallback for an unavailable translation file.
  }
}

export function t(source, fields = {}) {
  return (translations[source] || source).replace(/\{([a-z]+)\}/gi, (match, name) => fields[name] ?? match);
}

export function localizeStatic(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let next = walker.nextNode(); next; next = walker.nextNode()) {
    if (next.parentElement.closest('script, style, textarea, [data-i18n-skip]')) continue;
    const original = next.nodeValue.trim();
    if (original && translations[original]) next.nodeValue = next.nodeValue.replace(original, t(original));
  }
  for (const node of root.querySelectorAll('[aria-label], [placeholder], [title]')) {
    for (const attribute of ['aria-label', 'placeholder', 'title']) {
      if (node.hasAttribute(attribute)) node.setAttribute(attribute, t(node.getAttribute(attribute)));
    }
  }
}

document.title = t(document.title);
localizeStatic(document.body);
// The smartwatch page has no scripts, so every language has its own page.
if (appLanguage !== 'en') {
  for (const link of document.querySelectorAll('a[href$="watch.html"]')) link.href = link.href.replace(/watch\.html$/, `watch-${appLanguage}.html`);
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
