/*
 * Learn Pillar — World Traditions & Religion Library
 * What it does: Lets visitors search, read, and compare respectful overviews
 * of world religious and philosophical traditions.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./religions.json, ./i18n.js
 */

import { appLanguage, t } from './i18n.js';

const byId = (id) => document.getElementById(id);
const search = byId('search-traditions');
const count = byId('tradition-count');
const list = byId('tradition-list');
const directory = byId('tradition-directory');
const reader = byId('tradition-reader');
const linkInput = byId('reading-link');
const readingStatus = byId('reading-status');
let traditions = [];

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function traditionHash(id) {
  return '#tradition-' + id;
}

function normalized(text) {
  return text.toLocaleLowerCase(appLanguage).normalize('NFKD')
    .replace(/\p{M}/gu, '').replace(/[’ʼ']/g, '');
}

function displayTraditions() {
  const query = normalized(search.value.trim()).split(/\s+/).filter(Boolean);
  const matches = traditions.filter(({ name, title, keywords }) => {
    const content = normalized([name, t(name), title, t(title), ...keywords].join(' '));
    return query.every((word) => content.includes(word));
  });
  list.replaceChildren(...matches.map((tradition) => {
    const item = element('li');
    const link = element('a', undefined, 'tradition-card');
    link.href = traditionHash(tradition.id);
    link.append(element('strong', t(tradition.name)), element('span', t(tradition.title)));
    item.append(link);
    return item;
  }));
  count.textContent = matches.length === 0 ? t('No traditions match your search.')
    : matches.length === 1 ? t('1 tradition found') : t('{n} traditions found', { n: matches.length });
}

const isStandaloneReligion = Boolean(byId('religion-main'));
const defaultTitle = document.title;

function showRoute(moveFocus = false) {
  const selected = traditions.find((record) => traditionHash(record.id) === location.hash);
  directory.hidden = Boolean(selected);
  reader.hidden = !selected;
  linkInput.hidden = true;
  readingStatus.textContent = '';
  if (!selected) {
    if (isStandaloneReligion) {
      document.title = t('Learn Create Play Chat · Religion library');
    } else if (document.title !== defaultTitle) {
      document.title = defaultTitle;
    }
    if (moveFocus && (isStandaloneReligion || location.hash === '#religion')) byId('religion-title')?.focus();
    return;
  }

  byId('tradition-name').textContent = t(selected.name);
  byId('tradition-overview').textContent = t(selected.overview);
  byId('passage-title').textContent = t(selected.title);
  const quote = byId('passage-quote');
  quote.textContent = selected.passage;
  quote.lang = selected.language;
  quote.cite = selected.sources[0].url;
  byId('passage-edition').textContent = t(selected.edition);
  byId('passage-note').textContent = t(selected.note);
  byId('tradition-sources').replaceChildren(...selected.sources.map(({ label, url }) => {
    const item = element('li');
    const link = element('a', t(label));
    link.href = url;
    item.append(link);
    return item;
  }));
  document.title = t(selected.name) + ' · Learn Create Play Chat';
  if (moveFocus) byId('tradition-name').focus();
}

byId('copy-reading').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    readingStatus.textContent = t('Reading link copied.');
  } catch {
    linkInput.value = location.href;
    linkInput.hidden = false;
    linkInput.focus();
    linkInput.select();
    readingStatus.textContent = t('The reading link is selected. Copy it to share.');
  }
});

search.addEventListener('input', displayTraditions);
window.addEventListener('hashchange', () => showRoute(true));
document.querySelector('.skip-link')?.addEventListener('click', (event) => {
  const target = byId('religion-main');
  if (!target) return;
  event.preventDefault();
  target.focus();
});

async function initialize() {
  try {
    const response = await fetch('./religions.json');
    if (!response.ok) throw new Error();
    traditions = await response.json();
    const sorter = new Intl.Collator(appLanguage);
    traditions.sort((left, right) => sorter.compare(t(left.name), t(right.name)));
    search.disabled = false;
    displayTraditions();
    showRoute();
  } catch {
    count.textContent = t('The religion library could not load. Refresh to try again.');
  }
}
await initialize();
