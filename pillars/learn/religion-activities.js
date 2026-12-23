/*
 * Learn Pillar — Religion activities
 * What it does: Shows shared ideas, the festival year, the match game and quizzes about world traditions.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./religion.js, ./religions.json, ./learning-games.js
 */
import { appLanguage, t } from './i18n.js';
import { mixChoices, showFinish, shuffled, startMatchGame, startQuiz } from './learning-games.js';
import { choiceRow, makeButton, makeElement, makePicture } from './page-parts.js';

const MONTHS_IN_A_YEAR = 12;
const MIXED_QUESTIONS = 6;
const VISIT_QUESTIONS = 4;
const MOVING = 'moving';

export const traditionLink = (tradition) => {
  const link = makeElement('a', undefined, 'tradition-link');
  link.href = '#tradition-' + tradition.id;
  link.append(makePicture(tradition.symbol), makeElement('span', t(tradition.name)));
  return link;
};

const monthName = (month, length = 'long') => new Intl.DateTimeFormat(appLanguage, { month: length, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, month - 1, 1)));

/* "March and April", or a note for festivals that follow the moon through the whole year. */
export function festivalMonths(festival) {
  if (!festival.months.length) return t('Moves through the year');
  return new Intl.ListFormat(appLanguage, { type: 'conjunction' }).format(festival.months.map((month) => monthName(month)));
}

export function passageQuote(passage) {
  const quote = makeElement('blockquote', passage.passage);
  quote.lang = passage.language;
  quote.dir = 'auto';
  quote.cite = passage.url;
  return quote;
}

/* --- Shared ideas --- */

export function showSharedIdeas(root, { traditions, threads }) {
  const cards = makeElement('div', undefined, 'idea-cards');
  const question = makeElement('h3', '', 'idea-question');
  const choices = choiceRow(t('Shared ideas'), threads.map(({ id, picture, name }) => ({ id, picture, label: t(name) })), show);

  function show(id) {
    choices.show(id);
    const thread = threads.find((item) => item.id === id);
    question.textContent = t(thread.question);
    cards.replaceChildren(...thread.entries.map((entry) => {
      const tradition = traditions.find((item) => item.id === entry.tradition);
      const card = makeElement('article', undefined, 'idea-card');
      card.append(traditionLink(tradition));
      if (entry.text) card.append(makeElement('p', t(entry.text)));
      else {
        const passage = tradition.passages[entry.passage];
        card.append(passageQuote(passage), makeElement('p', t(passage.note)), makeElement('small', t(passage.title)));
      }
      return card;
    }));
  }
  root.replaceChildren(makeElement('p', t('People in different places often care about the same things. Each tradition has its own way.'), 'learn-instruction'), choices.row, question, cards);
  show(threads[0].id);
}

/* --- Festival year --- */

export function festivalsIn(traditions, month) {
  return traditions.flatMap((tradition) => tradition.festivals
    .filter((festival) => (month === MOVING ? !festival.months.length : festival.months.includes(month)))
    .map((festival) => ({ tradition, festival })));
}

export function showFestivalYear(root, { traditions }, today = new Date()) {
  const cards = makeElement('div', undefined, 'idea-cards');
  const title = makeElement('h3', '', 'idea-question');
  const months = Array.from({ length: MONTHS_IN_A_YEAR }, (unused, i) => i + 1);
  const choices = choiceRow(t('Months'), [
    ...months.map((month) => ({ id: String(month), label: monthName(month, 'short') })),
    { id: MOVING, picture: '🌙', label: t('Moves through the year') },
  ], show);
  choices.row.classList.add('month-row');

  function show(id) {
    choices.show(id);
    const month = id === MOVING ? MOVING : Number(id);
    title.textContent = month === MOVING ? t('These festivals follow the moon, so they come about 11 days earlier each year.') : monthName(month);
    const found = festivalsIn(traditions, month).map(({ tradition, festival }) => {
      const card = makeElement('article', undefined, 'idea-card');
      card.append(makeElement('h4', t(festival.name)), makeElement('p', t(festival.about)), traditionLink(tradition));
      return card;
    });
    cards.replaceChildren(...(found.length ? found : [makeElement('p', t('None of the festivals in this library are in this month.'))]));
  }
  root.replaceChildren(makeElement('p', t('Pick a month. Many dates change a little each year.'), 'learn-instruction'), choices.row, title, cards);
  show(String(today.getMonth() + 1));
}

/* --- Games --- */

export function showTraditionMatch(root, library) {
  const sides = shuffled(['text', 'worship', 'words'])[0];
  const traditions = shuffled(library.traditions);
  const pairs = sides === 'words'
    ? uniqueMeanings(traditions.map((tradition) => ({ tradition, word: shuffled(tradition.words)[0] }))).map(({ tradition, word }) => ({
      id: tradition.id,
      left: (button) => button.append(makePicture(tradition.symbol), makeElement('span', word.word)),
      right: (button) => { button.textContent = t(word.meaning); },
    }))
    : traditions.map((tradition) => ({
      id: tradition.id,
      left: (button) => button.append(makePicture(tradition.symbol), makeElement('span', t(tradition.name))),
      right: (button) => { button.textContent = t(tradition.glance[sides]); },
    }));
  startMatchGame(root, {
    pairs,
    instruction: {
      text: t('Match each tradition with its texts and teachings.'),
      worship: t('Match each tradition with its place to gather or pray.'),
      words: t('Match each word with its meaning.'),
    }[sides],
    onFinish: () => showFinish(root, { message: t('You found every pair.'), again: () => showTraditionMatch(root, library) }),
  });
}

/* Two words can mean the same, like Shalom and Salam. Only one of them joins a game. */
export function uniqueMeanings(entries) {
  const seen = new Set();
  return entries.filter(({ word }) => {
    if (seen.has(word.meaning)) return false;
    seen.add(word.meaning);
    return true;
  });
}

const promptLines = (...lines) => (box) => box.append(...lines.map((line, i) => makeElement('p', line, i ? 'practice-phrase quiz-subject' : 'learn-instruction')));

/* Every question that can be asked about one tradition. The wrong answers come from the others. */
export function questionsAbout(tradition, traditions, random = Math.random) {
  const others = traditions.filter((other) => other.id !== tradition.id);
  const question = (kind, ask, subject, answer, wrong, why) => ({ id: tradition.id + ':' + kind, answer, why, choices: mixChoices(answer, wrong, random), prompt: promptLines(ask, subject) });
  const festival = shuffled(tradition.festivals, random)[0];
  const [firstWord, secondWord] = shuffled(tradition.words, random);
  const meanings = (word) => tradition.words.filter((other) => other !== word).map((other) => t(other.meaning));
  const name = t(tradition.name);
  return [
    question('festival', t('What is this festival about?'), t(festival.name), t(festival.about), others.flatMap((other) => other.festivals.map((item) => t(item.about))), ''),
    question('word', t('What does this word mean?'), firstWord.word, t(firstWord.meaning), meanings(firstWord), ''),
    question('word-again', t('What does this word mean?'), secondWord.word, t(secondWord.meaning), meanings(secondWord), ''),
    question('worship', t('Where do people gather or pray?'), name, t(tradition.glance.worship), others.map((other) => t(other.glance.worship)), ''),
    question('text', t('Which texts or teachings belong here?'), name, t(tradition.glance.text), others.map((other) => t(other.glance.text)), ''),
    question('place', t('Where did it begin?'), name, t(tradition.glance.place), others.map((other) => t(other.glance.place)), ''),
  ];
}

export function showTraditionQuiz(root, tradition, { traditions }, onFinish) {
  startQuiz(root, { questions: shuffled(questionsAbout(tradition, traditions)).slice(0, VISIT_QUESTIONS), onFinish });
}

export function showMixedQuiz(root, library) {
  const questions = shuffled(library.traditions).slice(0, MIXED_QUESTIONS)
    .map((tradition) => shuffled(questionsAbout(tradition, library.traditions))[0]);
  startQuiz(root, {
    questions,
    onFinish: () => showFinish(root, {
      message: t('You learned about {n} traditions in one quiz.', { n: questions.length }),
      again: () => showMixedQuiz(root, library),
    }),
  });
}

/* Words with hidden meanings. Tap one to turn it over. */
export function wordTiles(words) {
  const tiles = makeElement('div', undefined, 'word-tiles');
  for (const { word, meaning } of words) {
    const tile = makeButton('', () => {
      answer.hidden = !answer.hidden;
      hint.hidden = !answer.hidden;
      tile.setAttribute('aria-expanded', String(!answer.hidden));
    }, 'word-tile');
    const answer = makeElement('span', t(meaning));
    const hint = makeElement('small', t('Guess, then tap'));
    answer.hidden = true;
    tile.setAttribute('aria-expanded', 'false');
    tile.append(makeElement('strong', word), hint, answer);
    tiles.append(tile);
  }
  return tiles;
}
