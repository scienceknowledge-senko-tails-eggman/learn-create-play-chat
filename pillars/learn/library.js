/*
 * Learn Pillar — Explore
 * What it does: One place to find and open everything: built-in topics and what the community shared.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./sessions.html, ./lessons.json, ./topic-page.js, ./post-card.js, ./post-viewer.js, ./discussion.js, /api/uploads
 */
import { request } from './api.js';
import { createWorldView } from './art-engine.js';
import { createDiscussion } from './discussion.js';
import { t } from './i18n.js';
import { makeButton, makeElement, stylePicker } from './learn-stage.js';
import { syncLessonProgress } from './learning-progress.js';
import { motionIsReduced } from './motion.js';
import { keepWork } from './offline-sync.js';
import { postCard } from './post-card.js';
import { COVER_NAME, fileBlob } from './post-files.js';
import { POST_KINDS, postKind, readPost } from './post-format.js';
import { showPost } from './post-viewer.js';
import { showTopic, topicBadge } from './topic-page.js';
import { TOPIC_WORLDS, worldMaker } from './topic-worlds.js';

const DAY_MS = 86_400_000;
const SEARCH_WAIT_MS = 300;
const byId = (id) => document.getElementById(id);
const list = byId('library');
const itemPage = byId('lesson');
const itemBody = byId('item-body');
const results = byId('explore-results');
const status = byId('explore-status');
const itemStatus = byId('item-status');
const chips = byId('kind-chips');
const search = byId('explore-search');
const subject = byId('explore-subject');
const sort = byId('explore-sort');
const more = byId('explore-more');
const pageTitle = document.title;
const session = request('/api/session', {}).catch(() => null);
const showDiscussion = createDiscussion(byId('entry-discussion'), () => session);

let lessons = [];
let hero = null;
let open = null;
let entry = null;
let route = 0;
let listRound = 0;
let nextOffset = null;
const chosen = new Set();
const say = (text, fields) => { (itemPage.hidden ? status : itemStatus).textContent = text ? t(text, fields) : ''; };

// ——— Filters. The address keeps them, so a filtered page can be shared. ———
function readFilters() {
  const params = new URLSearchParams(location.search);
  chosen.clear();
  for (const id of (params.get('show') || '').split(',')) if (POST_KINDS.some((kind) => kind.id === id)) chosen.add(id);
  search.value = params.get('q') || '';
  subject.value = params.get('subject') || '';
  sort.value = params.get('sort') || 'newest';
}
function writeFilters() {
  const url = new URL(location.href);
  for (const [name, value] of [['show', [...chosen].join(',')], ['q', search.value.trim()], ['subject', subject.value], ['sort', sort.value === 'newest' ? '' : sort.value]]) {
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
  }
  history.replaceState(history.state, '', url);
}
function makeChips() {
  const all = makeButton(t('Everything'), () => { chosen.clear(); void applyFilters(); });
  all.dataset.kind = '';
  chips.append(all, ...POST_KINDS.map((kind) => {
    const chip = makeButton(`${kind.icon} ${t(kind.many)}`, () => {
      if (chosen.has(kind.id)) chosen.delete(kind.id);
      else chosen.add(kind.id);
      void applyFilters();
    });
    chip.dataset.kind = kind.id;
    return chip;
  }));
}
function showFilters() {
  for (const chip of chips.children) chip.setAttribute('aria-pressed', String(chip.dataset.kind ? chosen.has(chip.dataset.kind) : !chosen.size));
}
function applyFilters() {
  showFilters();
  writeFilters();
  return showResults();
}

function matchingTopics() {
  if (chosen.size && !chosen.has('topic')) return [];
  const words = search.value.trim().toLowerCase();
  return lessons.filter((lesson) => {
    if (subject.value && lesson.subject !== subject.value) return false;
    const text = [lesson.subject, lesson.title, lesson.summary].flatMap((part) => [part, t(part)]).join(' ').toLowerCase();
    return text.includes(words);
  });
}

async function showResults(append = false) {
  const mine = ++listRound;
  if (!append) {
    results.replaceChildren(...matchingTopics().map((lesson) => postCard(
      { kind: 'topic', topic: t(lesson.title), subject: t(lesson.subject) },
      { href: '#lesson-' + lesson.id, cover: `./cover-${lesson.id}.webp`, badge: topicBadge(lesson) },
    )));
    nextOffset = null;
  }
  more.hidden = true;
  results.setAttribute('aria-busy', 'true');
  say('');
  try {
    await session;
    const params = new URLSearchParams({ scope: 'public', q: search.value.trim(), kind: [...chosen].join(','), subject: subject.value, sort: sort.value, offset: append ? nextOffset : 0 });
    const data = await request('/api/uploads?' + params);
    if (mine !== listRound) return;
    results.append(...data.entries.map((item) => postCard(item, { href: '#entry=' + encodeURIComponent(item.id) })));
    ({ nextOffset } = data);
    more.hidden = nextOffset === null;
  } catch (error) {
    if (mine === listRound) say(navigator.onLine ? error.message : 'You are offline. The built-in topics still work.');
  } finally {
    if (mine === listRound) {
      results.removeAttribute('aria-busy');
      byId('explore-empty').hidden = results.childElementCount > 0;
    }
  }
}

// ——— The living banner. A different topic leads every day. ———
function showHero() {
  if (hero || !lessons.length) return;
  const box = byId('explore-hero');
  const lesson = lessons[Math.floor(Date.now() / DAY_MS) % lessons.length];
  const start = (pick) => {
    hero?.destroy();
    const screen = byId('hero-view');
    try {
      hero = createWorldView(screen, { makeWorld: worldMaker(pick.id), style: TOPIC_WORLDS[pick.id].style, interactive: false });
      if (motionIsReduced()) hero.setPaused(true);
    } catch { box.classList.add('is-plain'); }
    byId('hero-subject').textContent = t(pick.subject);
    byId('hero-title').textContent = t(pick.title);
    byId('hero-open').href = '#lesson-' + pick.id;
    const styles = byId('hero-style');
    styles.replaceChildren(stylePicker(TOPIC_WORLDS[pick.id].style, (id) => {
      if (!hero) return;
      hero.look.style = id;
      hero.paintNow();
    }).box);
    byId('hero-next').onclick = () => start(lessons[(lessons.indexOf(pick) + 1) % lessons.length]);
  };
  start(lesson);
  box.hidden = false;
}
function hideHero() {
  hero?.destroy();
  hero = null;
}

// ——— One open item. ———
function closeItem() {
  open?.destroy();
  open = null;
  entry = null;
  itemBody.replaceChildren();
}
function setHeading({ kind, title, subject: about, note = '' }) {
  const details = postKind(kind);
  byId('item-kind').textContent = [`${details.icon} ${t(details.name)}`, about, note].filter(Boolean).join(' · ');
  byId('lesson-title').textContent = title;
  document.title = title + ' · Learn Create Play Chat';
}
function showActions(...actions) { byId('item-actions').replaceChildren(...actions.filter(Boolean)); }
function linkButton(text, href, main = false) {
  const link = makeElement('a', text, 'game-button' + (main ? ' is-main' : ''));
  link.href = href;
  return link;
}
const shareButton = () => makeButton('🔗 ' + t('Copy link'), async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    say('Link copied.');
  } catch { say('Copy the link from your address bar.'); }
}, 'game-button');

function openTopic(lesson) {
  setHeading({ kind: 'topic', title: t(lesson.title), subject: t(lesson.subject) });
  showActions(linkButton('✎ ' + t('Make my own version'), './media.html#remix=topic:' + lesson.id), shareButton());
  open = showTopic(itemBody, lesson, { session });
  showDiscussion({ lesson: lesson.id });
}

async function react(kind) {
  const active = !(kind === 'likes' ? entry.liked : entry.voted);
  try {
    const answer = await request('/api/uploads/react', { id: entry.id, kind, active });
    if (answer.deleted) {
      location.hash = '#subjects';
      say('This post reached 10 deletion votes and was deleted.');
      return;
    }
    ({ entry } = answer);
    showEntryActions();
    say(kind === 'likes' ? (active ? 'Like added.' : 'Like removed.') : (active ? 'Deletion vote added.' : 'Deletion vote removed.'));
  } catch (error) { say(error.message); }
}
function showEntryActions() {
  const { id } = entry;
  const like = !entry.owned && makeButton(`${entry.liked ? '♥' : '♡'} ${t('Like')} · ${entry.likes}`, () => react('likes'), 'game-button');
  if (like) like.setAttribute('aria-pressed', String(entry.liked));
  const vote = !entry.owned && makeButton(`${t('Vote to delete')} · ${entry.votes}/10`, () => react('votes'), 'chip');
  if (vote) vote.setAttribute('aria-pressed', String(entry.voted));
  const remove = entry.owned && makeButton('🗑 ' + t('Delete'), async () => {
    if (!window.confirm(t('Delete this post and all of its files?'))) return;
    try {
      await request('/api/uploads/delete', { id, revision: entry.revision });
      location.hash = '#subjects';
      say('Your post was deleted.');
    } catch (error) { say(error.message); }
  }, 'game-button');
  const files = entry.files.filter((file) => file.name !== COVER_NAME);
  const offline = entry.owned && files.length > 0 && makeButton('📥 ' + t('Keep files offline'), async () => {
    try {
      for (const file of files) await keepWork('file:' + file.id, await fileBlob(file));
      say('Files kept on this device.');
    } catch (error) { say(error.message); }
  }, 'game-button');
  showActions(
    entry.owned && linkButton('✎ ' + t('Edit'), './media.html#edit=' + encodeURIComponent(id), true),
    like, linkButton('✎ ' + t('Remix'), './media.html#remix=entry:' + encodeURIComponent(id)), shareButton(), offline, remove, vote,
  );
}
async function openEntry(id, mine) {
  setHeading({ kind: 'post', title: t('Opening…') });
  showActions();
  await session;
  const answer = await request('/api/uploads/view', { id });
  if (mine !== route) return;
  ({ entry } = answer);
  setHeading({ kind: entry.kind, title: entry.topic, subject: entry.subject, note: entry.public ? '' : t('Private') });
  const files = entry.files.filter((file) => file.name !== COVER_NAME);
  const body = makeElement('div', undefined, 'post-view');
  itemBody.append(body);
  open = showPost(body, readPost(entry.content, files), { files });
  showEntryActions();
  showDiscussion(entry.public ? { entry: entry.id } : null);
}

async function showRoute(focus = true) {
  const mine = ++route;
  const { hash } = location;
  // An old name for the robotics topic.
  if (hash === '#lesson-mechanics') history.replaceState(null, '', '#lesson-robotics');
  if (hash.startsWith('#session') || hash.startsWith('#join=')) { hideHero(); closeItem(); return; }
  const lesson = lessons.find((item) => location.hash === '#lesson-' + item.id);
  const id = new URLSearchParams(hash.slice(1)).get('entry');
  const wasOpen = !itemPage.hidden;
  closeItem();
  itemStatus.textContent = '';
  if (!lesson && !id) {
    itemPage.hidden = true;
    list.hidden = false;
    document.title = pageTitle;
    showDiscussion(null);
    showHero();
    await showResults();
    if (focus && wasOpen) byId('subjects').focus();
    return;
  }
  hideHero();
  list.hidden = true;
  itemPage.hidden = false;
  window.scrollTo(0, 0);
  if (focus) byId('lesson-title').focus({ preventScroll: true });
  if (lesson) { openTopic(lesson); return; }
  try { await openEntry(id, mine); }
  catch (error) {
    if (mine !== route) return;
    setHeading({ kind: 'post', title: t('This post is not available') });
    say(error.message);
  }
}

let searchTimer;
search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applyFilters, SEARCH_WAIT_MS);
});
byId('explore-filters').addEventListener('submit', (event) => { event.preventDefault(); return applyFilters(); });
subject.addEventListener('change', applyFilters);
sort.addEventListener('change', applyFilters);
more.addEventListener('click', () => showResults(true));
document.querySelector('.skip-link')?.addEventListener('click', (event) => {
  event.preventDefault();
  document.querySelector('main').focus();
});
window.addEventListener('hashchange', () => showRoute());
window.addEventListener('lcpc-progress', () => { open?.showProgress?.(); });

async function initialize() {
  makeChips();
  try {
    const response = await fetch('./lessons.json');
    if (!response.ok) throw new Error('Library request failed.');
    lessons = await response.json();
  } catch { say('The topics could not load. Refresh the page to try again.'); }
  for (const lesson of lessons) subject.add(new Option(t(lesson.subject), lesson.subject));
  byId('subject-preview')?.remove();
  readFilters();
  showFilters();
  byId('explore-body').hidden = false;
  await showRoute(false);
  syncLessonProgress();
}
initialize().catch((error) => say(error.message));
