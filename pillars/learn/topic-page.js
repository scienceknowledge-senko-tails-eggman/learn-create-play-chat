/*
 * Learn Pillar — Topic page
 * What it does: Shows one topic on one page: the living world, the idea, a quiz, a video and what others made.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./library.js, ./learn-stage.js, ./post-viewer.js, ./lessons.json, ./learning-progress.js
 */
import { request } from './api.js';
import { createBookView } from './book-view.js';
import { t } from './i18n.js';
import { createStage, makeButton, makeElement } from './learn-stage.js';
import { lessonCompleted, markLessonProgress } from './learning-progress.js';
import { postCard } from './post-card.js';
import { createQuiz, showPost } from './post-viewer.js';
import { LEVELS } from './world-game.js';

// Each part of a topic uses one of the saved progress records that already existed.
const PARTS = [['video', 'Story'], ['activity', 'Game'], ['picture', 'Quiz']];
const LEVEL_KEY = 'lcpc:topic-level';
const recordId = (lesson, level) => (level === 'easy' ? lesson.id : lesson.id + ':' + level);
const doneParts = (lesson, level) => PARTS.filter(([format]) => lessonCompleted(recordId(lesson, level), format)).length;

export function topicBadge(lesson) {
  const done = LEVELS.reduce((sum, level) => sum + doneParts(lesson, level), 0);
  const total = PARTS.length * LEVELS.length;
  if (!done) return '';
  return done === total ? '✓ ' + t('All done') : t('{n} of {total} done', { n: done, total });
}
function savedLevel() {
  const asked = new URLSearchParams(location.search).get('level');
  try { return LEVELS.includes(asked) ? asked : sessionStorage.getItem(LEVEL_KEY) || 'easy'; } catch { return 'easy'; }
}

export function showTopic(root, lesson, { session }) {
  let level = savedLevel();
  let book = null;
  const box = makeElement('div', undefined, 'topic-page');
  const steps = makeElement('ul', undefined, 'topic-steps');
  steps.setAttribute('aria-label', t('Your progress'));
  const cards = makeElement('div', undefined, 'topic-cards');
  root.append(box);

  function showProgress() {
    steps.replaceChildren(...PARTS.map(([format, name]) => {
      const done = lessonCompleted(recordId(lesson, level), format);
      const step = makeElement('li', `${done ? '✓' : '○'} ${t(name)}`);
      step.classList.toggle('is-done', done);
      if (done) step.setAttribute('aria-label', t('{part}: done', { part: t(name) }));
      return step;
    }));
  }
  function finish(format) {
    markLessonProgress(recordId(lesson, level), format);
    showProgress();
  }

  function showWords() {
    const words = level === 'easy' ? lesson : lesson.levels[level];
    book?.destroy();
    book = null;
    const idea = makeElement('section', undefined, 'topic-card');
    idea.append(makeElement('h2', t(words.title)), makeElement('p', t(words.idea), 'topic-idea'));
    const tools = makeElement('div', undefined, 'post-tools');
    if ('speechSynthesis' in window) {
      tools.append(makeButton('🔈 ' + t('Read aloud'), () => {
        speechSynthesis.cancel();
        const speech = new SpeechSynthesisUtterance(t(words.title) + '. ' + t(words.idea));
        speech.lang = document.documentElement.lang || 'en';
        speechSynthesis.speak(speech);
      }));
    }
    const bookPlace = makeElement('div');
    tools.append(makeButton('📖 ' + t('Read as a 3D book'), () => {
      if (book) { book.destroy(); book = null; return; }
      const pages = [lesson, lesson.levels.medium, lesson.levels.hard].flatMap((part) => [{ body: `# ${t(part.title)}\n${t(part.idea)}` }]);
      pages.splice(1, 0, { body: lesson.frames.map((line) => t(line)).join('\n\n') });
      book = createBookView(bookPlace, { title: t(lesson.title), colour: '#6d5bff', pages });
      bookPlace.scrollIntoView({ block: 'nearest' });
    }));
    idea.append(tools);
    if (lesson.source) {
      const source = makeElement('a', t('Source: {name}', { name: t(lesson.source[0]) }), 'topic-source');
      Object.assign(source, { href: lesson.source[1], target: '_blank', rel: 'noopener noreferrer' });
      idea.append(source);
    }
    const quiz = makeElement('section', undefined, 'topic-card');
    quiz.append(makeElement('h2', t('Quick quiz')));
    createQuiz(quiz, { question: t(words.prompt), choices: words.choices.map(([label]) => t(label)), correct: words.correct, why: t(words.choices[0][1]) }, { onDone: () => finish('picture') });
    const video = makeElement('section', undefined, 'topic-card');
    video.append(makeElement('h2', t('Watch')));
    showPost(video, [{ id: 'watch', type: 'youtube', video: lesson.youtube.id, list: '', name: lesson.youtube.title }]);
    video.append(makeElement('p', `${lesson.youtube.title} · ${lesson.youtube.channel}`, 'post-note'));
    cards.replaceChildren(idea, quiz, video, bookPlace);
  }

  const stage = createStage(box, {
    world: lesson.id, level, story: lesson.frames, startWith: 'story',
    onLevel(next) {
      level = next;
      try { sessionStorage.setItem(LEVEL_KEY, next); } catch { /* The level still works for this page. */ }
      showProgress();
      showWords();
    },
    onWin: () => finish('activity'),
    onStory: () => finish('video'),
  });
  box.append(steps, cards);
  showProgress();
  showWords();

  const community = makeElement('section', undefined, 'topic-community');
  box.append(community);
  // Shows what other people shared about the same subject.
  Promise.resolve(session).then(() => request('/api/uploads?' + new URLSearchParams({ scope: 'public', q: '', kind: '', subject: lesson.subject, sort: 'likes', offset: 0 }))).then(({ entries }) => {
    if (!entries.length) return;
    community.append(makeElement('h2', t('Made by the community')));
    const grid = makeElement('div', undefined, 'post-grid');
    grid.append(...entries.slice(0, 6).map((entry) => postCard(entry, { href: '#entry=' + encodeURIComponent(entry.id) })));
    community.append(grid);
  }).catch(() => {});

  return {
    showProgress,
    destroy() {
      globalThis.speechSynthesis?.cancel();
      book?.destroy();
      stage.destroy();
      box.remove();
    },
  };
}
