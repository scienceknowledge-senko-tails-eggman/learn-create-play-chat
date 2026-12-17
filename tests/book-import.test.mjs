/*
 * Tests — Book import safety
 * What it does: Verifies book imports return plain-English errors on broken JSON files.
 * Branch: main
 * Connects to: pillars/learn/book-import.js
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { importBook } from '../pillars/learn/book-import.js';

function fakeFile(name, content) {
  return {
    name,
    size: Buffer.byteLength(content, 'utf8'),
    async text() {
      return content;
    },
  };
}

test('importBook rejects broken JSON files with a plain-English message', async () => {
  const broken = fakeFile('broken-book.json', '{not valid json');
  await assert.rejects(
    () => importBook(broken),
    { message: 'Choose a book exported from this reader.' },
  );
});

test('importBook reads valid exported JSON books', async () => {
  const valid = fakeFile(
    'sample-book.json',
    JSON.stringify({ kind: 'pages', title: 'Calm Guide', pages: [{ body: 'Page one text.' }] }),
  );
  const result = await importBook(valid);
  assert.equal(result.kind, 'pages');
  assert.equal(result.title, 'Calm Guide');
  assert.deepEqual(result.pages, [{ body: 'Page one text.' }]);
});
