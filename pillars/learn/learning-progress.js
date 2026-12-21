/*
 * Learn Pillar — Lesson progress
 * What it does: Saves which lesson steps are done and syncs them when online.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./library.js, ./offline.js, ./api.js
 */
import { request } from './api.js';

const prefix = 'one-step:complete:';
const LESSONS_FETCH_TIMEOUT_MS = 15000;
let lessonIds = [];
let syncing = false;
let dirty = true;

const unsavedProgress = new Set();

export function lessonCompleted(lesson, format) {
  const storageKey = prefix + lesson + ':' + format;
  if (unsavedProgress.has(storageKey)) return true;
  try {
    return localStorage.getItem(storageKey) === 'yes';
  } catch {
    return false;
  }
}

function writeSavedProgress(storageKey, value) {
  try {
    localStorage.setItem(storageKey, value);
    unsavedProgress.delete(storageKey);
  } catch {
    unsavedProgress.add(storageKey);
  }
}

export function markLessonProgress(lesson, format) {
  writeSavedProgress(prefix + lesson + ':' + format, 'yes');
  dirty = true;
  syncLessonProgress();
}

// Coalesce background requests and leave failed work eligible for the next retry.
export function syncLessonProgress() {
  if (!navigator.onLine || !dirty || syncing || !document.documentElement.hasAttribute('data-vercel')) return;
  syncing = true;
  syncOnce().then(() => {
    syncing = false;
    // A completion may have arrived after the previous request took its snapshot.
    if (dirty) syncLessonProgress();
  }, () => {
    syncing = false;
    dirty = true;
  });
}

async function syncOnce() {
  const formats = ['picture', 'video', 'activity'];
  if (!lessonIds.length) {
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(LESSONS_FETCH_TIMEOUT_MS) : undefined;
    const response = await fetch('/lessons.json', signal ? { signal } : undefined);
    if (!response.ok) throw new Error('Unable to load lessons.');
    lessonIds = (await response.json()).flatMap(lesson => [
      lesson.id, ...Object.keys(lesson.levels || {}).map(level => lesson.id + ':' + level),
    ]);
  }
  await request('/api/session', {});
  const completed = [];
  for (const id of lessonIds) {
    for (const format of formats) {
      if (lessonCompleted(id, format)) completed.push([id, format]);
    }
  }
  dirty = false;
  const remote = await request('/api/sync/progress', { completed });
  for (const [lesson, format] of remote.completed) writeSavedProgress(prefix + lesson + ':' + format, 'yes');
  window.dispatchEvent(new Event('lcpc-progress'));
}

window.addEventListener('online', () => { dirty = true; syncLessonProgress(); });
window.addEventListener('storage', event => {
  if (event.key?.startsWith(prefix)) { dirty = true; syncLessonProgress(); }
});
setInterval(() => {
  if (!document.hidden) syncLessonProgress();
}, 60000);
