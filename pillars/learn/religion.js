/*
 * Learn Pillar — World traditions
 * What it does: Lets people browse traditions, visit one step by step, and earn a stamp for each visit.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./religions.json, ./religion-activities.js, ./learning-record.js
 */
import { appLanguage, t } from './i18n.js';
import { deviceStorage, makeLearningRecord } from './learning-record.js';
import { showFinish } from './learning-games.js';
import { choiceRow, makeButton, makeElement, makePicture, moveFocusTo } from './page-parts.js';
import {
  festivalMonths, passageQuote, showFestivalYear, showMixedQuiz, showSharedIdeas, showTraditionMatch, showTraditionQuiz, wordTiles,
} from './religion-activities.js';

const VISIT_STEPS = [
  { id: 'glance', picture: '🔎', name: 'At a glance' },
  { id: 'beliefs', picture: '💭', name: 'Beliefs and life' },
  { id: 'story', picture: '📖', name: 'A story' },
  { id: 'festivals', picture: '🎉', name: 'Festivals' },
  { id: 'words', picture: '🗣️', name: 'Words' },
  { id: 'read', picture: '📜', name: 'Read' },
  { id: 'quiz', picture: '⭐', name: 'Quiz' },
];
const STAMP_STEP = 'quiz';
const GLANCE_ROWS = [['began', '🕰️', 'When it began'], ['place', '📍', 'Where it began'], ['text', '📚', 'Texts and teachings'], ['worship', '🏛️', 'Where people gather or pray'], ['people', '👥', 'How many people']];

const root = document.getElementById('religion-world');
const record = makeLearningRecord(deviceStorage());
const isOwnPage = document.body.hasAttribute('data-religion-page');
const pageTitle = document.title;
const hasStamp = (tradition) => record.finishedSteps(tradition.id).includes(STAMP_STEP);

/* Search without accents or apostrophes, so "Quran" finds "Qur’an". */
export function normalized(text) {
  return text.toLocaleLowerCase(appLanguage).normalize('NFKD')
    // Accent marks, then every kind of apostrophe.
    .replace(/\p{M}/gu, '').replace(/[’ʼ']/g, '');
}

/* --- All traditions --- */

function traditionCard(tradition) {
  const item = makeElement('li');
  const link = makeElement('a', undefined, 'tradition-card');
  link.href = '#tradition-' + tradition.id;
  const words = makeElement('span', undefined, 'tradition-words');
  words.append(makeElement('strong', t(tradition.name)), makeElement('span', t(tradition.glance.place)));
  link.append(makePicture(tradition.symbol, 'tradition-symbol'), words);
  if (hasStamp(tradition)) link.append(makeElement('span', '✓ ' + t('Stamp'), 'stamp'));
  item.append(link);
  return item;
}

function showTraditionList(area, { traditions }) {
  const form = makeElement('div', undefined, 'tool-form tradition-search');
  const label = makeElement('label', t('Search by tradition or text'));
  const search = makeElement('input');
  search.type = 'search';
  search.id = 'search-traditions';
  search.maxLength = 100;
  label.htmlFor = search.id;
  form.append(label, search);
  const count = makeElement('p', '', 'tool-status');
  count.setAttribute('role', 'status');
  const list = makeElement('ul', undefined, 'tradition-grid');

  function showMatches() {
    const wanted = normalized(search.value.trim()).split(/\s+/).filter(Boolean);
    const matches = traditions.filter(({ name, passages, glance, words, keywords }) => {
      const content = normalized([name, t(name), t(glance.text), ...passages.flatMap(({ title }) => [title, t(title)]), ...words.map(({ word }) => word), ...keywords].join(' '));
      return wanted.every((word) => content.includes(word));
    });
    list.replaceChildren(...matches.map(traditionCard));
    if (!wanted.length) count.textContent = '';
    else if (!matches.length) count.textContent = t('No traditions match your search.');
    else count.textContent = matches.length === 1 ? t('1 tradition found') : t('{n} traditions found', { n: matches.length });
  }
  const surprise = makeButton('', () => {
    const unseen = traditions.filter((tradition) => !hasStamp(tradition));
    const choices = unseen.length ? unseen : traditions;
    location.hash = 'tradition-' + choices[Math.floor(Math.random() * choices.length)].id;
  }, 'primary');
  surprise.append(makePicture('🎲'), makeElement('span', t('Surprise me')));
  const top = makeElement('div', undefined, 'tradition-top');
  top.append(form, surprise);
  search.addEventListener('input', showMatches);
  area.replaceChildren(top, count, list,
    makeElement('p', t('People inside one tradition can believe and live in different ways. These short visits are a start, not the whole story.'), 'learn-note'));
  showMatches();
}

const SECTIONS = [
  { id: 'traditions', picture: '🧭', name: 'Traditions', show: showTraditionList },
  { id: 'ideas', picture: '💛', name: 'Shared ideas', show: showSharedIdeas },
  { id: 'year', picture: '📅', name: 'Festival year', show: showFestivalYear },
  { id: 'match', picture: '🧩', name: 'Match', show: showTraditionMatch },
  { id: 'quiz', picture: '⭐', name: 'Quiz', show: showMixedQuiz },
];

function makeDirectory(library) {
  const box = makeElement('div');
  const title = makeElement('h1', t('World religions and traditions'));
  const header = makeElement('header', undefined, 'tools-header religion-header');
  const stamps = makeElement('p', '', 'learn-progress');
  header.append(title, makeElement('p', t('Visit a tradition, hear its story and collect a stamp. Look for what is different and what people share.')));
  const area = makeElement('div', undefined, 'learn-area');
  let section = SECTIONS[0].id;
  const choices = choiceRow(t('Religion activities'), SECTIONS.map(({ id, picture, name }) => ({ id, picture, label: t(name) })), (id) => {
    section = id;
    show();
  });
  function show() {
    choices.show(section);
    stamps.textContent = t('Stamps: {n} of {total}', { n: library.traditions.filter(hasStamp).length, total: library.traditions.length });
    area.classList.toggle('tool-card', section !== 'traditions');
    SECTIONS.find((item) => item.id === section).show(area, library);
  }
  box.append(header, stamps, choices.row, area);
  return { box, show, title };
}

/* --- One visit --- */

function list(lines) {
  const node = makeElement('ul', undefined, 'plain-points');
  node.append(...lines.map((line) => makeElement('li', t(line))));
  return node;
}

/* Shows the story one part at a time, so nobody faces a wall of text. */
function storyParts(story) {
  const box = makeElement('div', undefined, 'story');
  box.setAttribute('aria-live', 'polite');
  let shown = 0;
  const more = makeButton(t('What happened next?'), () => {
    showPart();
    if (more.isConnected) more.focus({ preventScroll: true });
    else moveFocusTo(box.lastElementChild);
  }, 'primary');
  function showPart() {
    more.before(makeElement('p', t(story.parts[shown])));
    shown += 1;
    if (shown < story.parts.length) return;
    const question = makeElement('p', undefined, 'story-question');
    question.append(makePicture('💬'), makeElement('span', t(story.question)));
    more.replaceWith(question);
  }
  box.append(makeElement('h3', t(story.title)), more);
  showPart();
  return box;
}

function readingPart(tradition) {
  const status = makeElement('p', '', 'tool-status');
  status.setAttribute('role', 'status');
  const address = makeElement('input');
  address.type = 'url';
  address.dir = 'ltr';
  address.readOnly = true;
  address.hidden = true;
  address.setAttribute('aria-label', t('Reading link'));
  const copy = makeButton(t('Copy reading link'), async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = t('Reading link copied.');
    } catch {
      address.value = location.href;
      address.hidden = false;
      address.focus();
      address.select();
      status.textContent = t('The reading link is selected. Copy it to share.');
    }
  }, 'tool-button');
  const passages = tradition.passages.map((passage) => {
    const box = makeElement('section', undefined, 'passage-card');
    box.append(makeElement('h3', t(passage.title)), passageQuote(passage), makeElement('p', t(passage.note)), makeElement('small', t(passage.edition)));
    return box;
  });
  const sources = makeElement('ul', undefined, 'tradition-sources');
  sources.append(...tradition.sources.map(({ label, url }) => {
    const item = makeElement('li');
    const link = makeElement('a', t(label));
    link.href = url;
    item.append(link);
    return item;
  }));
  return [...passages, copy, address, status, makeElement('h3', t('Continue reading')), sources];
}

function stepContent(step, tradition) {
  if (step === 'glance') {
    const facts = makeElement('dl', undefined, 'glance');
    for (const [key, picture, name] of GLANCE_ROWS) {
      const row = makeElement('div');
      const title = makeElement('dt');
      title.append(makePicture(picture), makeElement('span', t(name)));
      row.append(title, makeElement('dd', t(tradition.glance[key])));
      facts.append(row);
    }
    return [facts];
  }
  if (step === 'beliefs') {
    return [makeElement('h3', t('What many people believe')), list(tradition.ideas), makeElement('h3', t('In daily life')), list(tradition.life),
      makeElement('h3', t('Different branches')), makeElement('p', t(tradition.branches))];
  }
  if (step === 'story') return [storyParts(tradition.story)];
  if (step === 'festivals') {
    const cards = makeElement('div', undefined, 'idea-cards');
    cards.append(...tradition.festivals.map((festival) => {
      const card = makeElement('article', undefined, 'idea-card');
      card.append(makeElement('h3', t(festival.name)), makeElement('small', '📅 ' + festivalMonths(festival)), makeElement('p', t(festival.about)));
      return card;
    }));
    return [cards];
  }
  if (step === 'words') return [makeElement('p', t('Four words that open a door to this tradition.'), 'learn-instruction'), wordTiles(tradition.words)];
  return readingPart(tradition);
}

function makeVisit(tradition, library) {
  const box = makeElement('article');
  const back = makeElement('a', undefined, 'back-link');
  back.href = '#religion';
  back.append(makePicture('←', 'back-arrow'), makeElement('span', t('All traditions')));
  const title = makeElement('h1');
  title.append(makePicture(tradition.symbol), makeElement('span', t(tradition.name)));
  const header = makeElement('header', undefined, 'tools-header religion-header');
  header.append(title, makeElement('p', t(tradition.overview)));
  const stage = makeElement('section', undefined, 'tool-card learn-stage-card');
  const steps = choiceRow(t('Steps of this visit'), VISIT_STEPS.map(({ id, picture, name }) => ({ id, picture, label: t(name) })), (id) => showStep(id));

  function markSteps() {
    const finished = record.finishedSteps(tradition.id);
    for (const button of steps.row.children) button.classList.toggle('is-done', finished.includes(button.dataset.choice));
  }
  function finishQuiz(area) {
    record.finishStep(tradition.id, STAMP_STEP);
    markSteps();
    const isLast = library.traditions.every(hasStamp);
    showFinish(area, {
      message: isLast ? t('You collected every stamp. What an amazing journey!') : t('You earned the stamp for {name}.', { name: t(tradition.name) }),
      again: () => showStep('quiz'),
      next: { label: t('Choose the next tradition'), action: () => { location.hash = 'religion'; } },
    });
  }
  function showStep(id) {
    const movedInside = stage.contains(document.activeElement);
    const position = VISIT_STEPS.findIndex((step) => step.id === id);
    steps.show(id);
    const heading = makeElement('h2', t(VISIT_STEPS[position].name));
    const area = makeElement('div', undefined, 'learn-area');
    stage.replaceChildren(heading, area);
    if (id === STAMP_STEP) {
      showTraditionQuiz(area, tradition, library, () => finishQuiz(area));
    } else {
      record.finishStep(tradition.id, id);
      const next = VISIT_STEPS[position + 1];
      area.append(...stepContent(id, tradition));
      stage.append(makeButton(t('Next: {name}', { name: t(next.name) }), () => showStep(next.id), 'primary next-step'));
    }
    markSteps();
    if (movedInside) moveFocusTo(heading);
  }
  box.append(back, header, steps.row, stage);
  showStep(VISIT_STEPS[0].id);
  return { box, title };
}

/* --- Page address --- */

function showLibrary(library) {
  const directory = makeDirectory(library);

  function showAddress(moveFocus) {
    // “Skip to content” only moves the keyboard. The open visit stays.
    if (moveFocus && location.hash === document.querySelector('.skip-link')?.hash) return;
    const tradition = library.traditions.find(({ id }) => location.hash === '#tradition-' + id);
    if (tradition) {
      const visit = makeVisit(tradition, library);
      root.replaceChildren(visit.box);
      document.title = t(tradition.name) + ' · Learn Create Play Chat';
      if (moveFocus) moveFocusTo(visit.title);
      return;
    }
    directory.show();
    root.replaceChildren(directory.box);
    document.title = pageTitle;
    if (moveFocus && (isOwnPage || location.hash === '#religion')) moveFocusTo(directory.title);
  }
  window.addEventListener('hashchange', () => showAddress(true));
  showAddress(false);
}

try {
  const response = await fetch('./religions.json');
  if (!response.ok) throw new Error('The religion library is unavailable.');
  const library = await response.json();
  const sorter = new Intl.Collator(appLanguage);
  library.traditions.sort((left, right) => sorter.compare(t(left.name), t(right.name)));
  showLibrary(library);
} catch (error) {
  console.error(error);
  const problem = makeElement('p', t('The religion library could not load. Refresh to try again.'), 'tool-status');
  problem.setAttribute('role', 'alert');
  problem.toggleAttribute('data-error', true);
  root.replaceChildren(problem);
}
