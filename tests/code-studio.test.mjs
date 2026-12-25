/*
 * Create Pillar — Code Studio Tests
 * What it does: Checks the code coach, the colour highlighter, the starter programs,
 * and that live co-coding and the Python runner are wired up safely.
 * Branch: pillar/create (merges to main)
 * Connects to: pillars/create/code-coach.mjs, pillars/create/code-languages.mjs, deploy/vercel/activity.js
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { isCrypticName, reviewCode } from '../pillars/create/code-coach.mjs';
import { LANGUAGES, highlightTokens } from '../pillars/create/code-languages.mjs';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the coach asks for clear names and tidy lines', () => {
  const messy = reviewCode('n = 5\ndef go():\n    print(n)  \n', 'python');
  assert.ok(messy.stars < 5);
  assert.ok(messy.tips.some(tip => tip.kind === 'name' && tip.name === 'n'));
  assert.ok(messy.tips.some(tip => tip.kind === 'space' && tip.fields.number === 3));
  assert.ok(isCrypticName('tmp'));
  assert.ok(!isCrypticName('player_score'));
});

test('clear, commented code earns five stars', () => {
  const tidy = [
    '# Greet the player with their score ⭐',
    'player_score = 10',
    '',
    '# Say hello and show the score.',
    'def greet_player():',
    '    print("Hello! Your score is", player_score)',
    '',
  ].join('\n');
  const review = reviewCode(tidy, 'python');
  assert.equal(review.tips.length, 0, JSON.stringify(review.tips));
  assert.equal(review.stars, 5);
});

test('the coach never shows more than six tips or fewer than one star', () => {
  const noisy = Array.from({ length: 30 }, (_, index) => `a${index} = 1   `).join('\n');
  const review = reviewCode(noisy, 'javascript');
  assert.ok(review.tips.length <= 6);
  assert.ok(review.stars >= 1);
});

test('the highlighter names each part of the code and loses nothing', () => {
  const code = 'def greet():\n    print("<b>hi</b>")  # 👋';
  const tokens = highlightTokens(code, 'python');
  assert.deepEqual(tokens[0], { kind: 'keyword', text: 'def' });
  assert.ok(tokens.some(({ kind, text }) => kind === 'comment' && text.startsWith('#')));
  assert.equal(tokens.map(({ text }) => text).join(''), code + ' ');
});

test('every language has a starter that the coach can read', () => {
  for (const [key, details] of Object.entries(LANGUAGES)) {
    assert.ok(details.label && details.file && details.starter, key);
    const review = reviewCode(details.starter, key);
    assert.ok(review.stars >= 4, `${key} starter should be a good example (${review.stars} stars)`);
  }
});

test('code runs only in workers, and live rooms share the code safely', () => {
  for (const file of ['pillars/create/code-studio.js', 'pillars/create/code-run.js', 'pillars/create/python-worker.js']) {
    const source = read(file);
    assert.ok(!/\beval\(|new Function\(/.test(source), `${file} must not use eval`);
  }
  const activity = read('deploy/vercel/activity.js');
  assert.match(activity, /page === '\/terminal\.html'/);
  assert.match(activity, /channel: 'code'|'code'\);/);
  assert.match(activity, /code\.receive\(packet/);
  assert.match(activity, /code\?\.removePeer/);
  const vercel = JSON.parse(read('vercel.json'));
  assert.ok(vercel.rewrites.some(rule => rule.source === '/vendor/pyodide/:path*'));
});

test('a room can only choose a language from the list', () => {
  const source = read('pillars/create/code-studio.js');
  const line = source.match(/const knownLanguage = (.+);/)[1];
  const knownLanguage = runInNewContext(line, { LANGUAGES });
  assert.equal(knownLanguage('python'), 'python');
  for (const name of ['constructor', '__proto__', 'ruby', undefined]) assert.equal(knownLanguage(name), undefined);
  assert.match(source, /const next = knownLanguage\(wanted\);/);
});
