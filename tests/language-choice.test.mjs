// The site opens in the language of the device, until the person picks another one.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseLanguage } from '../pillars/shared/language-choice.js';

test('a first visit follows the device', () => {
  assert.equal(chooseLanguage({ deviceLanguages: ['pt-BR', 'en-US'] }), 'pt');
  assert.equal(chooseLanguage({ deviceLanguages: ['zh-Hans-CN'] }), 'zh');
  assert.equal(chooseLanguage({ deviceLanguages: ['de-DE', 'fr-CH', 'en'] }), 'fr');
});

test('a chosen language is always kept', () => {
  assert.equal(chooseLanguage({ savedLanguage: 'en', deviceLanguages: ['ar-BH'] }), 'en');
  assert.equal(chooseLanguage({ linkLanguage: 'hi', savedLanguage: 'es', deviceLanguages: ['ar'] }), 'hi');
});

test('unknown languages fall back to English', () => {
  assert.equal(chooseLanguage({ linkLanguage: 'toString', savedLanguage: 'xx', deviceLanguages: ['de'] }), 'en');
  assert.equal(chooseLanguage({}), 'en');
});
