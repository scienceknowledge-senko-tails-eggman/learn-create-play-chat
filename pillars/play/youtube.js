/*
 * Play Pillar — YouTube Watch Room
 * What it does: Loads educational or shared YouTube links inside a clean,
 * distraction-free player with source attribution.
 * Branch: pillar/play (merges to main)
 * Connects to: ./youtube.html, ./youtube-player.js, ./i18n.js
 */

import { localizedLink, t } from './i18n.js';
import { parseYouTubeLink, youtubeFrame, youtubeSelection, youtubeWatchUrl } from './youtube-player.js';

const form = document.getElementById('youtube-form');
const picker = document.getElementById('youtube-lesson');
const stage = document.getElementById('youtube-stage');
const title = document.getElementById('youtube-title');
const attribution = document.getElementById('youtube-source');
const external = document.getElementById('youtube-open');
const lessonLink = document.getElementById('youtube-open-lesson');
const clear = document.getElementById('youtube-clear');
const status = document.getElementById('youtube-status');
const placeholder = document.getElementById('youtube-placeholder');
let catalog = [];

function updateRoute(selection, lesson) {
  const url = new URL(location.href);
  for (const key of ['lesson', 'v', 'list']) url.searchParams.delete(key);
  if (lesson) url.searchParams.set('lesson', lesson.id);
  else if (selection) {
    if (selection.video) url.searchParams.set('v', selection.video);
    if (selection.playlist) url.searchParams.set('list', selection.playlist);
  }
  history.replaceState(history.state, '', url);
}

function open(selection, lesson) {
  if (!selection) return;
  const details = lesson?.youtube;
  const label = details?.title || t(selection.video ? 'YouTube video' : 'YouTube playlist');
  title.textContent = label;
  attribution.textContent = details?.channel || '';
  attribution.hidden = !details;
  external.href = youtubeWatchUrl(selection);
  external.hidden = clear.hidden = false;
  lessonLink.hidden = !lesson;
  if (lesson) {
    const level = query.get('level');
    const search = Object.hasOwn(lesson.levels || {}, level) ? '?level=' + level : '';
    lessonLink.href = localizedLink('./' + search + '#lesson-' + encodeURIComponent(lesson.id));
  }
  status.textContent = '';
  stage.replaceChildren(youtubeFrame(selection, label));
  picker.value = lesson?.id || '';
  form.elements.link.value = external.href;
  updateRoute(selection, lesson);
}

form.addEventListener('submit', event => {
  event.preventDefault();
  const selection = parseYouTubeLink(form.elements.link.value);
  if (selection) open(selection);
  else status.textContent = t('Enter a YouTube video or playlist link.');
});

clear.addEventListener('click', () => {
  stage.replaceChildren(placeholder);
  title.textContent = t('YouTube player');
  attribution.hidden = external.hidden = lessonLink.hidden = clear.hidden = true;
  picker.value = form.elements.link.value = '';
  updateRoute(null);
  form.elements.link.focus();
});

function openLesson(id) {
  const lesson = catalog.find(item => item.id === id);
  if (lesson) open(youtubeSelection(lesson.youtube.id), lesson);
}
picker.addEventListener('change', () => openLesson(picker.value));

const query = new URLSearchParams(location.search);
const initialLesson = query.get('lesson');
const initialVideo = youtubeSelection(query.get('v'), query.get('list'));
if (initialVideo) open(initialVideo);
fetch('./lessons.json').then(response => {
  if (!response.ok) throw new Error();
  return response.json();
}).then(lessons => {
  catalog = lessons.filter(lesson => youtubeSelection(lesson.youtube?.id));
  for (const lesson of catalog) picker.add(new Option(t(lesson.subject), lesson.id));
  picker.disabled = false;
  if (initialLesson && !initialVideo && new URLSearchParams(location.search).get('lesson') === initialLesson) openLesson(initialLesson);
}).catch(() => { status.textContent = t('Lesson videos could not load. You can still paste a YouTube link.'); });
