import { appLanguage, languages, t } from './i18n.js';
import { createDiscussion } from './discussion.js';
import { downloadLink } from './file-download.js';
import { markLessonProgress, syncLessonProgress } from './learning-progress.js';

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
const preferences = document.querySelector('.preferences');
const music = document.querySelector('#music');
const effects = document.querySelector('#effects');
const reducedMotion = document.querySelector('#reduced-motion');
const audioStatus = document.querySelector('#audio-status');

const backgroundMusic = new Audio('./media/music.ogg');
backgroundMusic.preload = 'none';
backgroundMusic.loop = true;
backgroundMusic.volume = 0.22;
const completionSound = new Audio('./media/complete.ogg');
completionSound.preload = 'none';
completionSound.volume = 0.3;
const completedInPage = new Set();

let lessons = [];
let currentLesson = null;

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function mediaPath(lesson, extension) {
  return './media/' + lesson.id + '.' + extension;
}

function renderCards() {
  for (const lesson of lessons) {
    const card = element('a', undefined, 'subject-card');
    card.href = '#lesson-' + lesson.id;
    const image = element('img', undefined, 'subject-art ' + lesson.color);
    image.src = mediaPath(lesson, 'webp');
    image.loading = 'lazy';
    image.alt = '';
    image.width = 768;
    image.height = 432;
    const info = element('div', undefined, 'card-info');
    info.append(
      element('span', t(lesson.subject), 'card-subject'),
      element('h4', t(lesson.title)),
      element('p', t(lesson.summary))
    );
    const arrow = element('span', '→', 'card-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    card.append(image, info, arrow);
    categories.querySelector('[data-category="' + lesson.category + '"]').append(card);
  }
  categories.hidden = false;
}

function completionKey(lesson, format) {
  return 'one-step:complete:' + lesson.id + ':' + format;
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
    label.textContent = message;
    container.classList.add('step-finished');
    if (animate) status.classList.add('completed-now');
    if (markButton) markButton.hidden = true;
    if (moveFocus) status.focus();
  }

  function complete(moveFocus = false) {
    if (!container.isConnected || isComplete(lesson, format)) return;
    const key = completionKey(lesson, format);
    completedInPage.add(key);
    markLessonProgress(lesson.id, format);
    showComplete(true, moveFocus);
    renderProgress(lesson);
    if (effects.checked) {
      completionSound.currentTime = 0;
      completionSound.play().catch(() => {
        audioStatus.textContent = t('The completion sound could not play.');
      });
    }
  }

  if (isComplete(lesson, format)) showComplete(false, false);
  return { container, complete };
}

function updatePage(moveFocus) {
  if (location.hash === '#lesson-mechanics') history.replaceState(null, '', '#lesson-robotics');
  const hash = location.hash;
  const nextLesson = lessons.find((lesson) => hash === '#lesson-' + lesson.id);
  if (!nextLesson) {
    if (currentLesson) document.title = t('Learn Create Play Chat · Community playground');
    currentLesson = null;
    showDiscussion(null);
    lessonPage.hidden = true;
    lessonPanel.replaceChildren();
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

  currentLesson = nextLesson;
  showDiscussion({ lesson: nextLesson.id });
  lessonHeader.className = 'lesson-header ' + currentLesson.color;
  document.querySelector('#lesson-subject').textContent = t(currentLesson.subject);
  lessonTitle.textContent = t(currentLesson.title);
  document.querySelector('#lesson-summary').textContent = t(currentLesson.summary);
  lessonPanel.hidden = true;
  lessonPanel.replaceChildren();
  formatButtons.forEach((button) => button.setAttribute('aria-pressed', 'false'));
  renderProgress(currentLesson);
  library.hidden = true;
  lessonPage.hidden = false;
  document.title = t(currentLesson.title) + ' · Learn Create Play Chat';
  window.scrollTo(0, 0);
  lessonTitle.focus({ preventScroll: true });
}

function renderPicture(lesson) {
  const figure = element('figure');
  const picture = element('img');
  picture.src = mediaPath(lesson, 'webp');
  picture.alt = '';
  picture.width = 768;
  picture.height = 432;
  figure.append(picture, element('figcaption', t(lesson.picture)));
  lessonPanel.append(element('h3', t('See the idea')), figure, element('p', t(lesson.idea)));
  lessonPanel.append(element('p', t(lesson.example)));
  const downloads = element('div', undefined, 'tool-actions');
  downloads.append(downloadLink(mediaPath(lesson, 'webp'), t('Download picture')));
  lessonPanel.append(downloads);
}

function renderVideo(lesson, complete) {
  const video = element('video');
  video.controls = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.poster = mediaPath(lesson, 'webp');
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
  lessonPanel.append(element('h3', t('Watch the idea')), video, downloads, transcript);
}

function makeRobotModel() {
  const model = element('div', undefined, 'robot-model');
  const track = element('div', undefined, 'robot-track');
  track.setAttribute('aria-hidden', 'true');
  const robot = element('img');
  robot.src = './media/robot.webp';
  robot.alt = '';
  track.append(robot, element('span', undefined, 'robot-obstacle'));

  const run = element('button', t('Run the robot'), 'activity-choice');
  run.type = 'button';
  const position = element('p', t('Use the button to try the stop rule.'), 'robot-position');
  position.setAttribute('role', 'status');
  run.addEventListener('click', () => {
    const stopped = track.classList.toggle('robot-stopped');
    run.textContent = stopped ? t('Reset the robot') : t('Run the robot');
    position.textContent = stopped ? t('The sensor detects the block. The robot stops before it hits the block.') : t('The robot is ready to move again.');
  });
  model.append(track, run, position);
  return model;
}

function renderActivity(lesson, complete) {
  const options = element('div', undefined, 'activity-options');
  options.setAttribute('role', 'group');
  options.setAttribute('aria-labelledby', 'activity-prompt');
  const prompt = element('p', t(lesson.prompt));
  prompt.id = 'activity-prompt';
  const feedback = element('div', undefined, 'activity-feedback');
  feedback.setAttribute('role', 'status');

  for (const [index, [label, explanation]] of lesson.choices.entries()) {
    const button = element('button', t(label), 'activity-choice');
    button.type = 'button';
    button.setAttribute('aria-pressed', 'false');
    button.addEventListener('click', () => {
      for (const option of options.children) {
        option.setAttribute('aria-pressed', String(option === button));
      }
      feedback.textContent = t(explanation);
      feedback.classList.add('revealed');
      if (index === lesson.correct) complete();
    });
    options.append(button);
  }

  lessonPanel.append(element('h3', t('Try the idea')));
  if (lesson.id === 'robotics') lessonPanel.append(makeRobotModel());
  lessonPanel.append(prompt, options, feedback);
}

const renderFormat = { picture: renderPicture, video: renderVideo, activity: renderActivity };
for (const button of formatButtons) {
  button.addEventListener('click', () => {
    if (!currentLesson || button.getAttribute('aria-pressed') === 'true') return;
    formatButtons.forEach((option) => option.setAttribute('aria-pressed', String(option === button)));
    lessonPanel.querySelector('video')?.pause();
    lessonPanel.replaceChildren();
    const format = button.dataset.format;
    const { container, complete } = completionControls(currentLesson, format);
    renderFormat[format](currentLesson, complete);
    if (currentLesson.source) {
      const [label, href] = currentLesson.source;
      const source = element('a', t(label), 'lesson-source');
      source.href = href;
      lessonPanel.append(source);
    }
    lessonPanel.append(container);
    lessonPanel.hidden = false;
  });
}

music.addEventListener('change', async () => {
  audioStatus.textContent = '';
  if (!music.checked) {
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

const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
reducedMotion.checked = motionPreference.matches;
function updateMotion() {
  document.documentElement.toggleAttribute('data-reduced-motion', reducedMotion.checked);
}
reducedMotion.addEventListener('change', updateMotion);
motionPreference.addEventListener('change', () => {
  reducedMotion.checked = motionPreference.matches;
  updateMotion();
});
updateMotion();

preferences.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && preferences.open) {
    preferences.open = false;
    preferences.querySelector('summary').focus();
  }
});

document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  const main = document.querySelector('#main');
  main.focus({ preventScroll: true });
  main.scrollIntoView();
});

window.addEventListener('hashchange', () => updatePage(true));
async function initialize() {
  try {
    const response = await fetch('./lessons.json');
    if (!response.ok) throw new Error('Library request failed.');
    lessons = await response.json();
    renderCards();
    updatePage(false);
  } catch {
    const error = document.querySelector('#load-error');
    error.textContent = t('The lesson list could not load. Refresh the page to try again.');
    error.hidden = false;
  }
}
initialize();

window.addEventListener('lcpc-progress', () => { if (currentLesson) renderProgress(currentLesson); });
syncLessonProgress();
