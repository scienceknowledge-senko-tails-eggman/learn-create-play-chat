// The Windows and Linux app picks the computer's language and fills in the words.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const { loadTranslations, offlineWords, pickLanguage, t } = createRequire(import.meta.url)('../native/desktop/src/translations.cjs');

test('the desktop app uses the first language it knows', () => {
  assert.equal(pickLanguage(['de-DE', 'pt-BR', 'en-US']), 'pt');
  assert.equal(pickLanguage(['zh-Hans-CN']), 'zh');
  assert.equal(pickLanguage(['de']), 'en');
  assert.equal(pickLanguage([]), 'en');
});

test('the desktop app translates and fills in the version', () => {
  loadTranslations(['es-MX']);
  assert.equal(t('You are running v{version}.', { version: '1.2.0' }), 'Estás usando la versión v1.2.0.');
  assert.equal(t('Not in the list'), 'Not in the list');
  assert.equal(offlineWords().retry, 'Intentar de nuevo');
  loadTranslations(['en']);
  assert.equal(t('Back'), 'Back');
});
