/*
 * What it does: Shows the app's own words in the language of the computer.
 * Branch: main
 * Connects to: native/translations.json, ./main.cjs, ./updater.cjs
 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const LANGUAGES = ['en', 'ar', 'es', 'fr', 'hi', 'pt', 'zh'];
let translations = {};
let language = 'en';

/** Picks the first language that the apps know, like "pt" for "pt-BR". */
function pickLanguage(wanted) {
  return wanted.map((name) => String(name).slice(0, 2).toLowerCase()).find((name) => LANGUAGES.includes(name)) || 'en';
}

/** Call this once Electron is ready, because it only knows the computer's languages then. */
function loadTranslations(wanted) {
  language = pickLanguage(wanted);
  const places = [
    path.join(process.resourcesPath || '', 'translations.json'),
    path.resolve(__dirname, '..', '..', 'translations.json'),
  ];
  const file = places.find((place) => fs.existsSync(place));
  if (file) translations = JSON.parse(fs.readFileSync(file, 'utf8'));
}

/** Translates English words, and fills in places like {version}. Unknown words stay in English. */
function t(source, fields = {}) {
  const words = translations[source]?.[language] || source;
  return words.replace(/\{([a-z]+)\}/g, (match, name) => fields[name] ?? match);
}

/** The offline page has no access to files, so its words travel in its address. */
function offlineWords() {
  return {
    language: language === 'zh' ? 'zh-Hans' : language,
    title: t('Unable to reach the site'),
    help: t('Check your internet connection and try again.'),
    retry: t('Try again'),
    connecting: t('Reconnecting…'),
  };
}

module.exports = { loadTranslations, offlineWords, pickLanguage, t };
