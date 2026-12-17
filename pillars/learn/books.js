/*
 * Learn Pillar — 3D Book Reader & Importer
 * What it does: Imports PDF/EPUB/text books into pages, renders a calm
 * book reader with optional page flips, and saves reading progress.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./book-import.js, ./offline-sync.js, ./api.js
 */

import { request } from './api.js';
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';
import { savedWork, keepWork, supportsSync } from './offline-sync.js';
import { saveFile } from './study-tools.js';
import { importBook, splitPages } from './book-import.js';

const byId = id => document.getElementById(id);
const reader = byId('book-reader');
const sheet = byId('book-page');
const pageNumber = byId('book-page-number');
let book;
let pdf;
let index = 0;
let version = 0;
let openVersion = 0;

function report(message) {
  byId('book-status').textContent = t(message);
}
async function open(next) {
  const attempt = ++openVersion;
  version += 1;
  const previous = pdf;
  pdf = undefined;
  if (previous) await previous.loadingTask.destroy();
  if (attempt !== openVersion) return;
  let source;
  if (next.kind === 'pdf') {
    const library = await import('./vendor/pdf/pdf.mjs');
    const root = new URL('./vendor/pdf/', import.meta.url);
    library.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.mjs',root).href;
    source = await library.getDocument({
      data: await next.file.arrayBuffer(),
      standardFontDataUrl:new URL('standard_fonts/',root).href,
      cMapUrl:new URL('cmaps/',root).href,
      wasmUrl:new URL('wasm/',root).href,
      cMapPacked:true,
      isEvalSupported:false,
    }).promise;
    if (attempt !== openVersion) {
      await source.loadingTask.destroy();
      return;
    }
  }
  pdf = source;
  book = next;
  const count = pdf?.numPages || book.pages.length;
  pageNumber.max = count;
  byId('book-title').textContent = book.title || t('Book reader');
  sheet.replaceChildren();
  reader.hidden = false;
  await turn(0);
}

async function turn(next) {
  if (!book) return;
  const reading = ++version;
  const source = pdf;
  const count = source?.numPages || book.pages.length;
  const selected = Math.max(0, Math.min(count - 1, next));
  index = selected;
  pageNumber.value = selected + 1;
  byId('book-prev').disabled = selected === 0;
  byId('book-next').disabled = selected + 1 === count;
  let page;
  if (source) {
    const record = await source.getPage(selected + 1);
    const base = record.getViewport({ scale:1 });
    const viewport = record.getViewport({ scale:Math.min(1.5,1050 / base.width) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute('aria-label',t('Page {number}', { number:selected + 1 }));
    await record.render({ canvasContext:canvas.getContext('2d'), viewport }).promise;
    if (reading !== version) return;
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = t('Read the page text');
    const words = document.createElement('p');
    words.textContent = (await record.getTextContent()).items.map(item => item.str || '').join(' ');
    details.append(summary, words);
    page = [canvas,details];
  } else {
    page = book.pages[selected].body.split(/\n\s*\n/).map(block => {
      const piece = document.createElement('p');
      piece.textContent = block;
      return piece;
    });
  }
  if (reading !== version) return;
  sheet.replaceChildren(...page);
  sheet.scrollTop = 0;
  byId('book-count').textContent = t('Page {number} of {total}', { number:selected + 1, total:count });
  if (!motionIsReduced()) {
    sheet.animate([{ transform:'rotateY(-32deg)', opacity:.75 },{ transform:'rotateY(0)', opacity:1 }],
      { duration:400, easing:'ease-out' });
  }
}

function action(work) {
  return event => {
    event.preventDefault();
    Promise.resolve().then(work).catch(error => report(error.message || 'This book could not be opened.'));
  };
}
byId('book-create').addEventListener('submit', action(async () => {
  const { title, body } = byId('book-create').elements;
  const pages = splitPages(body.value);
  if (!pages.length) throw new Error('Write at least one page.');
  await open({ kind:'pages', title:title.value.trim(), pages });
  report('Book created.');
}));
byId('book-import').addEventListener('submit',action(async () => {
  report('Opening document…');
  await open(await importBook(byId('book-import').elements.file.files[0]));
  report('Document opened.');
}));
byId('book-prev').addEventListener('click',action(() => turn(index - 1)));
byId('book-next').addEventListener('click',action(() => turn(index + 1)));
pageNumber.addEventListener('change',action(() => turn((Number(pageNumber.value) || 1) - 1)));
reader.addEventListener('keydown',event => {
  if (event.target.matches('#book-prev, #book-next') && ['ArrowLeft','ArrowRight'].includes(event.key)) {
    action(() => turn(index + (event.key === 'ArrowLeft' ? -1 : 1)))(event);
  }
});
byId('book-save').hidden = !supportsSync;
byId('book-save').addEventListener('click',action(async () => {
  await request('/api/session', {});
  await keepWork('book-draft', book);
  report('Book saved on this device.');
}));
byId('book-download').addEventListener('click', () => {
  if (!book) return;
  const output = book.kind === 'pdf' ? book.file : new Blob([JSON.stringify(book)], { type:'application/json' });
  saveFile(output, book.kind === 'pdf' ? book.file.name : book.title + '.json');
});
const LESSONS_TIMEOUT_MS = 15000;
const args = new URLSearchParams(location.search);
const lessonId = args.get('lesson');
if (args.get('source') === 'topic') {
  Promise.resolve().then(() => {
    let entry = null;
    try {
      entry = JSON.parse(sessionStorage.getItem('lcpc:topic-book') || 'null');
      sessionStorage.removeItem('lcpc:topic-book');
    } catch {
      entry = null;
    }
    if (!entry || typeof entry.body !== 'string') throw new Error('Open the topic again to read it as a book.');
    return open({ kind: 'pages', title: entry.title, pages: splitPages(entry.body) });
  }).catch(error => report(error.message));
} else if (lessonId) {
  const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(LESSONS_TIMEOUT_MS) : undefined;
  fetch('./lessons.json', signal ? { signal } : undefined).then(response => {
    if (!response.ok) throw new Error('Lesson unavailable.');
    return response.json();
  }).then(lessons => {
    const lesson = lessons.find(item => item.id === lessonId);
    if (!lesson) return report('Lesson unavailable.');
    const level = args.get('level');
    const content = Object.hasOwn(lesson.levels || {}, level) ? lesson.levels[level] : lesson;
    const pages = [content.idea, ...(content.steps || lesson.frames), content.example];
    return open({ kind: 'pages', title: t(content.title), pages: pages.map(body => ({ body: t(body) })) });
  }).catch(error => report(error.message || 'Lesson unavailable.'));
} else if (supportsSync) {
  request('/api/session', {}).then(() => savedWork('book-draft')).then(saved => {
    if (saved && !book) return open(saved);
  }).catch(() => {});
}
