// Guard the feedback form, embedded tool pickers and shared scrolling behavior.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { revealPanel } from '../pillars/shared/scroll-panel.js';

test('Panel scrolling follows changes to site and device motion settings', () => {
  let site = false;
  let device = false;
  globalThis.document = { documentElement: { dataset: {}, hasAttribute: name => name === 'data-reduced-motion' && site } };
  globalThis.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' && device });
  const calls = [];
  const panel = { scrollIntoView: options => calls.push(options.behavior) };
  try {
    revealPanel(panel);
    site = true;
    revealPanel(panel);
    site = false;
    device = true;
    revealPanel(panel);
    assert.deepEqual(calls, ['smooth', 'instant', 'instant']);
  } finally {
    delete globalThis.document;
    delete globalThis.matchMedia;
  }
});

test('Long feedback options cannot expand the form grid', () => {
  const styles = readFileSync('pillars/home/feedback.css', 'utf8');
  assert.ok(styles.includes('#feedback-form { grid-template-columns: minmax(0, 1fr); }'));
  assert.ok(styles.includes('#feedback-form select { width: 100%; }'));
});

for (const name of ['media', 'dashboards']) {
  test(name + ' keeps the picker visible when the default tool loads', () => {
    const source = readFileSync('pillars/create/' + name + '.js', 'utf8');
    assert.ok(source.includes('if (focusHeading) {\n    embedSection.scrollIntoView('));
    assert.ok(source.includes('(defaultButton, false)'));
  });
}

test('Narrow layouts let large translated controls shrink to their column', () => {
  for (const [file, selector] of [
    ['shared/experiences', '.game-console .game-heading'],
    ['shared/device-badge', '.device-privacy-form'],
    ['shared/device-badge', '.device-privacy-field'],
    ['chat/youtube', '.youtube-lesson-picker'],
  ]) {
    const styles = readFileSync('pillars/' + file + '.css', 'utf8');
    const rule = styles.split(selector + ' {')[1]?.split('}')[0];
    assert.ok(rule?.includes('grid-template-columns: minmax(0, 1fr)'), selector);
  }
});
