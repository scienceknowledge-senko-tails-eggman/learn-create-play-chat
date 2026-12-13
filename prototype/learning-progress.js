import { request } from './api.js';

const prefix = 'one-step:complete:';
let lessonIds = [];
let syncing = false;
let dirty = true;

export function markLessonProgress(lesson, format) {
  try { localStorage.setItem(prefix + lesson + ':' + format, 'yes'); } catch { /* Keep progress in the current lesson. */ }
  dirty = true;
  syncLessonProgress();
}

// Coalesce background requests and leave failed work eligible for the next retry.
export function syncLessonProgress() {
  if (!navigator.onLine || !dirty || syncing || !document.documentElement.hasAttribute('data-vercel')) return;
  syncing = true;
  syncOnce().finally(() => { syncing = false; }).catch(() => { dirty = true; });
}

async function syncOnce() {
  const formats = ['picture', 'video', 'activity'];
  if (!lessonIds.length) {
    const response = await fetch('/lessons.json');
    if (!response.ok) throw new Error('Unable to load lessons.');
    lessonIds = (await response.json()).map(lesson => lesson.id);
  }
  await request('/api/session', {});
  const completed = [];
  for (const id of lessonIds) {
    for (const format of formats) if (localStorage.getItem(prefix + id + ':' + format) === 'yes') completed.push([id, format]);
  }
  dirty = false;
  const remote = await request('/api/sync/progress', { completed });
  for (const [lesson, format] of remote.completed) localStorage.setItem(prefix + lesson + ':' + format, 'yes');
  window.dispatchEvent(new Event('lcpc-progress'));
}

window.addEventListener('online', () => { dirty = true; syncLessonProgress(); });
window.addEventListener('storage', event => {
  if (event.key?.startsWith(prefix)) { dirty = true; syncLessonProgress(); }
});
setInterval(syncLessonProgress, 15000);
