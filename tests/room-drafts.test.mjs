import test from 'node:test';
import assert from 'node:assert/strict';
import { roomDrafts, insertAtCursor } from '../pillars/chat/room-drafts.js';

test('switching rooms keeps private text separate and clears a late successful send', () => {
  const input = { value: '' };
  const drafts = roomDrafts(input);
  drafts.open('private');
  input.value = 'personal';
  drafts.open('public');
  assert.equal(input.value, '');
  input.value = 'Hello!';
  drafts.open('private');
  assert.equal(input.value, 'personal');
  drafts.sent('public', 'Hello!');
  assert.equal(input.value, 'personal');
  drafts.open('public');
  assert.equal(input.value, '');
  drafts.open('private');
  input.value = 'new thought';
  drafts.sent('private', 'personal');
  assert.equal(input.value, 'new thought');
});

test('gestures replace selected text and never cut an emoji in half at the limit', () => {
  const input = {
    value: 'Hi!', selectionStart: 2, selectionEnd: 2, maxLength: 4,
    setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); },
    dispatchEvent(event) { assert.equal(event.type, 'input'); },
  };
  assert.equal(insertAtCursor(input, '👋'), false);
  assert.equal(input.value, 'Hi!');
  input.selectionEnd = 3;
  assert.equal(insertAtCursor(input, '👋'), true);
  assert.equal(input.value, 'Hi👋');
});
