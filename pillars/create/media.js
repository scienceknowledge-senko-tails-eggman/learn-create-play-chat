/*
 * Create Pillar — Create page
 * What it does: Shows what you can make and your own work, and opens the composer.
 * Branch: pillar/create (merges to main)
 * Connects to: ./media.html, ./composer.js, ./composer-room.js, ./post-drafts.js, ../learn/post-format.js, /api/uploads
 */
import { request } from './api.js';
import { createComposer } from './composer.js';
import { isGuest, onSharedPost, shareComposer } from './composer-room.js';
import { t } from './i18n.js';
import { makeButton, makeElement } from './learn-stage.js';
import { forgetDraft, listDrafts, readDraft } from './post-drafts.js';
import { postCard } from './post-card.js';
import { COVER_NAME, fileBlob } from './post-files.js';
import { lessonAsPost, newBlock, POST_KINDS, postKind, readPost } from './post-format.js';
import { projectFromPlan, surprisePlan } from './studio-idea.js';
import { newProject } from './studio-project.js';

const byId = (id) => document.getElementById(id);
const home = byId('create-home');
const place = byId('create-editor');
const status = byId('create-status');
const work = byId('my-work');
const more = byId('more-work');
const session = request('/api/session', {}).catch(() => null);
let composer = null;
let route = 0;
let nextOffset = null;
const say = (text, fields) => { status.textContent = text ? t(text, fields) : ''; };

byId('create-tiles').append(...POST_KINDS.map((kind) => {
  const tile = makeElement('a', undefined, 'create-tile');
  tile.href = '#new=' + kind.id;
  tile.dataset.kind = kind.id;
  const icon = makeElement('span', kind.icon, 'create-icon');
  icon.setAttribute('aria-hidden', 'true');
  tile.append(icon, makeElement('strong', t(kind.name)), makeElement('small', t(kind.note)));
  return tile;
}));

async function showWork(append = false) {
  const mine = route;
  if (!append) work.replaceChildren();
  more.hidden = true;
  await session;
  const drafts = append ? [] : await listDrafts();
  // The offline copy of this list uses exactly these settings in this order.
  const query = new URLSearchParams({ scope: 'mine', q: '', kind: '', sort: 'newest', offset: append ? nextOffset : 0 });
  const data = await request('/api/uploads?' + query).catch((error) => { say(error.message); return { entries: [], nextOffset: null }; });
  if (mine !== route) return;
  for (const draft of drafts) {
    const card = postCard({ ...draft, topic: draft.topic || t('No name yet'), subject: '' }, { href: '#draft=' + encodeURIComponent(draft.key), badge: '✎ ' + t('Draft') });
    const remove = makeButton('✕', async () => {
      if (!window.confirm(t('Delete this draft?'))) return;
      await forgetDraft(draft.key);
      card.remove();
      byId('work-title').scrollIntoView({ block: 'nearest' });
    }, 'card-remove');
    remove.setAttribute('aria-label', t('Delete draft: {name}', { name: draft.topic || t('No name yet') }));
    card.append(remove);
    work.append(card);
  }
  work.append(...data.entries.map((entry) => postCard(entry, { href: './sessions.html#entry=' + encodeURIComponent(entry.id), badge: entry.public ? '🌐 ' + t('Public') : '🔒 ' + t('Private') })));
  ({ nextOffset } = data);
  more.hidden = nextOffset === null;
  byId('work-empty').hidden = work.childElementCount > 0;
}
more.addEventListener('click', () => showWork(true));

function close() {
  composer?.destroy();
  composer = null;
  shareComposer(null);
}
function openComposer(start, draftKey) {
  close();
  home.hidden = true;
  place.hidden = false;
  composer = createComposer(place, start, {
    draftKey,
    onClose: () => { location.hash = ''; },
    async onSaved(entry, { pending, keepsDraft }) {
      // When a smaller copy was shared, the full-size original stays in Drafts.
      if (draftKey && !keepsDraft) await forgetDraft(draftKey).catch(() => {});
      if (pending) {
        location.hash = '';
        say('Saved on this device. It will be sent when you are online.');
      } else location.assign('./sessions.html#entry=' + encodeURIComponent(entry.id));
    },
  });
  shareComposer(composer);
  window.scrollTo(0, 0);
  composer.heading.focus({ preventScroll: true });
}

async function openEntry(id, { remix = false } = {}) {
  await session;
  const { entry } = await request('/api/uploads/view', { id });
  if (!remix && !entry.owned) throw new Error('Only the person who made this can edit it. You can remix it instead.');
  const blocks = readPost(entry.content, entry.files);
  const files = entry.files.filter((file) => file.name !== COVER_NAME);
  if (!remix) return { id: entry.id, revision: entry.revision, kind: entry.kind, subject: entry.subject, topic: entry.topic, public: Boolean(entry.public), blocks, files };
  // A remix gets its own copy of every file.
  const copies = await Promise.all(files.map(async (file) => ({ ...file, blob: await fileBlob(file) })));
  const credit = { ...newBlock('text'), text: '> ' + t('Remixed from “{title}”', { title: entry.topic }) };
  return { kind: entry.kind, subject: entry.subject, topic: t('My remix of {title}', { title: entry.topic }).slice(0, 120), blocks: [...blocks, credit], files: copies };
}
async function openTopic(id) {
  const lessons = await (await fetch('./lessons.json')).json();
  const lesson = lessons.find((item) => item.id === id);
  if (!lesson) throw new Error('This topic is unavailable.');
  return { kind: 'topic', subject: lesson.subject, topic: t('My remix of {title}', { title: t(lesson.title) }).slice(0, 120), blocks: lessonAsPost(lesson, t) };
}

async function showRoute() {
  const mine = ++route;
  const params = new URLSearchParams(location.hash.slice(1));
  say('');
  if (isGuest() && composer) return;
  close();
  place.hidden = true;
  home.hidden = false;
  try {
    let start;
    let draftKey = crypto.randomUUID();
    if (params.has('new')) {
      const kind = postKind(params.get('new'));
      start = { kind: kind.id, blocks: kind.start.map(newBlock) };
      // An animation starts with a random scene to play with, instead of an empty screen.
      if (kind.id === 'animation') start.blocks[0].project = projectFromPlan(newProject('animation'), surprisePlan());
    } else if (params.has('draft')) {
      await session;
      draftKey = params.get('draft');
      start = await readDraft(draftKey);
      if (!start) throw new Error('This draft is no longer on this device.');
    } else if (params.has('edit')) {
      draftKey = params.get('edit');
      start = await openEntry(draftKey);
    } else if (params.has('remix')) {
      const [type, id] = params.get('remix').split(':');
      say('Making your copy…');
      start = type === 'topic' ? await openTopic(id) : await openEntry(id, { remix: true });
    }
    if (mine !== route) return;
    if (start) openComposer(start, draftKey);
    else await showWork();
  } catch (error) {
    if (mine !== route) return;
    await showWork();
    say(error.message);
  }
}
// In a Work together room, guests see the host's post as soon as it arrives.
onSharedPost((post) => openComposer({ ...post, files: [] }, null));
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('main').focus();
});
window.addEventListener('hashchange', showRoute);
window.addEventListener('lcpc-sync', () => { if (!composer) showWork().catch(() => {}); });
showRoute().catch((error) => say(error.message));
