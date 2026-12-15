/*
 * Learn Pillar — Main Lesson Library
 * What it does: Loads lessons across easy, medium, and hard levels, tracks
 * progress, and opens inline discussions and videos.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./lessons.json, ./learning-progress.js, ./discussion.js
 */

import { appLanguage, languages, localizedLink, t } from './i18n.js';
import { createDiscussion } from './discussion.js';
import { downloadLink } from './file-download.js';
import { markLessonProgress, syncLessonProgress } from './learning-progress.js';
import { youtubeFrame, youtubeSelection, youtubeWatchUrl } from './youtube-player.js';

const showDiscussion = document.documentElement.hasAttribute('data-pages')
  ? () => {} : createDiscussion(document.querySelector('#entry-discussion'));
const library = document.querySelector('#library');
const lessonPage = document.querySelector('#lesson');
const lessonTitle = document.querySelector('#lesson-title');
const lessonHeader = document.querySelector('#lesson-header');
const lessonPanel = document.querySelector('#lesson-panel');
const progressLabel = document.querySelector('#lesson-progress');
const categories = document.querySelector('#subject-categories');
const formatButtons = document.querySelectorAll('[data-format]');
const music = document.querySelector('#music');
const effects = document.querySelector('#effects');
const audioStatus = document.querySelector('#audio-status');

const backgroundMusic = new Audio('./media/music.ogg');
backgroundMusic.preload = 'none';
backgroundMusic.loop = true;
backgroundMusic.volume = 0.22;
const completionSound = new Audio('./media/complete.ogg');
completionSound.preload = 'none';
completionSound.volume = 0.3;
const completedInPage = new Set();
let releaseModel;
let refreshCompletion;

let lessons = [];
let currentLesson = null;
let renderedHash;
const levels = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
function routeLevel() {
  const value = new URLSearchParams(location.search).get('level');
  return Object.hasOwn(levels, value) ? value : 'easy';
}
let level = routeLevel();

function atLevel(lesson) {
  const variant = lesson.levels?.[level];
  return {
    ...lesson, ...variant,
    progressId: variant ? lesson.id + ':' + level : lesson.id,
    level,
  };
}

function lessonTool(route, lesson) {
  const query = new URLSearchParams({ lesson: lesson.id, level: lesson.level });
  return localizedLink('./' + route + '.html?' + query);
}

function photoPath(lesson) {
  return './media/topic-photos/' + lesson.id + '.webp';
}

function renderPhoto(lesson) {
  const image = lessonHeader.querySelector('img');
  image.src = photoPath(lesson);
  image.alt = t(lesson.photo.alt);
  const caption = lessonHeader.querySelector('figcaption');
  const author = element('a', lesson.photo.author);
  author.href = lesson.photo.page;
  caption.replaceChildren(author, ' · ');
  if (lesson.photo.terms) {
    const license = element('a', lesson.photo.license);
    license.href = lesson.photo.terms;
    caption.append(license);
  } else caption.append(lesson.photo.license);
  caption.append(' · ', t('Cropped'));
}

function selectLevel(value) {
  if (value === level) return;
  const url = new URL(location.href);
  url.searchParams.set('level', value);
  history.replaceState(history.state, '', url);
  applyLevel();
}

function applyLevel() {
  level = routeLevel();
  for (const button of document.querySelectorAll('[data-lesson-level]')) {
    button.setAttribute('aria-pressed', String(button.dataset.lessonLevel === level));
  }
  refreshCards();
  if (!currentLesson) return;
  const base = lessons.find(item => item.id === currentLesson.id);
  currentLesson = atLevel(base);
  renderLessonHeading();
  renderProgress(currentLesson);
  const active = [...formatButtons].find(button => button.getAttribute('aria-pressed') === 'true');
  if (active) showFormat(active);
}

function renderLessonHeading() {
  lessonTitle.textContent = t(currentLesson.title);
  document.querySelector('#lesson-summary').textContent = t(currentLesson.summary);
  document.title = lessonTitle.textContent + ' · Learn Create Play Chat';
}

for (const picker of document.querySelectorAll('.level-picker')) {
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', t('Difficulty'));
  picker.append(element('strong', t('Difficulty')));
  for (const [value, name] of Object.entries(levels)) {
    const button = element('button', t(name));
    button.type = 'button';
    button.dataset.lessonLevel = value;
    button.setAttribute('aria-pressed', String(level === value));
    button.addEventListener('click', () => selectLevel(value));
    picker.append(button);
  }
}

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function mediaPath(lesson, extension) {
  return './media/' + lesson.id + '.' + extension;
}

function setupIdeas() {
  const link = document.querySelector('#idea-link');
  const shuffle = document.querySelector('#shuffle-idea');
  const choices = [
    ['Play chess', './games.html#chess'],
    ['Solve a Sudoku', './games.html#sudoku'],
    ['Play Solitaire', './games.html#solitaire'],
  ];
  if (document.documentElement.hasAttribute('data-vercel')) {
    choices.push(['Make a beat', './media.html'], ['Listen to music', './music.html'],
      ['Explore the Commons', './commons.html']);
  }
  const topics = lessons.map(lesson => [lesson.subject, '#lesson-' + lesson.id]);
  // Alternate lessons and other activities so the larger library never dominates.
  let pool = Math.random() < .5 ? topics : choices;
  const decks = new Map([[topics, []], [choices, []]]);
  function suggest() {
    const deck = decks.get(pool);
    if (!deck.length) deck.push(...pool);
    const [[title, href]] = deck.splice(Math.floor(Math.random() * deck.length), 1);
    link.href = href;
    link.textContent = t(title);
    pool = pool === topics ? choices : topics;
  }
  if (!topics.length) return;
  suggest();
  shuffle.addEventListener('click', suggest);
  document.querySelector('.idea-strip').hidden = false;
}

const cardProgress = new Map();

function renderCards() {
  for (const lesson of lessons) {
    const card = element('a', undefined, 'subject-card');
    card.href = '#lesson-' + lesson.id;
    const image = element('img', undefined, 'subject-art ' + lesson.color);
    image.src = photoPath(lesson);
    image.loading = 'lazy';
    image.alt = '';
    image.width = 960;
    image.height = 540;
    const info = element('div', undefined, 'card-info');
    info.append(
      element('span', t(lesson.subject), 'card-subject'),
      element('h4', t(lesson.title)),
      element('p', t(lesson.summary))
    );
    const arrow = element('span', '→', 'card-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    const footer = element('span', undefined, 'card-footer');
    const progress = element('span', undefined, 'card-progress');
    cardProgress.set(lesson, { progress, title: info.querySelector('h4'), summary: info.querySelector('p') });
    footer.append(progress, arrow);
    card.append(image, info, footer);
    categories.querySelector('[data-category="' + lesson.category + '"]').append(card);
  }
  refreshCards();
  categories.hidden = false;
}

function completionKey(lesson, format) {
  return 'one-step:complete:' + lesson.progressId + ':' + format;
}

function isComplete(lesson, format) {
  const key = completionKey(lesson, format);
  if (completedInPage.has(key)) return true;
  try {
    return localStorage.getItem(key) === 'yes';
  } catch {
    return false;
  }
}

function refreshCards() {
  for (const [base, { progress, title, summary }] of cardProgress) {
    const lesson = atLevel(base);
    title.textContent = t(lesson.title);
    summary.textContent = t(lesson.summary);
    const n = [...formatButtons].filter(button => isComplete(lesson, button.dataset.format)).length;
    progress.hidden = !n;
    progress.classList.toggle('finished', n === formatButtons.length);
    progress.textContent = n === formatButtons.length ? '✓ ' + t('Lesson complete')
      : t('{n} of {total} formats complete', { n, total: formatButtons.length });
  }
}

function renderProgress(lesson) {
  let completed = 0;
  for (const button of formatButtons) {
    const done = isComplete(lesson, button.dataset.format);
    button.querySelector('.format-done').hidden = !done;
    if (done) completed += 1;
  }
  progressLabel.textContent = t('{n} of {total} formats complete', { n: completed, total: formatButtons.length });
}

function completionControls(lesson, format) {
  const container = element('div', undefined, 'step-footer');
  const names = { picture: t('Picture complete'), video: t('Video complete'), activity: t('Activity complete') };
  const message = names[format];
  const status = element('div', undefined, 'completion-status');
  status.setAttribute('role', 'status');
  status.tabIndex = -1;
  const check = element('span', '✓', 'completion-check');
  check.hidden = true;
  check.setAttribute('aria-hidden', 'true');
  const label = element('span');
  status.append(check, label);
  container.append(status);

  let markButton;
  if (format !== 'activity') {
    const marks = { picture: t('Mark picture complete'), video: t('Mark video complete') };
    markButton = element('button', marks[format], 'activity-choice');
    markButton.type = 'button';
    markButton.addEventListener('click', () => complete(true));
    container.prepend(markButton);
  }

  function showComplete(animate, moveFocus) {
    check.hidden = false;
    container.classList.add('step-finished');
    if (animate) status.classList.add('completed-now');
    if (markButton) markButton.hidden = true;
    const next = [...formatButtons].find(button => !isComplete(lesson, button.dataset.format));
    const target = next?.dataset.format || 'subjects';
    if (container.dataset.next === target) return;
    container.dataset.next = target;
    label.textContent = next ? message : t('Lesson complete');
    container.querySelector('[data-followup]')?.remove();
    if (next) {
      const action = element('button', next.firstChild.textContent.trim(), 'activity-choice');
      action.type = 'button';
      action.dataset.followup = '';
      action.addEventListener('click', () => {
        next.click();
        next.focus();
        next.scrollIntoView({ block: 'center' });
      });
      container.append(action);
    } else {
      const back = element('a', t('All subjects'), 'back-link');
      back.href = '#subjects';
      back.dataset.followup = '';
      container.append(back);
    }
    if (moveFocus) status.focus();
  }

  function complete(moveFocus = false) {
    if (!container.isConnected || isComplete(lesson, format)) return;
    const key = completionKey(lesson, format);
    completedInPage.add(key);
    markLessonProgress(lesson.progressId, format);
    showComplete(true, moveFocus);
    renderProgress(lesson);
    if (effects.checked && !document.documentElement.hasAttribute('data-quiet-effects')) {
      completionSound.currentTime = 0;
      completionSound.play().catch(() => {
        audioStatus.textContent = t('The completion sound could not play.');
      });
    }
  }

  refreshCompletion = () => {
    if (isComplete(lesson, format)) showComplete(false, false);
  };
  refreshCompletion();
  return { container, complete };
}

function updatePage(moveFocus) {
  refreshCompletion = undefined;
  releaseModel?.();
  releaseModel = undefined;
  if (location.hash === '#lesson-mechanics') history.replaceState(null, '', '#lesson-robotics');
  const hash = location.hash;
  renderedHash = hash;
  const nextLesson = lessons.find((lesson) => hash === '#lesson-' + lesson.id);
  if (!nextLesson) {
    delete document.documentElement.dataset.experienceMode;
    if (currentLesson) document.title = t('Learn Create Play Chat · Community playground');
    currentLesson = null;
    showDiscussion(null);
    lessonPage.hidden = true;
    lessonPanel.replaceChildren();
    refreshCards();
    library.hidden = false;
    if (hash === '#subjects') {
      const subjects = document.querySelector('#subjects');
      if (moveFocus) subjects.focus({ preventScroll: true });
      subjects.scrollIntoView();
    } else if (moveFocus && !hash) {
      document.querySelector('#library-title').focus();
    }
    return;
  }

  currentLesson = atLevel(nextLesson);
  renderPhoto(currentLesson);
  document.documentElement.dataset.experienceMode = 'lesson';
  showDiscussion({ lesson: nextLesson.id });
  lessonHeader.className = 'lesson-header ' + currentLesson.color;
  document.querySelector('#lesson-subject').textContent = t(currentLesson.subject);
  renderLessonHeading();
  lessonPanel.hidden = true;
  lessonPanel.replaceChildren();
  formatButtons.forEach((button) => button.setAttribute('aria-pressed', 'false'));
  renderProgress(currentLesson);
  library.hidden = true;
  lessonPage.hidden = false;
  window.scrollTo(0, 0);
  lessonTitle.focus({ preventScroll: true });
}

function appendReading(lesson) {
  const reading = element('div', undefined, 'lesson-reading');
  reading.append(element('p', t(lesson.idea)));
  if (lesson.steps) {
    const steps = element('ol');
    for (const step of lesson.steps) steps.append(element('li', t(step)));
    reading.append(steps);
  }
  reading.append(element('strong', t('Example')), element('p', t(lesson.example)));
  lessonPanel.append(reading);
}

function renderPicture(lesson) {
  const figure = element('figure');
  const picture = element('img');
  picture.src = mediaPath(lesson, 'webp');
  picture.alt = '';
  picture.width = 768;
  picture.height = 432;
  figure.append(picture, element('figcaption', t(lesson.picture)));
  lessonPanel.append(element('h3', t('See the idea')));
  const lab = element('div');
  lessonPanel.append(lab, figure);
  if (document.documentElement.hasAttribute('data-vercel')) {
    import('./lesson-lab.js').then(({addLessonModel}) => {
      if (!lab.isConnected) return;
      releaseModel = addLessonModel(lab, lesson);
      if (lab.childElementCount) {
        const reference = element('details', undefined, 'lesson-reference');
        reference.append(element('summary', t('Reference illustration')));
        figure.replaceWith(reference);
        reference.append(figure);
      }
    }).catch(() => {});
  }
  appendReading(lesson);
  const downloads = element('div', undefined, 'tool-actions');
  downloads.append(downloadLink(mediaPath(lesson, 'webp'), t('Download picture')));
  lessonPanel.append(downloads);
}

function renderCustomVideo(root, lesson, complete) {
  const video = element('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.poster = photoPath(lesson);
  video.src = mediaPath(lesson, 'mp4');
  video.addEventListener('ended', () => complete());
  video.setAttribute('aria-label', t('Video: {title}', { title: t(lesson.title) }));
  const captions = element('track');
  captions.kind = 'captions';
  captions.label = languages[appLanguage];
  captions.srclang = appLanguage;
  captions.src = appLanguage === 'en' ? mediaPath(lesson, 'vtt') : './i18n/captions/' + appLanguage + '/' + lesson.id + '.vtt';
  captions.default = true;
  video.append(captions);

  const transcript = element('details');
  const summary = element('summary', t('Read the transcript'));
  const lines = element('ol');
  lines.append(...lesson.frames.map((line) => element('li', t(line))));
  transcript.append(summary, lines);
  const downloads = element('div', undefined, 'tool-actions');
  downloads.append(downloadLink(mediaPath(lesson, 'mp4'), t('Download video')),
    downloadLink(captions.src, t('Download captions'), lesson.id + '-' + appLanguage + '.vtt'));
  root.append(video, downloads, transcript);
}

function renderVideo(lesson, complete) {
  const selection = youtubeSelection(lesson.youtube?.id);
  const heading = element('h3', t('Watch the idea'));
  const player = element('section', undefined, 'lesson-video-choice');
  player.setAttribute('aria-label', t('Lesson video'));
  lessonPanel.append(heading);
  if (!selection) {
    renderCustomVideo(player, lesson, complete);
    lessonPanel.append(player);
    return;
  }

  const options = element('div', undefined, 'tool-actions lesson-video-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-label', t('Video source'));
  const youtube = element('button', 'YouTube', 'tool-button');
  const custom = element('button', t('Custom video'), 'tool-button');
  youtube.type = custom.type = 'button';
  options.append(youtube, custom);
  lessonPanel.append(options, player);

  function choose(useYouTube) {
    youtube.setAttribute('aria-pressed', String(useYouTube));
    custom.setAttribute('aria-pressed', String(!useYouTube));
    player.querySelector('video')?.pause();
    player.replaceChildren();
    if (!useYouTube) {
      renderCustomVideo(player, lesson, complete);
      return;
    }

    const { title, channel } = lesson.youtube;
    const credits = element('p', `${title} · ${channel}`, 'youtube-credit');
    const actions = element('div', undefined, 'tool-actions');
    const link = element('a', t('Open on YouTube'), 'tool-button');
    link.href = youtubeWatchUrl(selection);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    actions.append(link);
    if (document.documentElement.hasAttribute('data-vercel')) {
      const watch = element('a', t('Watch together'), 'tool-button');
      watch.href = lessonTool('youtube', lesson);
      actions.append(watch);
    }
    const embed = element('div', undefined, 'youtube-stage');
    embed.append(youtubeFrame(selection, title));
    player.append(credits, embed, actions);
  }

  youtube.addEventListener('click', () => { if (youtube.getAttribute('aria-pressed') !== 'true') choose(true); });
  custom.addEventListener('click', () => { if (custom.getAttribute('aria-pressed') !== 'true') choose(false); });
  choose(navigator.onLine);
}

function renderActivity(lesson, complete) {
  const prompt = element('p', t(lesson.prompt));
  const instructions = element('p', t('Drag a tile onto the workbench, or select a tile and use the Place button.'));
  const tray = element('div', undefined, 'lesson-tile-tray');
  const surface = element('div', undefined, 'lesson-drop-surface');
  const placed = element('div', t('Drop a tile here'), 'lesson-placed');
  const feedback = element('p', undefined, 'activity-feedback');
  feedback.setAttribute('role', 'status');
  let selected = -1;
  const tiles = [];
  const place = element('button', t('Place selected tile'), 'activity-choice');
  place.type = 'button';
  place.disabled = true;
  function choose(index) {
    selected = index;
    tiles.forEach((tile, n) => tile.setAttribute('aria-pressed', String(n === index)));
    place.disabled = false;
  }
  function apply(index) {
    if (!lesson.choices[index]) return;
    choose(index);
    placed.textContent = t(lesson.choices[index][0]);
    surface.dataset.result = index === lesson.correct ? 'correct' : 'retry';
    feedback.textContent = t(lesson.choices[index][1]);
    if (index === lesson.correct) complete();
  }
  for (const [index, [label]] of lesson.choices.entries()) {
    const tile = element('button', t(label), 'activity-choice lesson-tile');
    tile.type = 'button';
    tile.setAttribute('aria-pressed', 'false');
    tile.addEventListener('click', () => choose(index));
    let ghost;
    let pointer;
    let origin;
    tile.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      origin = [event.clientX, event.clientY];
      pointer = event.pointerId;
      tile.setPointerCapture(pointer);
    });
    tile.addEventListener('pointermove', event => {
      if (event.pointerId !== pointer) return;
      if (!ghost && Math.hypot(event.clientX-origin[0],event.clientY-origin[1]) > 8) {
        ghost = element('span', t(label), 'lesson-drag-ghost');
        ghost.setAttribute('aria-hidden','true');
        document.body.append(ghost);
        choose(index);
      }
      if (ghost) {
        ghost.style.left = event.clientX + 'px';
        ghost.style.top = event.clientY + 'px';
      }
    });
    tile.addEventListener('pointerup', event => {
      if (ghost) {
        const target = document.elementFromPoint(event.clientX,event.clientY);
        if (surface.contains(target)) apply(index);
        ghost.remove();
        ghost = undefined;
      }
      pointer = undefined;
    });
    tile.addEventListener('lostpointercapture', () => {
      pointer = undefined;
      ghost?.remove();
      ghost = undefined;
    });
    tiles.push(tile);
    tray.append(tile);
  }
  place.addEventListener('click', () => apply(selected));
  surface.append(placed,place);
  lessonPanel.append(element('h3', t('Try the idea')), prompt, instructions, tray, surface, feedback);
  const hint = element('details');
  hint.append(element('summary', t('Review the idea')), element('p', t(lesson.idea)));
  lessonPanel.append(hint);
}

const renderFormat = { picture: renderPicture, video: renderVideo, activity: renderActivity };
for (const button of formatButtons) {
  button.addEventListener('click', () => {
    if (!currentLesson || button.getAttribute('aria-pressed') === 'true') return;
    showFormat(button);
  });
}

function showFormat(button) {
  formatButtons.forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
  releaseModel?.();
  releaseModel = undefined;
  lessonPanel.querySelector('video')?.pause();
  lessonPanel.replaceChildren();
  const format = button.dataset.format;
  document.documentElement.dataset.experienceMode = format;
  const { container, complete } = completionControls(currentLesson, format);
  renderFormat[format](currentLesson, complete);
  if (format === 'video') appendReading(currentLesson);
  if (currentLesson.source) {
    const [label, href] = currentLesson.source;
    const source = element('a', t(label), 'lesson-source');
    source.href = href;
    lessonPanel.append(source);
  }
  lessonPanel.append(container);
  if (document.documentElement.hasAttribute('data-vercel')) {
    const tools = element('div', undefined, 'tool-actions');
    for (const [route,label] of [['books','Read as a 3D book'],['dashboards','Explore lesson data']]) {
      const link = element('a', t(label), 'tool-button');
      link.href = lessonTool(route, currentLesson);
      tools.append(link);
    }
    lessonPanel.append(tools);
  }
  lessonPanel.hidden = false;
}

window.addEventListener('lcpc-accessibility', event => {
  if (event.detail === 'quiet-effects' && document.documentElement.hasAttribute('data-quiet-effects')) completionSound.pause();
  if (event.detail === 'music-off' && document.documentElement.hasAttribute('data-music-off')) {
    music.checked=false;
    backgroundMusic.pause();
  }
});
window.addEventListener('lcpc-provider-music', () => {
  music.checked = false;
  backgroundMusic.pause();
});
music.addEventListener('change', async () => {
  audioStatus.textContent = '';
  if (!music.checked || document.documentElement.hasAttribute('data-music-off')) {
    backgroundMusic.pause();
    return;
  }
  try {
    await backgroundMusic.play();
  } catch {
    if (music.checked) audioStatus.textContent = t('Background music could not play.');
    music.checked = false;
  }
});

effects.addEventListener('change', () => {
  audioStatus.textContent = '';
  if (!effects.checked) completionSound.pause();
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  const main = document.querySelector('#main');
  main.focus({ preventScroll: true });
  main.scrollIntoView();
});

// History traversal can change both query and fragment without firing hashchange.
function followRoute() {
  if (routeLevel() !== level) applyLevel();
  if (renderedHash !== location.hash) updatePage(true);
}
window.addEventListener('popstate', followRoute);
window.addEventListener('hashchange', followRoute);
async function initialize() {
  try {
    const response = await fetch('./lessons.json');
    if (!response.ok) throw new Error('Library request failed.');
    lessons = await response.json();
    renderCards();
    updatePage(false);
    setupIdeas();
  } catch {
    const error = document.querySelector('#load-error');
    error.textContent = t('The lesson list could not load. Refresh the page to try again.');
    error.hidden = false;
  }
}
initialize().catch(console.error);

function refreshProgress() {
  if (currentLesson) {
    renderProgress(currentLesson);
    refreshCompletion?.();
  } else refreshCards();
}
window.addEventListener('lcpc-progress', refreshProgress);
window.addEventListener('storage', event => {
  if (event.key?.startsWith('one-step:complete:')) refreshProgress();
});
syncLessonProgress();
