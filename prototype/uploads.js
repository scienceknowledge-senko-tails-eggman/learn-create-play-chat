import { request } from './api.js';
import { appLanguage, t } from './i18n.js';

const byId = (id) => document.getElementById(id);
const browser = byId('entry-browser');
const detail = byId('entry-detail');
const editor = byId('entry-editor');
const filters = byId('entry-filters');
const form = byId('entry-form');
const fields = form.elements;
const results = byId('entry-results');
const status = byId('upload-status');
const editorStatus = byId('editor-status');
const more = byId('more-entries');
const like = byId('entry-like');
const vote = byId('entry-vote');
const remove = byId('delete-entry');
const publicEntries = byId('public-entries');
const myEntries = byId('my-entries');
const bytes = 1024 * 1024;
const number = new Intl.NumberFormat(appLanguage, { maximumFractionDigits: 1 });
const session = request('/api/session', {});
let scope = 'public';
let nextOffset = null;
let routeVersion = 0;
let listVersion = 0;
let current = null;
let editing = null;
let returnMessage = '';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function announce(message, fields) {
  const target = editor.hidden ? status : editorStatus;
  target.textContent = message ? t(message, fields) : '';
}

function failure(error) {
  announce(error.message || 'The learning library is temporarily unavailable.');
}

function counts(entry) {
  return t('{views} views · {likes} likes · {downloads} downloads', {
    views: number.format(entry.views), likes: number.format(entry.likes),
    downloads: number.format(entry.downloads),
  });
}

function card(entry) {
  const item = element('li', undefined, 'entry-card');
  const subject = element('p', entry.subject, 'section-kicker');
  subject.dir = 'auto';
  const title = element('h3');
  title.dir = 'auto';
  const link = element('a', entry.topic);
  link.href = `#entry=${entry.id}`;
  title.append(link);
  item.append(subject, title, element('p', counts(entry), 'entry-counts'));
  if (scope === 'mine') item.append(element('p', t(entry.public ? 'Public' : 'Private'), 'entry-visibility'));
  return item;
}

async function loadEntries(append = false) {
  const version = ++listVersion;
  const params = new URLSearchParams({ scope, q: filters.elements.q.value,
    sort: filters.elements.sort.value, offset: append ? nextOffset : 0 });
  const empty = byId('entry-empty');
  more.hidden = true;
  if (!append) {
    results.replaceChildren();
    empty.hidden = true;
    nextOffset = null;
  }
  results.setAttribute('aria-busy', 'true');
  try {
    await session;
    const data = await request('/api/uploads?' + params);
    if (version !== listVersion || browser.hidden) return;
    results.append(...data.entries.map(card));
    nextOffset = data.nextOffset;
    more.hidden = nextOffset === null;
    empty.hidden = results.childElementCount > 0;
    empty.textContent = t(params.get('q').trim() ? 'No entries match your search.'
      : scope === 'mine' ? 'Your saved entries will appear here.' : 'No public learning entries yet.');
  } catch (error) {
    if (version === listVersion && !browser.hidden) {
      failure(error);
      more.hidden = !append;
    }
  } finally {
    if (version === listVersion) results.removeAttribute('aria-busy');
  }
}

function selectScope(value) {
  scope = value;
  publicEntries.setAttribute('aria-pressed', String(scope === 'public'));
  myEntries.setAttribute('aria-pressed', String(scope === 'mine'));
}

function updateVisibility() {
  byId('visibility-help').textContent = t(fields.visibility.value === 'public'
    ? 'Anyone using this site can read this entry and download its attachments.'
    : 'Private entries are linked to this browser session.');
}

function fileSize(size) {
  return size >= bytes ? t('{size} MB', { size: number.format(size / bytes) })
    : t('{size} KB', { size: number.format(size / 1024) });
}

function openEditor(entry) {
  editing = entry;
  editorStatus.textContent = '';
  editor.hidden = false;
  form.reset();
  byId('editor-heading').textContent = t(entry ? 'Edit entry' : 'Add learning material');
  fields.subject.value = entry?.subject ?? '';
  fields.topic.value = entry?.topic ?? '';
  fields.content.value = entry?.content ?? '';
  fields.visibility.value = entry?.public ? 'public' : 'private';
  updateVisibility();
  const list = byId('keep-list');
  list.replaceChildren();
  for (const file of entry?.files ?? []) {
    const label = element('label');
    label.dir = 'auto';
    const box = element('input');
    box.type = 'checkbox';
    box.name = 'keep';
    box.value = file.id;
    box.checked = true;
    label.append(box, element('span', `${file.name} (${fileSize(file.size)})`));
    list.append(label);
  }
  byId('keep-files').hidden = !list.childElementCount;
  byId('editor-heading').focus();
}

function openDetail(entry, focus = true) {
  current = entry;
  detail.hidden = false;
  byId('entry-title').textContent = entry.topic;
  byId('entry-subject').textContent = entry.subject;
  byId('entry-visibility').textContent = t(entry.public ? 'Public' : 'Private');
  byId('entry-counts').textContent = counts(entry);
  byId('entry-content').textContent = entry.content;
  byId('entry-content').hidden = !entry.content;
  const list = byId('attachment-list');
  list.replaceChildren();
  for (const file of entry.files) {
    const row = element('li');
    row.dir = 'auto';
    const link = element('a', file.name);
    link.href = './api/uploads/files/' + file.id;
    link.download = file.name;
    row.append(link, document.createTextNode(` (${fileSize(file.size)})`));
    list.append(row);
  }
  byId('entry-files').hidden = !entry.files.length;
  byId('entry-sharing').hidden = !entry.public;
  byId('vote-progress').textContent = t('{votes} of 10 deletion votes', { votes: number.format(entry.votes) });
  like.hidden = vote.hidden = entry.owned;
  like.setAttribute('aria-pressed', String(entry.liked));
  vote.setAttribute('aria-pressed', String(entry.voted));
  byId('owner-actions').hidden = !entry.owned;
  byId('edit-entry').href = `#edit=${entry.id}`;
  if (focus) byId('entry-title').focus();
}

async function showRoute() {
  const version = ++routeVersion;
  const hash = location.hash.slice(1);
  const params = new URLSearchParams(hash);
  const id = params.get('entry') || params.get('edit');
  const edit = params.has('edit');
  current = editing = null;
  detail.hidden = editor.hidden = true;
  browser.hidden = Boolean(id || hash === 'new');
  const notice = returnMessage;
  returnMessage = '';
  announce(notice);
  if (!browser.hidden) {
    if (version > 1) byId('browse-heading').focus();
    await loadEntries();
    return;
  }
  if (hash === 'new') {
    openEditor(null);
    return;
  }
  if (!notice) announce('Opening learning entry…');
  try {
    await session;
    const { entry } = await request('/api/uploads/view', { id });
    if (version !== routeVersion) return;
    if (edit && entry.owned) openEditor(entry);
    else openDetail(entry);
    announce(notice);
  } catch (error) {
    if (version !== routeVersion) return;
    browser.hidden = false;
    failure(error);
    await loadEntries();
  }
}

function asBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, content: reader.result.split(',')[1] });
    reader.onerror = () => reject(new Error('A file could not be read.'));
    reader.readAsDataURL(file);
  });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = form.querySelector('button[type="submit"]');
  if (submit.disabled) return;
  const version = routeVersion;
  const files = [...fields.files.files];
  const keep = [...byId('keep-list').querySelectorAll('input:checked')].map((box) => box.value);
  const retainedSize = (editing?.files ?? []).filter((file) => keep.includes(file.id))
    .reduce((sum, file) => sum + file.size, 0);
  if (files.length + keep.length > 5) return announce('You can attach up to 5 files.');
  if (files.some((file) => file.size > 10 * bytes)) return announce('Each file must be 10 MB or smaller.');
  if (retainedSize + files.reduce((sum, file) => sum + file.size, 0) > 12 * bytes) {
    return announce('Attachments can total up to 12 MB per entry.');
  }
  const data = { subject: fields.subject.value, topic: fields.topic.value,
    content: fields.content.value, public: fields.visibility.value === 'public' };
  if (!data.content.trim() && !files.length && !keep.length) return announce('Add some content or attach a file.');
  if (editing) Object.assign(data, { id: editing.id, revision: editing.revision, keep });
  submit.disabled = true;
  announce('Saving your learning entry…');
  try {
    await session;
    data.files = await Promise.all(files.map(asBase64));
    const { entry } = await request('/api/uploads/save', data);
    if (version !== routeVersion) return;
    selectScope('mine');
    returnMessage = 'Your learning entry was saved.';
    location.hash = `entry=${entry.id}`;
  } catch (error) {
    if (version === routeVersion) failure(error);
  } finally {
    submit.disabled = false;
  }
});

async function react(kind, active) {
  if (!current || like.disabled || vote.disabled) return;
  const version = routeVersion;
  like.disabled = vote.disabled = true;
  try {
    const result = await request('/api/uploads/react', { id: current.id, kind, active });
    if (version !== routeVersion) return;
    if (result.deleted) {
      returnMessage = 'The entry reached 10 deletion votes and was deleted along with its attachments.';
      location.hash = '';
    } else {
      openDetail(result.entry, false);
      const messages = kind === 'votes' ? ['Deletion vote withdrawn.', 'Deletion vote added.']
        : ['Like removed.', 'Like added.'];
      announce(messages[Number(active)]);
    }
  } catch (error) {
    if (version === routeVersion) failure(error);
  } finally {
    like.disabled = vote.disabled = false;
  }
}

like.addEventListener('click', () => react('likes', !current?.liked));
vote.addEventListener('click', () => react('votes', !current?.voted));
remove.addEventListener('click', async () => {
  if (!current?.owned || !confirm(t('Delete this entry and all of its attachments?'))) return;
  const version = routeVersion;
  remove.disabled = true;
  try {
    await request('/api/uploads/delete', { id: current.id, revision: current.revision });
    if (version !== routeVersion) return;
    returnMessage = 'Your learning entry was deleted.';
    location.hash = '';
  } catch (error) {
    if (version === routeVersion) failure(error);
  } finally {
    remove.disabled = false;
  }
});
byId('copy-entry').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(location.href);
    announce('Link copied.');
  } catch {
    announce('Copy the link from your address bar.');
  }
});

for (const [button, value] of [[publicEntries, 'public'], [myEntries, 'mine']]) {
  button.addEventListener('click', () => {
    selectScope(value);
    announce('');
    loadEntries();
  });
}
filters.addEventListener('submit', (event) => {
  event.preventDefault();
  announce('');
  loadEntries();
});
filters.elements.sort.addEventListener('change', () => {
  announce('');
  loadEntries();
});
more.addEventListener('click', () => loadEntries(true));
fields.visibility.addEventListener('change', updateVisibility);
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('main').focus();
});
window.addEventListener('hashchange', showRoute);
showRoute();
