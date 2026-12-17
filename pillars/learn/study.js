/*
 * Learn Pillar — Study Space (Notebook & Whiteboard)
 * What it does: Provides personal notes, drawing canvas, local export,
 * and offline-first sync to the user's account.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./study-tools.js, ./offline-sync.js, ./api.js
 */

import { notebookTools, templateBody, saveFile, whiteboard } from './study-tools.js';
import { request } from './api.js';
import { t } from './i18n.js';
import { pendingWork, replaceStudyDraft } from './offline-sync.js';

let drawing;
const onVercel = document.documentElement.hasAttribute('data-vercel');

const byId = (id) => document.getElementById(id);
const api = '/api/study/';
const itemArea = byId('study-items');
const status = byId('study-status');
let current = null;
let editors = new Map();
let navigation = 0;
let writes = 0;
let checkingConflicts = false;

function element(tag, value, className) {
  const node = document.createElement(tag);
  if (value !== undefined) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function report(message, error = false) {
  status.textContent = message;
  status.toggleAttribute('data-error', error);
}

function action(control, work) {
  return async (event) => {
    event.preventDefault();
    control.disabled = true;
    try {
      await work();
    } catch (error) {
      report(t(error.message), true);
    } finally {
      control.disabled = false;
    }
  };
}

function docType(kind) {
  return kind === 'whiteboard' ? t('Whiteboard') : t('Notebook');
}

function labelButton(label, callback) {
  const button = element('button', label, 'tool-button');
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

const noteOptions = [...document.querySelectorAll('[data-note-option]')];

function applyOptions() {
  for (const option of noteOptions) itemArea.dataset[option.dataset.noteOption] = option.value;
  for (const editor of editors.values()) editor.tools?.setView(itemArea.dataset.view);
}

function loadOptions(doc) {
  const board = doc.kind === 'whiteboard';
  byId('notebook-options').hidden = board;
  byId('template-label').hidden = board;
  byId('note-template').value = 'blank';
  let saved;
  try { saved = JSON.parse(localStorage.getItem('lcpc:notebook:' + doc.doc)); }
  catch { /* Use the default layout when storage is unavailable. */ }
  for (const option of noteOptions) {
    option.value = saved?.[option.dataset.noteOption] || '';
    if (option.selectedIndex < 0) option.selectedIndex = 0;
  }
  applyOptions();
}

function saveOptions() {
  applyOptions();
  const settings = Object.fromEntries(noteOptions.map(option => [option.dataset.noteOption, option.value]));
  try { localStorage.setItem('lcpc:notebook:' + current.doc, JSON.stringify(settings)); }
  catch { /* Keep the chosen settings for this visit. */ }
}

for (const option of noteOptions) option.addEventListener('change', saveOptions);

function draftKey(editor) {
  return 'one-step:draft:' + editor.doc + ':' + editor.id;
}

function draft(editor) {
  return { body: editor.input.value, x: editor.x, y: editor.y, revision: editor.revision };
}

function keepDraft(editor) {
  try { localStorage.setItem(draftKey(editor), JSON.stringify(draft(editor))); } catch { /* Keep the current draft in memory. */ }
}

function clearDraft(editor) {
  try { localStorage.removeItem(draftKey(editor)); sessionStorage.removeItem(draftKey(editor)); } catch { /* Keep working when storage is blocked. */ }
}

function paintPosition(editor) {
  editor.card.style.setProperty('--x', editor.x);
  editor.card.style.setProperty('--y', editor.y);
}

function applyItem(editor, item) {
  editor.revision = item.revision;
  if (editor.input.value !== item.body) {
    editor.input.value = item.body;
    editor.tools?.format();
  }
  editor.x = item.x;
  editor.y = item.y;
  paintPosition(editor);
}

function conflict(editor, item) {
  editor.conflict = item;
  editor.other.textContent = item.body;
  editor.conflictBox.hidden = false;
}

function markChanged(editor) {
  editor.dirty = true;
  keepDraft(editor);
  clearTimeout(editor.timer);
  editor.timer = setTimeout(() => save(editor), 420);
}

async function save(editor) {
  if (!editor.dirty || editor.saving || editor.conflict) return;
  const snapshot = draft(editor);
  editor.saving = true;
  writes += 1;
  try {
    const { item, pending } = await request(api + 'update', {
      ...snapshot, doc: editor.doc, item: editor.id,
    });
    editor.revision = item.revision;
    const hasMoreChanges = snapshot.body !== editor.input.value || snapshot.x !== editor.x || snapshot.y !== editor.y;
    editor.dirty = hasMoreChanges;
    if (editor.dirty) markChanged(editor);
    else {
      clearDraft(editor);
      if (current?.doc === editor.doc) report(t(pending ? 'Saved on this device. Changes sync when you reconnect.' : 'Saved'));
    }
  } catch (error) {
    if (error.status === 409) {
      try {
        const remote = await request(api + 'state?doc=' + encodeURIComponent(editor.doc));
        const item = remote.items.find((value) => value.id === editor.id);
        if (item) conflict(editor, item);
      } catch {
        if (current?.doc === editor.doc) report(t('Could not load the other edit. Your draft is kept in this tab.'), true);
      }
    } else if (current?.doc === editor.doc) {
      report(t('Could not save. Your draft is kept in this tab; change the entry to try again.'), true);
    }
  } finally {
    writes -= 1;
    editor.saving = false;
  }
}

function move(editor, x, y) {
  editor.x = Math.min(1, Math.max(0, x));
  editor.y = Math.min(1, Math.max(0, y));
  paintPosition(editor);
}

function addMoveHandle(editor) {
  const handle = element('button', t('Move sticky note'), 'tool-button sticky-handle');
  handle.type = 'button';
  handle.setAttribute('aria-describedby', 'board-instructions');
  const offsets = { ArrowUp: [0, -.065], ArrowDown: [0, .065], ArrowLeft: [-.065, 0], ArrowRight: [.065, 0] };
  handle.addEventListener('keydown', (event) => {
    const shift = offsets[event.key];
    if (!shift) return;
    event.preventDefault();
    move(editor, editor.x + shift[0], editor.y + shift[1]);
    markChanged(editor);
  });

  let drag;
  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    drag = { id: event.pointerId, left: event.clientX, top: event.clientY, x: editor.x, y: editor.y };
    editor.dragging = true;
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const width = Math.max(1, itemArea.clientWidth - editor.card.offsetWidth - 20);
    const height = Math.max(1, itemArea.clientHeight - 226);
    move(editor, drag.x + (event.clientX - drag.left) / width, drag.y + (event.clientY - drag.top) / height);
  });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    handle.addEventListener(name, (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (editor.x !== drag.x || editor.y !== drag.y) markChanged(editor);
      editor.dragging = false;
      drag = null;
    });
  }
  editor.card.prepend(handle);
}

function createEditor(doc, item, index) {
  const card = element('article', undefined, 'study-note');
  const label = element('label', t(doc.kind === 'whiteboard' ? 'Sticky note {n}' : 'Entry {n}', { n: index + 1 }));
  const input = element('textarea');
  input.dir = 'auto';
  input.rows = doc.kind === 'whiteboard' ? 3 : 8;
  input.maxLength = doc.kind === 'whiteboard' ? 4000 : 10000;
  input.id = 'entry-' + item.id;
  label.htmlFor = input.id;

  const conflictBox = element('div', undefined, 'note-conflict');
  conflictBox.hidden = true;
  const warning = element('p', t('Another editor changed this entry. Your draft is still here.'));
  warning.setAttribute('role', 'status');
  const other = element('p');
  other.dir = 'auto';
  const controls = element('div', undefined, 'tool-actions');
  conflictBox.append(warning, other, controls);
  card.append(label, input, conflictBox);
  const editor = { id: item.id, doc: doc.doc, card, input, conflictBox, other, dirty: false, saving: false };
  controls.append(
    labelButton(t('Use their version'), async () => {
      const theirVersion = editor.conflict;
      if (!theirVersion || editor.resolving) return;
      editor.resolving = true;
      try {
        if (editor.offlineConflict) await replaceStudyDraft(editor.doc, editor.id);
      } catch (error) {
        report(t(error.message), true);
        return;
      } finally {
        editor.resolving = false;
      }
      editor.offlineConflict = false;
      applyItem(editor, theirVersion);
      editor.dirty = false;
      editor.conflict = null;
      conflictBox.hidden = true;
      clearDraft(editor);
      input.focus();
    }),
    labelButton(t('Save my version'), async () => {
      const theirVersion = editor.conflict;
      if (!theirVersion || editor.resolving) return;
      editor.resolving = true;
      try {
        if (editor.offlineConflict) await replaceStudyDraft(editor.doc, editor.id);
      } catch (error) {
        report(t(error.message), true);
        return;
      } finally {
        editor.resolving = false;
      }
      editor.offlineConflict = false;
      editor.revision = theirVersion.revision;
      editor.conflict = null;
      conflictBox.hidden = true;
      markChanged(editor);
      input.focus();
    }),
  );
  applyItem(editor, item);
  if (doc.kind === 'whiteboard') addMoveHandle(editor);
  else {
    const tools = notebookTools(input);
    editor.tools = tools;
    card.insertBefore(tools.toolbar, input);
    card.insertBefore(tools.preview, conflictBox);
    card.insertBefore(tools.count, conflictBox);
    tools.setView(itemArea.dataset.view);
  }
  const remove=labelButton(t('Remove entry'),async () => {
    if (!confirm(t('Remove this entry from the study space?'))) return;
    try {
      const result=await request(api+'remove-item',{doc:doc.doc,item:item.id,revision:editor.revision});
      if (current?.doc===doc.doc) render(result);
    } catch (error) { report(t(error.message),true); }
  });
  remove.classList.add('remove-note');
  card.append(remove);
  let stored;
  try { stored = JSON.parse(localStorage.getItem(draftKey(editor)) || sessionStorage.getItem(draftKey(editor))); } catch { /* Start with the saved version. */ }
  if (stored && (stored.body !== item.body || stored.x !== item.x || stored.y !== item.y)) {
    applyItem(editor, stored);
    editor.dirty = true;
    if (stored.revision !== item.revision) conflict(editor, item);
    else markChanged(editor);
  } else if (stored) clearDraft(editor);
  input.addEventListener('input', () => markChanged(editor));
  itemArea.append(card);
  return editor;
}

function render(doc, focus = false) {
  if (current?.doc !== doc.doc) {
    editors = new Map();
    itemArea.replaceChildren();
    drawing=undefined;
    byId('drawing-tools').replaceChildren();
    byId('notebook-find').value = '';
    loadOptions(doc);
  }
  current = doc;
  const board = doc.kind === 'whiteboard';
  byId('study-home').hidden = true;
  byId('study-view').hidden = false;
  byId('doc-kind').textContent = docType(doc.kind);
  byId('doc-title').textContent = doc.name;
  byId('doc-members').textContent = doc.people.length <= 1 ? t('Private to you')
    : t('Shared with {n} people in this space', { n: doc.people.length });
  byId('invite-editor').hidden = !doc.owner;
  byId('delete-doc').hidden = !doc.owner;
  byId('rename-doc').hidden = !doc.owner;
  byId('notebook-find-label').hidden = board;
  if (board && !drawing) {
    drawing=whiteboard(itemArea,byId('drawing-tools'),async payload => {
      writes++;
      try { return await request(api+'draw',{doc:doc.doc,...payload}); }
      catch (error) { report(t(error.message),true); return null; }
      finally { writes--; }
    });
  }
  drawing?.render(doc.drawings||[]);
  byId('add-entry').textContent = board ? t('Add a sticky note') : t('Add an entry');
  byId('board-instructions').hidden = !board;
  byId('empty-study').hidden = doc.items.length > 0 || board;
  itemArea.classList.toggle('sticky-board', board);
  const live=new Set(doc.items.map(item=>item.id));
  for (const [id,edit] of editors) if (!live.has(id)) {
    edit.card.remove();
    editors.delete(id);
  }
  doc.items.forEach((item, index) => {
    const editor = editors.get(item.id);
    if (!editor) {
      editors.set(item.id, createEditor(doc, item, index));
    } else if (item.revision > editor.revision) {
      if (editor.conflict) conflict(editor, item);
      else if (!editor.dirty && !editor.saving && !editor.dragging) applyItem(editor, item);
    }
  });
  doc.items.forEach((item, index) => {
    const editor = editors.get(item.id);
    const label = editor.card.querySelector('label');
    const name = t(board ? 'Sticky note {n}' : 'Entry {n}', { n: index + 1 });
    if (label.textContent !== name) label.textContent = name;
  });
  filterEntries();
  if (focus) byId('doc-title').focus({ preventScroll: true });
}

async function loadHome() {
  const { docs } = await request(api + 'docs');
  byId('no-docs').hidden = docs.length !== 0;
  byId('study-docs').replaceChildren(...docs.map((doc) => {
    const item = element('li');
    const link = element('a', doc.name + ' · ' + docType(doc.kind));
    link.href = '#space=' + doc.id;
    item.append(link);
    return item;
  }));
}

async function openRoute(moveFocus) {
  const active = ++navigation;
  for (const editor of editors.values()) {
    clearTimeout(editor.timer);
    save(editor).catch(error => report(t(error.message), true));
  }
  const params = new URLSearchParams(location.hash.slice(1));
  report('');
  try {
    let doc;
    if (params.has('editor')) {
      const invite = params.get('editor');
      doc = await request(api + 'join', { invite });
      if (active === navigation) history.replaceState(null, '', '#space=' + doc.doc);
    } else if (params.has('space')) {
      doc = await request(api + 'state?doc=' + encodeURIComponent(params.get('space')));
    }
    if (active !== navigation) return;
    if (doc) { render(doc, moveFocus); await reviewOfflineConflicts(); }
    else {
      current = null;
      editors = new Map();
      byId('study-view').hidden = true;
      byId('study-home').hidden = false;
      if (moveFocus) byId('study-heading').focus({ preventScroll: true });
      await loadHome();
    }
  } catch (error) {
    if (active !== navigation) return;
    current = null;
    if (navigator.onLine) history.replaceState(null, '', location.pathname);
    byId('study-view').hidden = true;
    byId('study-home').hidden = false;
    report(t(error.message), true);
    await loadHome().catch(() => {});
  }
}

async function reviewOfflineConflicts() {
  const doc = current?.doc;
  if (!onVercel || !doc || !navigator.onLine || checkingConflicts) return;
  checkingConflicts = true;
  try {
    const matches = (await pendingWork()).filter(work => work.path === api + 'update' && work.status === 409 && work.data.doc === doc);
    if (!matches.length) return;
    const remote = await request(api + 'state?doc=' + encodeURIComponent(doc), undefined, { serverOnly: true });
    const pending = new Set((await pendingWork()).map(work => work.sequence));
    if (current?.doc !== doc) return;
    for (const { data, sequence } of matches) {
      const editor = editors.get(data.item);
      const item = remote.items.find(value => value.id === data.item);
      if (pending.has(sequence) && editor && item && !editor.resolving && !editor.offlineConflict) {
        editor.offlineConflict = true;
        conflict(editor, item);
      }
    }
  } finally { checkingConflicts = false; }
}

window.addEventListener('lcpc-sync', () => reviewOfflineConflicts().catch(() => {}));

let lastStudySignature = '';
let idleStudyPolls = 0;

async function poll() {
  const active = navigation;
  const docId = current?.doc;
  let changed = false;
  try {
    if (docId && !writes && (!onVercel || !document.hidden)) {
      const data = await request(api + 'state?doc=' + encodeURIComponent(docId));
      if (active === navigation && current?.doc === docId && !writes) {
        const nextSignature = JSON.stringify(data);
        changed = nextSignature !== lastStudySignature;
        lastStudySignature = nextSignature;
        idleStudyPolls = changed ? 0 : Math.min(idleStudyPolls + 1, 3);
        render(data);
        await reviewOfflineConflicts();
      }
    }
  } catch (error) {
    if (active === navigation) {
      if (error.status === 404) location.hash='#';
      else report(t(error.message), true);
    }
  } finally {
    const delay = onVercel ? (changed ? 3000 : Math.min(12000, 4000 + idleStudyPolls * 2500)) : 800;
    setTimeout(poll, delay);
  }
}

byId('study-form').addEventListener('submit', action(byId('create-doc'), async () => {
  const doc = await request(api + 'create', { kind: byId('study-kind').value, name: byId('study-name').value });
  byId('study-name').value = '';
  history.replaceState(null, '', '#space=' + doc.doc);
  render(doc, true);
}));
function filterEntries() {
  const query = byId('notebook-find').value.trim().toLocaleLowerCase();
  for (const editor of editors.values()) {
    editor.card.hidden = Boolean(query) && !editor.input.value.toLocaleLowerCase().includes(query);
  }
}
byId('notebook-find').addEventListener('input', filterEntries);
byId('rename-doc').addEventListener('click', action(byId('rename-doc'),async()=>{
  const doc=current;
  if (!doc) return;
  const name=prompt(t('Name this study space'),doc.name)?.trim();
  if (!name || name===doc.name) return;
  const result=await request(api+'rename',{doc:doc.doc,name});
  if (current?.doc===doc.doc) render(result);
}));
byId('delete-doc').addEventListener('click', action(byId('delete-doc'),async()=>{
  const doc=current;
  if (!doc || !confirm(t('Delete this study space for everyone with access?'))) return;
  await request(api+'delete',{doc:doc.doc});
  if (current?.doc===doc.doc) location.hash='#';
}));
byId('export-doc').addEventListener('click',()=>{
  if (!current) return;
  const doc={...current,items:current.items.map(item=>({...item,body:editors.get(item.id)?.input.value??item.body}))};
  if (drawing && doc.kind==='whiteboard') drawing.export(doc);
  else saveFile(new Blob(['# '+doc.name+'\n\n',doc.items.map(item=>item.body).join('\n\n---\n\n')],{type:'text/markdown'}),doc.name+'.md');
});

byId('add-entry').addEventListener('click', action(byId('add-entry'), async () => {
  const id = current.doc;
  const body = current.kind === 'notebook' ? templateBody(byId('note-template').value) : '';
  const result = await request(api + 'items', { doc: id, body });
  if (current?.doc !== id) return;
  byId('notebook-find').value = '';
  render(result);
  const added = editors.get(result.added);
  added?.tools?.setView('write');
  added?.input.focus();
}));
byId('invite-editor').addEventListener('click', action(byId('invite-editor'), async () => {
  const id = current.doc;
  const { invite } = await request(api + 'invite', { doc: id });
  if (current?.doc !== id) return;
  const link = new URL('./study.html', location.href);
  link.hash = 'editor=' + invite;
  byId('edit-link').value = link.href;
  byId('editor-invite-status').textContent = '';
  byId('study-invite').showModal();
}));
byId('close-invite').addEventListener('click', () => byId('study-invite').close());
byId('copy-edit-link').addEventListener('click', async () => {
  const link = byId('edit-link');
  try {
    await navigator.clipboard.writeText(link.value);
    byId('editor-invite-status').textContent = t('Invite link copied.');
  } catch {
    link.select();
    byId('editor-invite-status').textContent = t('The invite link is selected. Copy it to share.');
  }
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  byId('study-main').focus();
});

async function initialize() {
  try {
    await request('/api/session', {});
    byId('create-doc').disabled = false;
    window.addEventListener('hashchange', () => openRoute(true));
    await openRoute(false);
    poll().catch(error => report(t(error.message), true));
  } catch (error) {
    report(t(error.message), true);
  }
}
initialize().catch(error => report(t(error.message), true));

const studyTabButtons = [...document.querySelectorAll('[data-study-tab]')];
const studyTabPanel = byId('study-tab-panel');
const booksTabPanel = byId('books-tab-panel');

function selectStudyTab(tabId) {
  const activeTab = tabId === 'books' ? 'books' : 'study';
  if (studyTabPanel) studyTabPanel.hidden = activeTab !== 'study';
  if (booksTabPanel) booksTabPanel.hidden = activeTab !== 'books';
  for (const button of studyTabButtons) {
    button.setAttribute('aria-selected', String(button.dataset.studyTab === activeTab));
  }
}

for (const button of studyTabButtons) {
  button.addEventListener('click', () => selectStudyTab(button.dataset.studyTab));
}

if (studyTabButtons.length) {
  const query = new URLSearchParams(location.search);
  const openBooks = location.hash === '#books' || query.has('lesson') || query.has('upload');
  selectStudyTab(openBooks ? 'books' : 'study');
}
