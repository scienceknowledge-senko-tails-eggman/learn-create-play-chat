/*
 * Tests — Languages and religion
 * What it does: Checks that every word, tradition and translation is complete, and that the learning games are fair.
 * Branch: pillar/learn (merges to main)
 * Connects to: ../pillars/learn/language-practice.json, ../pillars/learn/religions.json, ../pillars/learn/learning-games.js
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { flatSite, pretendBrowser as pretendDocument } from './flat-site.mjs';

function pretendBrowser() {
  pretendDocument();
  globalThis.window = { addEventListener() {} };
}

const readData = async (path) => JSON.parse(await readFile(path, 'utf8'));
const course = await readData('pillars/learn/language-practice.json');
const library = await readData('pillars/learn/religions.json');
const allWords = course.units.flatMap((unit) => unit.words);
const TRANSLATED = ['ar', 'es', 'fr', 'hi', 'pt', 'zh'];

const allDifferent = (list, message) => assert.equal(new Set(list).size, list.length, message);

function pretendStorage(saved) {
  const store = new Map(saved ? [['one-step:languages-and-religion', saved]] : []);
  return { getItem: (key) => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
}

test('every language has every word, with facts, customs and letters', () => {
  assert.deepEqual(Object.keys(course.languages).sort(), ['en', ...TRANSLATED].sort());
  allDifferent(allWords.map((word) => word.id), 'word ids');
  for (const [code, language] of Object.entries(course.languages)) {
    assert.deepEqual(Object.keys(language.words).sort(), allWords.map((word) => word.id).sort(), code);
    for (const [id, word] of Object.entries(language.words)) assert.ok(word.text.trim(), `${code} ${id}`);
    assert.ok(language.greeting && language.where && language.people && language.locale, code);
    assert.ok(language.facts.length >= 3 && language.customs.length >= 2 && language.letters.length >= 6, code);
  }
});

test('words in one set never share a picture or a text, so a game has one right answer', () => {
  for (const unit of course.units) {
    allDifferent(unit.words.map((word) => word.picture), unit.id);
    for (const [code, language] of Object.entries(course.languages)) {
      allDifferent(unit.words.map((word) => language.words[word.id].text), `${code} ${unit.id}`);
    }
  }
});

test('sentence pieces join to the full sentence', async (context) => {
  pretendBrowser();
  const { sentencePieces } = await (await flatSite(context))('language-activities.js');
  const withoutSpaces = (text) => text.replace(/\s/g, '');
  for (const [code, language] of Object.entries(course.languages)) {
    for (const [id, word] of Object.entries(language.words)) {
      assert.equal(withoutSpaces(sentencePieces(word).join('')), withoutSpaces(word.text), `${code} ${id}`);
    }
  }
  assert.deepEqual(sentencePieces({ text: 'Comment ça va ?' }), ['Comment', 'ça', 'va ?']);
});

test('every tradition has a full visit, and every passage names its source', () => {
  allDifferent(library.traditions.map((tradition) => tradition.id), 'tradition ids');
  for (const tradition of library.traditions) {
    const { glance, story } = tradition;
    for (const part of ['began', 'place', 'text', 'worship', 'people']) assert.ok(glance[part], `${tradition.id} ${part}`);
    assert.ok(tradition.overview && tradition.branches && tradition.ideas.length && tradition.life.length, tradition.id);
    assert.equal(story.parts.length, 3, tradition.id);
    assert.ok(story.title && story.question, tradition.id);
    assert.equal(tradition.words.length, 4, tradition.id);
    allDifferent(tradition.words.map((word) => word.meaning), tradition.id);
    assert.ok(tradition.festivals.length >= 2, tradition.id);
    for (const { months } of tradition.festivals) assert.ok(months.every((month) => month >= 1 && month <= 12), tradition.id);
    assert.ok(tradition.passages.length && tradition.sources.length, tradition.id);
    for (const { passage, edition, url } of tradition.passages) {
      assert.ok(passage && edition, tradition.id);
      assert.equal(new URL(url).protocol, 'https:');
    }
  }
});

test('every question about a tradition has four different choices and one right answer', async (context) => {
  pretendBrowser();
  const { questionsAbout } = await (await flatSite(context))('religion-activities.js');
  for (const tradition of library.traditions) {
    for (const question of questionsAbout(tradition, library.traditions)) {
      assert.equal(question.choices.length, 4, question.id);
      allDifferent(question.choices, question.id);
      assert.ok(question.choices.includes(question.answer), question.id);
    }
  }
});

test('the course and the library are translated, and word meanings stay different', async () => {
  const shown = [
    ...course.units.map((unit) => unit.name),
    ...Object.values(course.languages).flatMap((language) => [language.where, language.people, ...language.facts, ...language.customs]),
    ...library.traditions.flatMap((tradition) => [
      tradition.name, tradition.overview, tradition.branches, ...Object.values(tradition.glance), ...tradition.ideas, ...tradition.life,
      tradition.story.title, ...tradition.story.parts, tradition.story.question,
      ...tradition.festivals.flatMap((festival) => [festival.name, festival.about]), ...tradition.words.map((word) => word.meaning),
    ]),
  ];
  for (const code of TRANSLATED) {
    const catalog = await readData(`prototype/i18n/${code}.json`);
    assert.deepEqual(shown.filter((text) => !catalog[text]), [], code);
    for (const tradition of library.traditions) allDifferent(tradition.words.map((word) => catalog[word.meaning]), `${code} ${tradition.id}`);
  }
});

test('games mix fairly and accept equal words in either place', async (context) => {
  pretendBrowser();
  const { isRightOrder, mixChoices, shuffled } = await (await flatSite(context))('learning-games.js');
  const numbers = [1, 2, 3, 4, 5];
  assert.deepEqual(shuffled(numbers).sort(), numbers);
  assert.deepEqual(numbers, [1, 2, 3, 4, 5]);
  const choices = mixChoices('sun', ['sun', 'moon', 'moon', 'star', 'cloud', 'rain']);
  assert.equal(choices.length, 4);
  allDifferent(choices, 'choices');
  assert.ok(choices.includes('sun'));
  assert.ok(isRightOrder(['a', 'b', 'a'], ['a', 'b', 'a']));
  assert.ok(!isRightOrder(['b', 'a', 'a'], ['a', 'b', 'a']));
  assert.ok(!isRightOrder(['a'], ['a', 'b']));
});

test('the learning record survives a reload and ignores damaged data', async (context) => {
  pretendBrowser();
  const { makeLearningRecord, readRecord } = await (await flatSite(context))('learning-record.js');
  const storage = pretendStorage();
  const record = makeLearningRecord(storage);
  record.markTricky('es', 'hello');
  record.markKnown('es', 'hello');
  record.markKnown('es', 'hello');
  record.finishStep('islam', 'story');
  const reloaded = makeLearningRecord(storage);
  assert.deepEqual(reloaded.knownWords('es'), ['hello']);
  assert.deepEqual(reloaded.trickyWords('es'), []);
  assert.deepEqual(reloaded.finishedSteps('islam'), ['story']);
  const empty = { known: {}, tricky: {}, finished: {}, steps: {} };
  for (const damaged of ['{', 'null', '{"known":{"es":"hello"}}']) assert.deepEqual(readRecord(pretendStorage(damaged)), empty);
});

test('a device voice must speak the right language, and the same place wins', async (context) => {
  pretendBrowser();
  const { findVoice } = await (await flatSite(context))('say-aloud.js');
  const voices = [{ lang: 'en-US' }, { lang: 'pt-PT' }, { lang: 'pt_BR' }];
  assert.equal(findVoice(voices, 'pt-BR').lang, 'pt_BR');
  assert.equal(findVoice(voices, 'en-GB').lang, 'en-US');
  assert.equal(findVoice(voices, 'hi-IN'), undefined);
});

test('a quick second tap never plays the device voice over a recording', async (context) => {
  pretendBrowser();
  let spoken = 0;
  window.speechSynthesis = { cancel() {}, getVoices: () => [{ lang: 'es-ES' }], speak() { spoken += 1; } };
  globalThis.SpeechSynthesisUtterance = class {};
  // Browsers reject play() when another sound pauses it.
  globalThis.Audio = class {
    play() { return new Promise((resolve, reject) => { this.stop = reject; setTimeout(resolve, 5); }); }
    pause() { this.stop(new Error('Stopped')); }
  };
  const { sayAloud } = await (await flatSite(context))('say-aloud.js');
  const answers = await Promise.all([sayAloud('es', 'es-ES', 'hello', 'Hola'), sayAloud('es', 'es-ES', 'thanks', 'Gracias')]);
  assert.deepEqual(answers, [true, true]);
  assert.equal(spoken, 0);
  assert.equal(await sayAloud('es', 'es-ES', 'goodbye', 'Adiós'), true);
  assert.equal(spoken, 1);
});
