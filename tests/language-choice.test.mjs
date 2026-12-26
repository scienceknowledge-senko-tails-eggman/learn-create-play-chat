// The site opens in the language of the device, until the person picks another one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { chooseLanguage, languages } from '../site/shared/language-choice.js';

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

test('the early download at the top of the page picks the same language and file', () => {
  const read = name => readFileSync(new URL('../site/shared/' + name, import.meta.url), 'utf8');
  const bootScript = read('boot-appearance.js');
  const start = bootScript.indexOf('const LANGUAGES');
  const source = bootScript.slice(start, bootScript.indexOf('const hexLuminance'));
  // The page and the early download must ask for the same version, like ?v=translations-16.
  const fileVersion = '.json' + read('i18n.js').match(/\?v=translations-\d+/)[0];

  function downloadedFor({ linkLanguage, savedLanguage, deviceLanguages, words }) {
    const asked = [];
    runInNewContext(source, {
      URL, URLSearchParams, window: {}, html: { dataset: words ? { words } : {} }, document: { currentScript: { hasAttribute: () => false } }, navigator: { languages: deviceLanguages }, read: () => savedLanguage ?? null,
      location: { origin: 'https://site.test', search: linkLanguage ? '?lang=' + linkLanguage : '' },
      fetch: address => { asked.push(address); return Promise.resolve(); },
    });
    return asked;
  }
  const visits = [
    ...Object.keys(languages).map(savedLanguage => ({ savedLanguage })),
    { deviceLanguages: ['de-DE', 'fr-CH', 'en'] }, { deviceLanguages: ['de'] }, {},
    { linkLanguage: 'hi', savedLanguage: 'es', deviceLanguages: ['ar'] },
    { linkLanguage: 'toString', savedLanguage: 'xx', deviceLanguages: ['pt-BR'] },
  ];
  for (const visit of visits) {
    const language = chooseLanguage(visit);
    const expected = language === 'en' ? [] : ['https://site.test/i18n/' + language + fileVersion];
    assert.deepEqual(downloadedFor(visit), expected, JSON.stringify(visit));
  }
  assert.deepEqual(downloadedFor({ savedLanguage: 'ar', words: 'atlas/' }), ['https://site.test/i18n/atlas/ar' + fileVersion]);
});
