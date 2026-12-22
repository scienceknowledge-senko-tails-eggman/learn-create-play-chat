/*
 * Learn Pillar — 3D book
 * What it does: Shows pages as an open 3D book you can flip.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./post-viewer.js, ../create/composer.js, ./books.css
 */
import { t } from './i18n.js';
import { motionIsReduced } from './motion.js';

const FLIP_MS = 720;

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function fillPage(page, content, number) {
  page.replaceChildren();
  if (!content) return;
  const words = makeElement('div', undefined, 'open-book-words');
  words.dir = 'auto';
  for (const paragraph of content.body.split(/\n\s*\n/)) {
    // A line that starts with "# " is a heading.
    const heading = paragraph.match(/^#\s+(.+)/);
    if (heading) {
      words.append(makeElement('h4', heading[1]));
      const rest = paragraph.slice(heading[0].length).trim();
      if (rest) words.append(makeElement('p', rest));
    } else words.append(makeElement('p', paragraph));
  }
  page.append(words, makeElement('small', String(number)));
}

/* `book` is { title, colour, pages: [{ body }] }. The cover is page 0. */
export function createBookView(root, book) {
  const pages = book.pages.filter((page) => page.body.trim());
  let spread = 0;
  let turning = false;
  const lastSpread = Math.ceil(pages.length / 2);

  const frame = makeElement('section', undefined, 'open-book');
  frame.setAttribute('aria-label', book.title || t('Book'));
  frame.style.setProperty('--book-colour', /^#[0-9a-f]{6}$/i.test(book.colour) ? book.colour : '#6d5bff');
  const desk = makeElement('div', undefined, 'open-book-desk');
  const cover = makeElement('button', undefined, 'open-book-cover');
  cover.type = 'button';
  cover.append(makeElement('span', book.title || t('Untitled book')), makeElement('small', t('Open the book')));
  const left = makeElement('div', undefined, 'open-book-page is-left');
  const right = makeElement('div', undefined, 'open-book-page is-right');
  const flap = makeElement('div', undefined, 'open-book-flap');
  const front = makeElement('div', undefined, 'open-book-page is-right');
  const behind = makeElement('div', undefined, 'open-book-page is-left');
  flap.append(front, behind);
  flap.setAttribute('aria-hidden', 'true');
  const spreadBox = makeElement('div', undefined, 'open-book-spread');
  spreadBox.tabIndex = 0;
  spreadBox.setAttribute('role', 'group');
  spreadBox.setAttribute('aria-label', t('Open pages. Use the left and right arrow keys to turn.'));
  spreadBox.append(left, right, flap);
  desk.append(cover, spreadBox);
  const bar = makeElement('div', undefined, 'open-book-bar');
  const back = makeElement('button', '← ' + t('Previous page'), 'game-button');
  const next = makeElement('button', t('Next page') + ' →', 'game-button is-main');
  back.type = next.type = 'button';
  const count = makeElement('span');
  count.setAttribute('role', 'status');
  bar.append(back, count, next);
  frame.append(desk, bar);
  root.append(frame);

  const pageAt = (index) => pages[index];
  function show() {
    cover.hidden = spread > 0;
    spreadBox.hidden = spread === 0;
    flap.hidden = true;
    const first = (spread - 1) * 2;
    if (spread) {
      fillPage(left, pageAt(first), first + 1);
      fillPage(right, pageAt(first + 1), first + 2);
    }
    back.disabled = spread === 0;
    next.disabled = spread === lastSpread;
    count.textContent = spread ? t('Page {number} of {total}', { number: first + 1, total: pages.length }) : t('Cover');
  }
  async function turn(change) {
    const goal = Math.max(0, Math.min(lastSpread, spread + change));
    if (turning || goal === spread) return;
    if (motionIsReduced() || !spread || !goal) {
      spread = goal;
      show();
      if (!motionIsReduced()) (spread ? spreadBox : cover).animate([{ transform: 'rotateY(-50deg) scale(.9)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 480, easing: 'ease-out' });
      return;
    }
    turning = true;
    const earlier = Math.min(spread, goal);
    const later = Math.max(spread, goal);
    // The flap carries the right page of one spread and the left page of the next.
    fillPage(front, pageAt((earlier - 1) * 2 + 1), (earlier - 1) * 2 + 2);
    fillPage(behind, pageAt((later - 1) * 2), (later - 1) * 2 + 1);
    fillPage(left, pageAt((earlier - 1) * 2), (earlier - 1) * 2 + 1);
    fillPage(right, pageAt((later - 1) * 2 + 1), (later - 1) * 2 + 2);
    flap.hidden = false;
    const turns = ['rotateY(0deg)', 'rotateY(-180deg)'];
    if (change < 0) turns.reverse();
    await flap.animate(turns.map((transform) => ({ transform })), { duration: FLIP_MS, easing: 'cubic-bezier(.45,.05,.3,1)' }).finished.catch(() => {});
    turning = false;
    spread = goal;
    show();
  }
  cover.addEventListener('click', async () => {
    await turn(1);
    spreadBox.focus({ preventScroll: true });
  });
  back.addEventListener('click', () => turn(-1));
  next.addEventListener('click', () => turn(1));
  spreadBox.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    turn(event.key === 'ArrowLeft' ? -1 : 1).catch(() => {});
  });
  show();
  return { destroy: () => frame.remove() };
}
