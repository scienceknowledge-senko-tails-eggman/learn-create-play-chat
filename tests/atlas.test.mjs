// The World Atlas speaks every language: each text on the page, in the stories and on the map has a translation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as stories from '../site/atlas/atlas-stories.js';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const LANGUAGES = ['ar', 'es', 'fr', 'hi', 'pt', 'zh'];
const SCRIPTS = ['atlas.js', 'atlas-format.js', 'atlas-journey.js', 'atlas-prices.js'];
const page = read('site/atlas/atlas.html');
const { figures, places } = JSON.parse(read('site/atlas/atlas-figures.json'));

// Parts of a story that are names of pictures, colours, sources and examples, not texts.
const NOT_TEXTS = new Set(['icons', 'colour', 'source', 'sources', 'scene']);
// Names that are the same in every language.
const SAME_EVERYWHERE = new Set(['Life in Play', 'AP', 'Lead Stories', 'NOAA']);
const CHARACTERS = { amp: '&', quot: '"', lt: '<', gt: '>', nbsp: ' ' };

function textsIn(value) {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(textsIn);
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([name, part]) => (NOT_TEXTS.has(name) ? [] : textsIn(part)));
}

function storyTexts() {
  const { SOURCES, EVIDENCE, ...others } = stories;
  assert.ok(Object.values(SOURCES).every((address) => address.startsWith('https://')));
  // A part of EVIDENCE is a text and the name of its source.
  const evidence = Object.values(EVIDENCE).flatMap((parts) => Object.values(parts).map(([words]) => words));
  return [...textsIn(others), ...evidence];
}

function scriptTexts() {
  // Finds t('words'), with \' allowed inside.
  const translated = /\bt\('((?:\\'|[^'])+)'/g;
  return SCRIPTS.flatMap((name) => [...read('site/atlas/' + name).matchAll(translated)].map(([, words]) => words.replaceAll("\\'", "'")));
}

function pageTexts() {
  // The title is translated part by part, so it needs no entry of its own.
  const withoutCode = page.replace(/<(style|script|title)\b[\s\S]*?<\/\1>/g, '');
  const plain = (words) => words.replace(/&(\w+);/g, (_, name) => CHARACTERS[name]).trim();
  // The text between two tags, and the texts that screen readers and empty inputs use.
  const between = withoutCode.split(/<[^>]*>/).map(plain);
  const labels = [...withoutCode.matchAll(/(?:aria-label|placeholder|title)="([^"]+)"/g)].map(([, words]) => plain(words));
  // Signs like ‹ and + need no translation.
  return [...between, ...labels].filter((words) => /\p{L}/u.test(words));
}

function countryNames() {
  const onTheMap = [...page.matchAll(/data-name="([^"]+)"/g)].map(([, name]) => name);
  return [...new Set([...Object.keys(figures), ...onTheMap])];
}

export function everyText() {
  return new Set([...storyTexts(), ...scriptTexts(), ...pageTexts(), ...countryNames(), 'App language']
    .filter((words) => !SAME_EVERYWHERE.has(words)));
}

test('every text of the atlas has a translation, and no translation is left over', () => {
  const texts = [...everyText()].sort();
  for (const language of LANGUAGES) {
    const catalog = JSON.parse(read(`prototype/i18n/atlas/${language}.json`));
    assert.deepEqual(texts.filter((words) => !catalog[words]), [], `${language}: add these translations`);
    assert.deepEqual(Object.keys(catalog).filter((words) => !texts.includes(words)), [], `${language}: remove these translations`);
  }
});

test('every country in a story has a place on the map, and every source an address', () => {
  const { HEADLINES, JOURNEYS, EVIDENCE, SOURCES, TOPICS, SCENES } = stories;
  for (const item of JOURNEYS) for (const name of [item.from, item.to].filter(Boolean)) assert.ok(places[name], name);
  for (const { place } of HEADLINES) assert.ok(place === 'Earth' || places[place], place);
  for (const name of Object.keys(EVIDENCE)) assert.ok(figures[name], name);
  const sources = [...JOURNEYS, ...HEADLINES].flatMap((item) => item.sources)
    .concat(Object.values(EVIDENCE).flatMap((parts) => Object.values(parts).map(([, source]) => source)));
  for (const source of sources) assert.ok(SOURCES[source], source);
  for (const { scene } of TOPICS) assert.ok(SCENES[scene], scene);
});

test('every button of the atlas has something to do', () => {
  const scripts = SCRIPTS.map((name) => read('site/atlas/' + name)).join('\n');
  const used = [...(page + scripts).matchAll(/data-action="(\w+)"/g)].map(([, name]) => name);
  assert.ok(used.length > 15);
  for (const name of used) assert.match(scripts, new RegExp(`\\b${name}(?:,|:|\\(| \\})`), name);
});
