import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../prototype/games/chess-engine.js';
import { localMediaURL } from '../prototype/media-url.js';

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
