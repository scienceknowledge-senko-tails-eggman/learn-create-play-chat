// Every animation follows Reduce Motion, Look Studio "Motion: Off", and the device setting.
import assert from 'node:assert/strict';
import test from 'node:test';

test('motion is reduced by any of the three settings', async () => {
  const attributes = new Set();
  const html = { dataset: {}, hasAttribute: (name) => attributes.has(name) };
  let deviceAsksForLessMotion = false;
  globalThis.document = { documentElement: html };
  globalThis.matchMedia = () => ({ matches: deviceAsksForLessMotion });
  const { motionIsReduced } = await import('../pillars/shared/motion.js');

  assert.equal(motionIsReduced(), false);
  attributes.add('data-reduced-motion');
  assert.equal(motionIsReduced(), true, 'Reduce Motion switch');
  attributes.clear();
  html.dataset.siteMotion = 'off';
  assert.equal(motionIsReduced(), true, 'Look Studio Motion: Off');
  html.dataset.siteMotion = 'bouncy';
  assert.equal(motionIsReduced(), false);
  deviceAsksForLessMotion = true;
  assert.equal(motionIsReduced(), true, 'device setting');
});
