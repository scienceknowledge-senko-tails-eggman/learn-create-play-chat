import { request } from './api.js';

const prefix = 'one-step:complete:';
let lessonIds = [];
let sync;
let dirty = true;

export function markLessonProgress(lesson, format) {
  try { localStorage.setItem(prefix + lesson + ':' + format, 'yes'); } catch { /* Keep progress in the current lesson. */ }
  dirty = true;
  syncLessonProgress();
}

export async function syncLessonProgress() {
  if (!navigator.onLine || !dirty || sync || !document.documentElement.hasAttribute('data-vercel')) return;
  sync = (async () => {
    const formats = ['picture', 'video', 'activity'];
    if (!lessonIds.length) {
      const response = await fetch('/lessons.json');
      if (!response.ok) return;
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
  })();
  try { await sync; }
  catch { dirty = true; }
  finally { sync = null; }
}

window.addEventListener('online', () => { dirty = true; syncLessonProgress(); });
window.addEventListener('storage', event => {
  if (event.key?.startsWith(prefix)) { dirty = true; syncLessonProgress(); }
});
setInterval(syncLessonProgress, 15000);
