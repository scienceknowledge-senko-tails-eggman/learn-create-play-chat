/*
 * Learn Pillar — Post viewer
 * What it does: Shows any topic, article, game, animation, book, board, video or music in one place.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./post-format.js, ./learn-stage.js, ./book-view.js, ./library.js, ../create/composer.js
 */
import { createBoardView } from './board.js';
import { createBookView } from './book-view.js';
import { t } from './i18n.js';
import { createStage, makeButton, makeElement } from './learn-stage.js';
import { fileAddress, fileBlob, fileFamily, saveBlob } from './post-files.js';
import { BLOCKS } from './post-format.js';
import { youtubeFrame, youtubeSelection, youtubeWatchUrl } from './youtube-player.js';

// Browsers allow only a few 3D views at once, so later ones wait for a click.
const LIVE_AT_ONCE = 1;

/* Writes plain text with simple marks: "# heading", "- list", "> quote", **bold** and web links. */
export function writeWords(root, text) {
  let list;
  for (const line of String(text).split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) { list = undefined; continue; }
    // One, two or three "#" signs start a heading.
    const heading = trimmed.match(/^(#{1,3})\s+(.+)/);
    if (trimmed.startsWith('- ')) {
      list ||= root.appendChild(makeElement('ul'));
      addWords(list.appendChild(makeElement('li')), trimmed.slice(2));
      continue;
    }
    list = undefined;
    if (heading) addWords(root.appendChild(makeElement('h' + (heading[1].length + 1))), heading[2]);
    else if (trimmed.startsWith('> ')) addWords(root.appendChild(makeElement('blockquote')), trimmed.slice(2));
    else addWords(root.appendChild(makeElement('p')), trimmed);
  }
}
function addWords(node, text) {
  // Splits out **bold** parts and https links; everything else stays plain text.
  for (const part of text.split(/(\*\*[^*]+\*\*|https:\/\/[^\s<>"]+)/)) {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) node.append(makeElement('strong', part.slice(2, -2)));
    else if (part.startsWith('https://')) {
      const link = makeElement('a', part);
      link.href = part;
      link.rel = 'noopener noreferrer nofollow';
      node.append(link);
    } else node.append(part);
  }
}

export function createQuiz(root, quiz, { onDone } = {}) {
  const box = makeElement('section', undefined, 'quiz');
  box.setAttribute('aria-label', t('Quiz'));
  const answers = makeElement('div', undefined, 'quiz-choices');
  const feedback = makeElement('p', undefined, 'quiz-feedback');
  feedback.setAttribute('role', 'status');
  const question = makeElement('p', quiz.question, 'quiz-question');
  question.dir = 'auto';
  quiz.choices.forEach((choice, i) => {
    if (!choice.trim()) return;
    const button = makeButton(choice, () => {
      const right = i === quiz.correct;
      button.dataset.result = right ? 'right' : 'wrong';
      feedback.textContent = (right ? '✓ ' + t('Correct!') : t('Not quite. Try another one.')) + (quiz.why && right ? ' ' + quiz.why : '');
      feedback.dataset.tone = right ? 'good' : 'try';
      if (!right) return;
      for (const other of answers.children) other.disabled = true;
      onDone?.();
    }, 'quiz-choice');
    button.dir = 'auto';
    answers.append(button);
  });
  box.append(question, answers, feedback);
  root.append(box);
}

function makeYouTube(root, block) {
  const selection = youtubeSelection(block.video, block.list);
  if (!selection) return;
  const holder = makeElement('div', undefined, 'video-holder');
  const start = makeButton('▶ ' + t('Watch the video'), () => holder.replaceChildren(youtubeFrame(selection, block.name || t('YouTube video'))), 'video-start');
  // YouTube is contacted only after this click.
  start.append(makeElement('small', t('Loads from YouTube')));
  holder.append(start);
  const link = makeElement('a', t('Open on YouTube'));
  Object.assign(link, { href: youtubeWatchUrl(selection), target: '_blank', rel: 'noopener noreferrer' });
  root.append(holder, link);
}

async function makeFile(root, block, files) {
  const file = files.find((item) => item.id === block.file);
  if (!file) {
    root.append(makeElement('p', t('This file is not here yet.'), 'post-note'));
    return;
  }
  const family = block.family || fileFamily(file);
  if (['image', 'video', 'audio'].includes(family)) {
    const media = makeElement(family === 'image' ? 'img' : family, undefined, 'post-media');
    if (family === 'image') {
      media.alt = block.words || file.name;
      media.loading = 'lazy';
    } else {
      media.controls = true;
      media.playsInline = true;
      media.preload = 'metadata';
      media.setAttribute('aria-label', block.words || file.name);
    }
    root.append(media);
    fileAddress(file).then((address) => { media.src = address; }).catch(() => { media.replaceWith(makeElement('p', t('This file is unavailable.'), 'post-note')); });
  }
  if (block.words) {
    const words = makeElement('figcaption', block.words);
    words.dir = 'auto';
    root.append(words);
  }
  const download = makeButton('⬇ ' + t('Download {name}', { name: file.name }), async () => {
    download.disabled = true;
    try {
      if (file.blob || file.local || !navigator.onLine) saveBlob(await fileBlob(file), file.name);
      else {
        // The site counts downloads when the file comes from this address.
        const link = makeElement('a');
        link.href = './api/uploads/files/' + encodeURIComponent(file.id);
        link.download = file.name;
        link.click();
      }
    } catch { download.textContent = t('This file is unavailable.'); }
    download.disabled = false;
  }, 'post-download');
  root.append(download);
}

/*
 * Shows `blocks` inside `root`. `files` are { id, name, mediaType, blob? }.
 * Returns { destroy } so 3D views and sounds stop when the page changes.
 */
export function showPost(root, blocks, { files = [], onQuiz } = {}) {
  const parts = [];
  let live = 0;
  // Starts a heavy view now, or puts a start button there for later.
  function later(box, name, start) {
    const run = async () => {
      box.replaceChildren();
      box.setAttribute('aria-busy', 'true');
      try { parts.push(await start(box)); }
      catch { box.append(makeElement('p', t('This part could not open on this device.'), 'post-note')); }
      box.removeAttribute('aria-busy');
    };
    live += 1;
    if (live <= LIVE_AT_ONCE) void run();
    else box.append(makeButton('▶ ' + t('Open: {name}', { name }), run, 'post-start'));
  }
  for (const block of blocks) {
    const box = makeElement(block.type === 'file' ? 'figure' : 'div', undefined, 'post-block is-' + block.type);
    root.append(box);
    if (block.type === 'text') {
      box.dir = 'auto';
      writeWords(box, block.text);
    } else if (block.type === 'quiz') createQuiz(box, block, { onDone: onQuiz });
    else if (block.type === 'youtube') makeYouTube(box, block);
    else if (block.type === 'file') void makeFile(box, block, files);
    else if (block.type === 'book') parts.push(createBookView(box, block));
    else if (block.type === 'board') parts.push(createBoardView(box, block.marks));
    else if (block.type === 'world') later(box, t(BLOCKS.world.name), (place) => createStage(place, { world: block.world, style: block.style || undefined, level: block.level }));
    else if (block.type === 'game' && block.game) {
      later(box, t(BLOCKS.game.name), async (place) => {
        const { buildGameWorld } = await import('./game-maker.js');
        return createStage(place, { makeWorld: buildGameWorld(block.game), style: block.game.style, levels: false, name: 'Game' });
      });
    } else if (block.type === 'scene' && block.project) {
      later(box, t(BLOCKS.scene.name), async (place) => {
        const { createScenePlayer } = await import('./studio-player.js');
        return createScenePlayer(place, block.project, files);
      });
    }
  }
  return {
    destroy() {
      for (const part of parts) part?.destroy?.();
      root.replaceChildren();
    },
  };
}
