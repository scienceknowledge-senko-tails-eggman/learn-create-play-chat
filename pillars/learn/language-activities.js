/*
 * Learn Pillar — Language activities
 * What it does: Runs word cards, matching, listening, sentence building, letters and culture for one language.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./languages.js, ./learning-games.js, ./say-aloud.js, ./language-practice.json
 */
import { appLanguage, direction, t } from './i18n.js';
import { mixChoices, showFinish, shuffled, startBuildGame, startMatchGame, startQuiz } from './learning-games.js';
import { makeButton, makeElement, makePicture, moveFocusTo } from './page-parts.js';
import { sayAloud } from './say-aloud.js';

const LISTEN_QUESTIONS = 6;
const LETTER_QUESTIONS = 6;
const DETECTIVE_QUESTIONS = 6;
const SMALLEST_SENTENCE = 3;
// A word you want to see again comes back after this many other cards.
const CARDS_BEFORE_REPEAT = 3;
// Ten numbers at once are too many tiles, so they come in two groups.
const NUMBERS_IN_A_GROUP = 5;

/* Splits a sentence into words. A space before ? or ! belongs to the last word, as in French. */
export function sentencePieces(entry) {
  return entry.pieces || entry.text.split(/ (?![?!])/);
}

/* Words the person mixed up before come first. */
export function trickyFirst(words, tricky, random = Math.random) {
  const mixed = shuffled(words, random);
  return [...mixed.filter((word) => tricky.includes(word.id)), ...mixed.filter((word) => !tricky.includes(word.id))];
}

export const languageName = (code) => new Intl.DisplayNames(appLanguage, { type: 'language' }).of(code);

export function makeActivities({ course, record, report }) {
  /* `lesson` needs: language, wordSet and next (an optional button for the ending). */
  const languageOf = (lesson) => course.languages[lesson.language];
  const entryOf = (lesson, word) => languageOf(lesson).words[word.id];

  function inLanguage(node, language) {
    node.lang = course.languages[language].locale;
    node.dir = direction(language);
    return node;
  }
  function phrase(lesson, word, className) {
    return inLanguage(makeElement('span', entryOf(lesson, word).text, className), lesson.language);
  }
  /* The meaning in the app language. It is left out when it would give the answer away. */
  function meaning(lesson, word) {
    return lesson.language === appLanguage ? '' : course.languages[appLanguage].words[word.id].text;
  }
  function drawMeaning(lesson, word, node) {
    const words = meaning(lesson, word);
    node.append(makePicture(word.picture));
    if (words) node.append(makeElement('span', words));
    // Without words, a screen reader still needs a name for the picture.
    else node.setAttribute('aria-label', languageOf(lesson).words[word.id].text);
  }
  async function hear(language, id, text) {
    const spoken = await sayAloud(language, course.languages[language].locale, id, text);
    report(spoken ? '' : t('This device has no voice for {language}. You can add one in the device settings.', { language: languageName(language) }));
    return spoken;
  }
  function hearButton(language, id, text) {
    const button = makeButton('', () => hear(language, id, text), 'tool-button hear-button');
    button.append(makePicture('🔊'), makeElement('span', t('Hear it')));
    return button;
  }
  function finish(root, lesson, activity, message) {
    record.finishActivity(lesson.language, lesson.wordSet.id, activity);
    lesson.onProgress();
    showFinish(root, { message, again: () => activities[activity](root, lesson), next: lesson.next });
  }
  const wordsFor = (lesson) => trickyFirst(lesson.wordSet.words, record.trickyWords(lesson.language));

  function cards(root, lesson) {
    const tricky = record.trickyWords(lesson.language);
    // New sets keep their order, because each set starts with the easy words.
    const waiting = tricky.length ? wordsFor(lesson) : [...lesson.wordSet.words];
    const total = waiting.length;

    function showCard(moveFocus) {
      const word = waiting.shift();
      if (!word) {
        finish(root, lesson, 'cards', t('You looked at every word in this set.'));
        return;
      }
      const entry = entryOf(lesson, word);
      const card = makeElement('div', undefined, 'word-card');
      const words = inLanguage(makeElement('p', entry.text, 'practice-phrase'), lesson.language);
      card.append(makePicture(word.picture, 'word-picture'), words);
      if (entry.pronunciation) card.append(makeElement('p', entry.pronunciation, 'word-sound'));
      const actions = makeElement('div', undefined, 'tool-actions');
      const translation = meaning(lesson, word);
      const know = makeButton(t('I know this'), () => {
        record.markKnown(lesson.language, word.id);
        lesson.onProgress();
        showCard(true);
      }, 'primary');
      const again = makeButton(t('Show me again soon'), () => {
        record.markTricky(lesson.language, word.id);
        waiting.splice(CARDS_BEFORE_REPEAT, 0, word);
        showCard(true);
      }, 'tool-button');
      function reveal() {
        if (translation) card.append(makeElement('p', translation, 'word-meaning'));
        actions.replaceChildren(know, again);
      }
      actions.append(makeButton(t('Show meaning'), () => {
        reveal();
        know.focus({ preventScroll: true });
      }, 'primary'));
      if (!translation) reveal();
      root.replaceChildren(makeElement('p', t('{n} cards left', { n: Math.min(waiting.length + 1, total) }), 'learn-count'),
        card, hearButton(lesson.language, word.id, entry.text), actions);
      if (moveFocus) moveFocusTo(words);
    }
    showCard(false);
  }

  function match(root, lesson) {
    startMatchGame(root, {
      instruction: t('Tap a word, then tap what it means.'),
      pairs: wordsFor(lesson).map((word) => ({
        id: word.id,
        left: (button) => button.append(phrase(lesson, word)),
        right: (button) => drawMeaning(lesson, word, button),
      })),
      onMiss: (id) => record.markTricky(lesson.language, id),
      onFinish: () => finish(root, lesson, 'match', t('You found every pair.')),
    });
  }

  function listen(root, lesson) {
    const { words } = lesson.wordSet;
    const byId = (id) => words.find((word) => word.id === id);
    startQuiz(root, {
      questions: wordsFor(lesson).slice(0, LISTEN_QUESTIONS).map((word) => {
        const { text } = entryOf(lesson, word);
        const written = phrase(lesson, word, 'practice-phrase');
        written.hidden = true;
        const showWords = () => { written.hidden = false; };
        return {
          id: word.id,
          answer: word.id,
          why: text,
          choices: mixChoices(word.id, words.map((other) => other.id)),
          prompt(box) {
            const actions = makeElement('div', undefined, 'tool-actions');
            actions.append(hearButton(lesson.language, word.id, text), makeButton(t('Show the words'), showWords, 'tool-button'));
            box.append(makeElement('p', t('Listen. What does it mean?'), 'learn-instruction'), actions, written);
          },
          async onShow() {
            // Without a voice, the game becomes a reading game.
            if (!await hear(lesson.language, word.id, text)) showWords();
          },
        };
      }),
      drawChoice: (button, id) => drawMeaning(lesson, byId(id), button),
      onMiss: (id) => record.markTricky(lesson.language, id),
      onFinish: () => finish(root, lesson, 'listen', t('Your ears are getting better.')),
    });
  }

  function buildTasks(lesson) {
    const { words, id } = lesson.wordSet;
    if (id === 'numbers') {
      return [0, NUMBERS_IN_A_GROUP].map((start) => ({
        prompt: t('Put the numbers in order, from small to big.'),
        pieces: words.slice(start, start + NUMBERS_IN_A_GROUP).map((word) => entryOf(lesson, word).text),
      }));
    }
    return words.map((word) => ({ word, pieces: sentencePieces(entryOf(lesson, word)) }))
      .filter((task) => task.pieces.length >= SMALLEST_SENTENCE)
      .map(({ word, pieces }) => ({
        pieces,
        prompt: [word.picture, meaning(lesson, word) || t('Put the words in order.')].join(' '),
        onSolved: () => hear(lesson.language, word.id, entryOf(lesson, word).text),
      }));
  }
  function build(root, lesson) {
    startBuildGame(root, {
      tasks: buildTasks(lesson),
      direction: direction(lesson.language),
      drawPiece: (button, piece) => button.append(inLanguage(makeElement('span', piece), lesson.language)),
      onFinish: () => finish(root, lesson, 'build', t('You can put sentences together now.')),
    });
  }

  function letters(root, lesson) {
    const { letters: list } = languageOf(lesson);
    const detail = makeElement('div', undefined, 'letter-detail');
    detail.setAttribute('role', 'status');
    function show(item) {
      const example = inLanguage(makeElement('span', item.example, 'letter-example'), lesson.language);
      const words = makeElement('p');
      words.append(makePicture(item.picture), example);
      detail.replaceChildren(inLanguage(makeElement('strong', item.letter, 'letter-big'), lesson.language),
        makeElement('p', t('Sounds like: {sound}', { sound: item.sound })), words);
    }
    const grid = makeElement('div', undefined, 'letter-grid');
    grid.dir = direction(lesson.language);
    for (const item of list) {
      grid.append(inLanguage(makeButton(item.letter, () => {
        show(item);
        return hear(lesson.language, '', item.example);
      }, 'letter-button'), lesson.language));
    }
    show(list[0]);
    root.replaceChildren(makeElement('p', t('Tap a letter or sign to see it, hear it and meet a word.'), 'learn-instruction'), detail, grid,
      makeButton(t('Play the letter game'), () => letterGame(root, lesson), 'primary'));
  }
  function letterGame(root, lesson) {
    const { letters: list } = languageOf(lesson);
    startQuiz(root, {
      questions: shuffled(list).slice(0, LETTER_QUESTIONS).map((item) => ({
        id: item.letter,
        answer: item.letter,
        why: item.example + ' ' + item.picture,
        // Two letters can share one sound, so they are never wrong answers for each other.
        choices: mixChoices(item.letter, list.filter((other) => other.sound !== item.sound).map((other) => other.letter)),
        prompt: (box) => box.append(makeElement('p', t('Which one sounds like “{sound}”?', { sound: item.sound }), 'learn-instruction')),
      })),
      drawChoice: (button, letter) => button.append(inLanguage(makeElement('span', letter, 'letter-choice'), lesson.language)),
      onFinish: () => showFinish(root, {
        message: t('You know more letters than before.'),
        again: () => letterGame(root, lesson),
        next: { label: t('Back to the letters'), action: () => letters(root, lesson) },
      }),
    });
  }

  function culture(root, lesson) {
    const language = languageOf(lesson);
    const about = makeElement('div', undefined, 'culture-tiles');
    for (const [picture, title, lines] of [
      ['🗺️', t('Where people speak it'), [language.where, language.people]],
      ['💡', t('Did you know?'), language.facts],
      ['🫶', t('Good to know when you meet people'), language.customs],
    ]) {
      const tile = makeElement('section', undefined, 'culture-tile');
      const list = makeElement('ul');
      list.append(...lines.map((line) => makeElement('li', t(line))));
      const heading = makeElement('h3');
      heading.append(makePicture(picture), makeElement('span', title));
      tile.append(heading, list);
      about.append(tile);
    }
    root.replaceChildren(about, makeButton(t('Play language detective'), () => detective(root, lesson), 'primary'));
  }
  /* Some words are the same in two languages, like “hospital”. The detective only gets words with one answer. */
  function wordsOnlyIn(code) {
    const others = Object.keys(course.languages).filter((other) => other !== code);
    const textIn = (language, word) => course.languages[language].words[word.id].text.toLowerCase();
    return course.units.flatMap((unit) => unit.words)
      .filter((word) => others.every((other) => textIn(other, word) !== textIn(code, word)));
  }
  function detective(root, lesson) {
    const codes = shuffled(Object.keys(course.languages)).slice(0, DETECTIVE_QUESTIONS);
    startQuiz(root, {
      questions: codes.map((code) => {
        const word = shuffled(wordsOnlyIn(code))[0];
        const { text } = course.languages[code].words[word.id];
        return {
          id: word.id,
          answer: code,
          why: word.picture + ' ' + course.languages[appLanguage].words[word.id].text,
          choices: mixChoices(code, Object.keys(course.languages)),
          prompt: (box) => box.append(makeElement('p', t('Which language is this?'), 'learn-instruction'),
            inLanguage(makeElement('p', text, 'practice-phrase'), code), hearButton(code, word.id, text)),
        };
      }),
      drawChoice: (button, code) => { button.textContent = languageName(code); },
      onFinish: () => showFinish(root, {
        message: t('You can tell languages apart now.'),
        again: () => detective(root, lesson),
        next: { label: t('Back to culture'), action: () => culture(root, lesson) },
      }),
    });
  }

  const activities = { cards, match, listen, build, letters, culture };
  return activities;
}
