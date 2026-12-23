/*
 * Learn Pillar — Languages page
 * What it does: Lets people pick a language, a word set and an activity, and shows how much they have learned.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./language-practice.json, ./language-activities.js, ./phrase-practice.js, ./learning-record.js
 */
import { appLanguage, t } from './i18n.js';
import { languageName, makeActivities } from './language-activities.js';
import { deviceStorage, makeLearningRecord } from './learning-record.js';
import { choiceRow, makeElement, makePicture } from './page-parts.js';
import { clearRecording, showPhrasePractice } from './phrase-practice.js';
import { stopSpeaking } from './say-aloud.js';

const PREFERENCE_KEY = 'one-step:practice-language';
const ACTIVITIES = [
  { id: 'cards', picture: '🃏', name: 'Word cards', usesWordSet: true },
  { id: 'match', picture: '🧩', name: 'Match', usesWordSet: true },
  { id: 'listen', picture: '👂', name: 'Listen', usesWordSet: true },
  { id: 'build', picture: '🧱', name: 'Build', usesWordSet: true },
  { id: 'practice', picture: '🎙️', name: 'Speak and write', usesWordSet: true },
  { id: 'letters', picture: '🔤', name: 'Letters' },
  { id: 'culture', picture: '🌍', name: 'Culture' },
];
// These four help a plant grow. The plant has one more stage than there are games.
const GAMES_THAT_GROW = ['cards', 'match', 'listen', 'build'];
const PLANT_STAGES = ['🌰', '🌱', '🌿', '🪴', '🌳'];

const root = document.getElementById('language-world');
const storage = deviceStorage();
const record = makeLearningRecord(storage);

function savedLanguage(languages) {
  let saved;
  try { saved = storage.getItem(PREFERENCE_KEY); } catch { /* Start with a new language below. */ }
  // A first visit starts with a language that is new to the person.
  const newLanguage = appLanguage === 'en' ? 'es' : 'en';
  return Object.hasOwn(languages, saved) ? saved : newLanguage;
}

function showLanguages(course) {
  const chosen = { language: savedLanguage(course.languages), unit: course.units[0].id, activity: 'cards' };
  const stage = makeElement('section', undefined, 'tool-card learn-stage-card');
  stage.setAttribute('aria-label', t('Activity'));
  const status = makeElement('p', '', 'tool-status');
  status.setAttribute('role', 'status');
  const progress = makeElement('p', '', 'learn-progress');
  const plants = new Map();

  function report(message, isError = Boolean(message)) {
    status.textContent = message;
    status.toggleAttribute('data-error', isError);
  }
  const activities = makeActivities({ course, record, report });

  const languageRow = choiceRow(t('Practice language'), Object.entries(course.languages).map(([code, language]) => ({
    id: code, label: language.name,
  })), (code) => {
    try { storage.setItem(PREFERENCE_KEY, code); } catch { /* Keep the choice until the page closes. */ }
    choose({ language: code });
  });
  languageRow.row.classList.add('language-row');
  for (const button of languageRow.row.children) {
    const { greeting, locale } = course.languages[button.dataset.choice];
    const hello = makeElement('strong', greeting);
    hello.lang = locale;
    button.lastChild.lang = locale;
    button.prepend(hello);
  }
  const wordSetRow = choiceRow(t('Word sets'), course.units.map((unit) => ({ id: unit.id, picture: unit.picture, label: t(unit.name) })), (unit) => choose({ unit }));
  wordSetRow.row.classList.add('word-set-row');
  for (const button of wordSetRow.row.children) {
    const plant = makePicture('', 'plant');
    plants.set(button.dataset.choice, plant);
    button.append(plant);
  }
  const activityRow = choiceRow(t('Activities'), ACTIVITIES.map(({ id, picture, name }) => ({ id, picture, label: t(name) })), (activity) => choose({ activity }));

  function showProgress() {
    for (const [unit, plant] of plants) {
      const finished = record.finishedActivities(chosen.language, unit);
      plant.textContent = PLANT_STAGES[GAMES_THAT_GROW.filter((game) => finished.includes(game)).length];
    }
    const total = course.units.reduce((sum, unit) => sum + unit.words.length, 0);
    progress.textContent = t('You know {n} of {total} words in {language}. Finish activities to grow your plants.', {
      n: record.knownWords(chosen.language).length, total, language: languageName(chosen.language),
    });
  }

  /* After an activity, the big button leads to the next game, and then to the next word set. */
  function nextStep() {
    const nextGame = GAMES_THAT_GROW[GAMES_THAT_GROW.indexOf(chosen.activity) + 1];
    if (nextGame) {
      const { name } = ACTIVITIES.find((activity) => activity.id === nextGame);
      return { label: t('Next: {name}', { name: t(name) }), action: () => choose({ activity: nextGame }) };
    }
    const nextUnit = course.units[course.units.findIndex((unit) => unit.id === chosen.unit) + 1];
    if (!nextUnit) return undefined;
    return { label: t('Next: {name}', { name: t(nextUnit.name) }), action: () => choose({ activity: 'cards', unit: nextUnit.id }) };
  }

  function choose(change) {
    const movedInside = stage.contains(document.activeElement);
    Object.assign(chosen, change);
    clearRecording();
    stopSpeaking();
    report('');
    languageRow.show(chosen.language);
    wordSetRow.show(chosen.unit);
    activityRow.show(chosen.activity);
    wordSetRow.row.hidden = !ACTIVITIES.find((activity) => activity.id === chosen.activity).usesWordSet;
    showProgress();
    const wordSet = course.units.find((unit) => unit.id === chosen.unit);
    const area = makeElement('div', undefined, 'learn-area');
    stage.replaceChildren(area, status);
    if (chosen.activity === 'practice') {
      showPhrasePractice(area, { course, language: chosen.language, wordSet, onReport: (message, isError = false) => report(message, isError) });
    } else {
      activities[chosen.activity](area, { language: chosen.language, wordSet, onProgress: showProgress, next: nextStep() });
    }
    // The pressed button is gone, so the keyboard continues at the new activity.
    if (movedInside) {
      stage.tabIndex = -1;
      stage.focus({ preventScroll: true });
    }
  }

  window.addEventListener('pagehide', () => { clearRecording(); stopSpeaking(); });
  // Leaving for the Religion tab must not keep a voice or the microphone on.
  window.addEventListener('hashchange', () => { if (root.closest('[hidden]')) { clearRecording(); stopSpeaking(); } });
  root.replaceChildren(languageRow.row, progress, activityRow.row, wordSetRow.row, stage);
  choose({});
}

try {
  const response = await fetch('./language-practice.json');
  if (!response.ok) throw new Error('Language practice is unavailable.');
  showLanguages(await response.json());
} catch (error) {
  console.error(error);
  const problem = makeElement('p', t('Language practice could not load. Refresh to try again.'), 'tool-status');
  problem.setAttribute('role', 'alert');
  problem.toggleAttribute('data-error', true);
  root.replaceChildren(problem);
}
