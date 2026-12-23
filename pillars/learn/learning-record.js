/*
 * Learn Pillar — Learning record
 * What it does: Remembers known words, tricky words, finished activities and tradition stamps on this device.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./languages.js, ./religion.js
 */
const STORAGE_KEY = 'one-step:languages-and-religion';

/* Reads one saved list per name. Damaged or old data becomes an empty record. */
export function readRecord(storage) {
  const record = { known: {}, tricky: {}, finished: {}, steps: {} };
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY)) || {};
    for (const part of Object.keys(record)) {
      for (const [name, list] of Object.entries(saved[part] || {})) {
        if (Array.isArray(list)) record[part][name] = list.filter((item) => typeof item === 'string');
      }
    }
  } catch {
    // Blocked or damaged storage starts an empty record.
  }
  return record;
}

export function makeLearningRecord(storage) {
  const record = readRecord(storage);
  const list = (part, name) => record[part][name] || [];

  function save() {
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(record));
    } catch {
      // The record still works until the page closes.
    }
  }
  function add(part, name, item) {
    if (list(part, name).includes(item)) return;
    record[part][name] = [...list(part, name), item];
  }
  function remove(part, name, item) {
    record[part][name] = list(part, name).filter((other) => other !== item);
  }

  return {
    knownWords: (language) => list('known', language),
    trickyWords: (language) => list('tricky', language),
    markKnown(language, word) {
      add('known', language, word);
      remove('tricky', language, word);
      save();
    },
    markTricky(language, word) {
      add('tricky', language, word);
      save();
    },
    finishedActivities: (language, wordSet) => list('finished', language + ':' + wordSet),
    finishActivity(language, wordSet, activity) {
      add('finished', language + ':' + wordSet, activity);
      save();
    },
    finishedSteps: (tradition) => list('steps', tradition),
    finishStep(tradition, step) {
      add('steps', tradition, step);
      save();
    },
  };
}

/* Some browsers throw an error just for asking about storage. */
export function deviceStorage() {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem() {} };
  }
}
