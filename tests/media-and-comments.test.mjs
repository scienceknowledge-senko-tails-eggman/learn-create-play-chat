import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../pillars/play/games/chess-engine.js';
import { readFile } from 'node:fs/promises';
import { localMediaURL, practiceAudioPath } from '../pillars/shared/media-url.js';

test('PGN comments replace every brace', () => {
  const chess = new Chess();
  chess.setComment('{first} {{second}}');
  assert.equal(chess.getComment(), '[first] [[second]]');
});

test('media URLs preserve packaged paths and local blobs', () => {
  const base = 'https://club.example/app/index.html';
  assert.equal(localMediaURL('./media/a.mp3', base), 'https://club.example/app/media/a.mp3');
  const blob = 'blob:https://club.example/id';
  assert.equal(localMediaURL(blob, base), blob);
  for (const url of ['javascript:void(0)', 'data:text/plain,test', '//other.example/a',
    'blob:https://other.example/id', 'http://club.example/a']) {
    assert.throws(() => localMediaURL(url, base), TypeError);
  }
});

test('practice playback ignores the page route and preserves local recordings', () => {
  const moduleURL = 'https://club.example/app/languages.js';
  const path = practiceAudioPath('en', 'hello');
  assert.equal(path, new URL('../pillars/shared/media/practice/en-hello.mp3', import.meta.url).href);
  const recording = 'blob:https://club.example/recording';
  assert.equal(localMediaURL(recording, moduleURL), recording);
  assert.throws(() => localMediaURL('blob:https://other.example/recording', moduleURL), TypeError);
});

test('practice audio covers the entire catalog and rejects unknown keys', async () => {
  const catalog = JSON.parse(await readFile(new URL('../pillars/learn/language-practice.json', import.meta.url)));
  for (const [language, record] of Object.entries(catalog)) {
    for (const [id] of record.phrases) {
      assert.equal(practiceAudioPath(language, id), new URL(
        `../pillars/shared/media/practice/${language}-${id}.mp3`, import.meta.url).href);
    }
  }
  assert.throws(() => practiceAudioPath('../other', 'hello'), TypeError);
  assert.throws(() => practiceAudioPath('en', 'other'), TypeError);
});

test('chess accepts annotated moves and preserves PGN parsing', () => {
  const chess = new Chess();
  chess.loadPgn('1. e4! e5 2. Nf3?! Nc6');
  assert.deepEqual(chess.history(), ['e4', 'e5', 'Nf3', 'Nc6']);
  assert.equal(chess.move('Bb5' + '!'.repeat(10000)).san, 'Bb5');
});
