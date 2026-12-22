/*
 * Shared Core — Offline Storage & Sync Queue
 * What it does: Keeps drafts and saved work in IndexedDB while offline and
 * syncs queued edits back to the server when reconnected.
 * Branch: main (Shared core used by all 5 pillars)
 * Connects to: ./offline-store.js, ./api-response.js
 */

import { fetchApi, readApiResponse } from './api-response.js';
import { readSaved, readQueue, removeSaved, writeSaved, writeQueue, removeQueue } from './offline-store.js';

export const supportsSync = document.documentElement.hasAttribute('data-vercel') && 'indexedDB' in window;
const scopeKey = 'lcpc:sync-scope';
// The server derives the offline namespace from a SHA-256 digest.
function parseScope(value) {
  if (typeof value !== 'string') return undefined;
  return /^[a-f0-9]{64}$/.exec(value)?.[0];
}
let scope;
try {
  scope = parseScope(localStorage.getItem(scopeKey));
} catch { /* Optional browser storage. */ }
const changes = [
  '/api/study/create', '/api/study/items', '/api/study/update', '/api/study/draw', '/api/themes/save', '/api/uploads/save',
];

function notify() { window.dispatchEvent(new Event('lcpc-sync')); }
const scoped = (key, owner = scope) => owner + ':' + key;
export const savedWork = key => scope ? readSaved(scoped(key)) : Promise.resolve(undefined);
export const keepWork = (key, value) => {
  if (!scope) throw new Error('Open the app online once before saving work for sync.');
  return writeSaved(scoped(key), value);
};

function studySummary(doc) { return { id: doc.doc, kind: doc.kind, name: doc.name }; }
function upsert(items, item) {
  const index = items.findIndex(existing => existing.id === item.id);
  if (index < 0) return [item, ...items];
  return items.map((existing, position) => position === index ? item : existing);
}

function listKey(url) {
  if (url.pathname === '/api/study/docs') return 'study-list';
  if (url.pathname === '/api/study/state') return 'study:' + url.searchParams.get('doc');
  if (url.pathname === '/api/themes/mine') return 'themes:' + (url.searchParams.get('offset') || '0');
  if (url.pathname === '/api/uploads' && url.searchParams.get('scope') === 'mine') return 'uploads:' + url.searchParams;
  return null;
}

function groupFor(path, data) {
  if (path.startsWith('/api/study/')) return 'study:' + (data.doc || data.newId);
  if (path === '/api/themes/save') return 'theme:' + data.id;
  return 'entry:' + (data.id || data.newId);
}

export async function pendingWork() {
  return (await readQueue()).filter(work => work.scope === scope);
}

export async function replaceStudyDraft(doc, item) {
  const drafts = (await pendingWork()).filter(work =>
    work.path === '/api/study/update' && work.data.doc === doc && work.data.item === item);
  await Promise.all(drafts.map(work => removeQueue(work.sequence)));
  notify();
}

function withDrawing(base, result) {
  const drawings = base.drawings || [];
  return { ...base, drawings: result.removed ? drawings.filter(mark => mark.id !== result.removed)
    : [...drawings.filter(mark => mark.id !== result.drawing.id), result.drawing] };
}

function showLocal(key, base, pending) {
  for (const operation of pending) {
    const [path, result] = [operation.path, operation.preview];
    if (key === 'study-list' && path === '/api/study/create') {
      base = { docs: upsert(base?.docs || [], studySummary(result)) };
    } else if (key === operation.group && result) {
      if (path === '/api/study/update' && base) {
        base = { ...base, items: upsert(base.items, result.item) };
      } else if (path === '/api/study/draw' && base) {
        base = withDrawing(base, result);
      } else if (path.startsWith('/api/study/')) {
        base = result;
      } else if (path === '/api/uploads/save') {
        base = result;
      } else if (path === '/api/themes/save') {
        base = result;
      }
    } else if (key === 'themes:0' && path === '/api/themes/save') {
      base = { ...base, themes: upsert(base?.themes || [], result) };
    } else if (key.startsWith('uploads:') && path === '/api/uploads/save') {
      const query = new URLSearchParams(key.slice(8));
      const entry = result.entry;
      if (query.get('kind') && !query.get('kind').split(',').includes(entry.kind)) continue;
      if (query.get('subject') && query.get('subject').toLowerCase() !== entry.subject.toLowerCase()) continue;
      if (query.get('q') && ![entry.topic, entry.subject].some(text => text.toLowerCase().includes(query.get('q').toLowerCase()))) continue;
      if (Number(query.get('offset')) > 0) continue;
      base = { nextOffset: null, ...base, entries: upsert(base?.entries || [], entry) };
    }
  }
  return base;
}

function empty(key) {
  if (key === 'study-list') return { docs: [] };
  if (key.startsWith('themes:')) return { themes: [], hasMore: false };
  if (key.startsWith('uploads:')) return { entries: [], nextOffset: null };
}

async function readView(key, operations) {
  return showLocal(key, await savedWork(key) ?? empty(key), operations || await pendingWork());
}

async function saveRead(key, value, owner) {
  await writeSaved(scoped(key, owner), value);
  if (key.startsWith('themes:')) {
    await Promise.all(value.themes.map(theme => writeSaved(scoped('theme:' + theme.id, owner), theme)));
  }
}

async function saveWrite(path, data, value, owner) {
  const group = groupFor(path, data);
  const put = (key, result) => writeSaved(scoped(key, owner), result);
  const get = key => readSaved(scoped(key, owner));
  if (path === '/api/study/update') {
    const base = await get(group);
    if (base) await put(group, { ...base, items: upsert(base.items, value.item) });
  } else if (path === '/api/study/draw') {
    const base = await get(group);
    if (base) await put(group, withDrawing(base, value));
  } else if (path.startsWith('/api/study/')) {
    await put(group, value);
    if (path === '/api/study/create') {
      await put('study-list', { docs: upsert((await get('study-list'))?.docs || [], studySummary(value)) });
    }
  } else {
    await put(group, value);
    const key = path === '/api/themes/save' ? 'themes:0' : 'uploads:scope=mine&q=&kind=&sort=newest&offset=0';
    const field = path === '/api/themes/save' ? 'themes' : 'entries';
    const base = await get(key) || empty(key);
    await put(key, { ...base, [field]: upsert(base[field], value.entry || value) });
  }
}

async function preview(path, data, group, operations) {
  const base = await readView(group, operations);
  if (path === '/api/study/draw' && base) {
    if (data.shape === 'erase') return { removed:data.mark };
    return { drawing:{id:data.newId, shape:data.shape, color:data.color, points:data.points} };
  }
  if (path === '/api/study/create') {
    return { doc: data.newId, name: data.name, kind: data.kind, owner: true, items: [], people: [] };
  }
  if (path === '/api/study/items' && base) {
    const count = base.items.length;
    const added = { id: data.newId, body: data.body ?? '', x: (count % 3) * .44, y: (Math.floor(count / 3) % 4) * .25, revision: 1 };
    return { ...base, items: [...base.items, added], added: added.id };
  }
  if (path === '/api/study/update' && base) {
    const item = base.items.find(item => item.id === data.item);
    if (item) return { item: { ...item, body: data.body, x: data.x, y: data.y, revision: data.revision + 1 } };
  }
  if (path === '/api/themes/save') {
    return { visibility: 'private', ...base, id: data.id, theme: data.theme };
  }
  if (path === '/api/uploads/save') {
    return { entry: { views: 0, likes: 0, downloads: 0, votes: 0, ...base?.entry,
      id: data.id || data.newId, kind: data.kind, subject: data.subject, topic: data.topic,
      content: data.content, public: data.public, owned: true, revision: (data.revision || 0) + 1,
      files: [...(base?.entry.files || []).filter(file => data.keep?.includes(file.id)),
        ...data.files.map((file, index) => ({ id: data.fileIds[index], name: file.name,
          size: Math.floor(file.content.length * .75), local: true }))] } };
  }
  throw new Error('Open this item online before editing it offline.');
}

async function send(path, data, options = {}) {
  const response = await fetchApi(path, data === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...options.headers },
    body: JSON.stringify(data), signal: options.signal,
  }).catch(error => {
    // Aborts and timeouts (status 408) keep their own message; only real network failures say offline.
    if (error.name === 'AbortError' || error.status === 408) throw error;
    const failure = new Error('A connection is needed for this action.');
    failure.network = true;
    throw failure;
  });
  return readApiResponse(response);
}

let starting;
let sessionGeneration = 0;

export function forgetSession() {
  sessionGeneration++;
  scope = undefined;
  starting = undefined;
  try {
    localStorage.removeItem(scopeKey);
    localStorage.removeItem('lcpc:community:cache');
    localStorage.setItem('lcpc:account-change', String(Date.now()));
  } catch { /* Storage is optional. */ }
}

async function session(payload = {}) {
  const generation = sessionGeneration;
  const withRooms = Boolean(payload && payload.includeRooms);
  const fetchSession = async () => {
    const guest = await send('/api/session', withRooms ? payload : {});
    if (generation !== sessionGeneration) throw new Error('Session changed.');
    const owner = parseScope(guest.scope);
    if (!owner) throw new Error('Invalid offline session.');
    scope = owner;
    try { localStorage.setItem(scopeKey, scope); } catch { /* Keep this session in memory. */ }
    await keepWork('session', { name: guest.name, scope: guest.scope, account: guest.account }).catch(() => {});
    return guest;
  };
  // A Community bootstrap can also satisfy background session checks.
  if (withRooms && starting) {
    const guest = await starting;
    if (Array.isArray(guest.rooms)) return guest;
    return { ...guest, ...await send('/api/rooms') };
  }
  starting ||= fetchSession().finally(() => { if (generation === sessionGeneration) starting = null; });
  return starting;
}

let syncing = false;
function scheduleSync() {
  syncPending().catch(error => console.warn('Background sync unavailable', error));
}

async function syncPending() {
  if (!supportsSync || syncing || !navigator.onLine || !scope) return;
  syncing = true;
  const run = async () => {
    const list = await pendingWork();
    if (!list.some(work => !work.error)) return;
    const expected = scope;
    const guest = await session();
    if (guest.scope !== expected) { notify(); return; }
    const blocked = new Set(list.filter(work => work.error).map(work => work.group));
    for (const operation of list) {
      if (blocked.has(operation.group)) continue;
      try {
        const value = await send(operation.path, operation.data, { headers: { 'X-LCPC-Operation': operation.id, 'X-LCPC-Scope': expected } });
        await saveWrite(operation.path, operation.data, value, expected);
        await removeQueue(operation.sequence);
        notify();
      } catch (error) {
        if (error.network || !error.status || error.status >= 500 || error.status === 401 || error.status === 429) break;
        blocked.add(operation.group);
        await writeQueue({ ...operation, error: error.message, status: error.status });
        notify();
      }
    }
  };
  try {
    if (navigator.locks) await navigator.locks.request('lcpc-sync', run);
    else await run();
  } finally { syncing = false; }
}

export async function offlineRequest(path, data, options) {
  if (path === '/api/session' && data !== undefined) {
    try { return await session(data); }
    catch (error) {
      if (data?.includeRooms) throw error;
      const saved = error.network && await savedWork('session').catch(() => null);
      if (saved) return saved;
      throw error;
    }
  }
  const url = new URL(path, location.origin);
  const isView = path === '/api/uploads/view' && data?.id;
  const key = isView ? 'entry:' + data.id : data === undefined ? listKey(url) : null;
  if (key) {
    try {
      if (!scope && navigator.onLine) await session();
      const owner = scope;
      const value = await send(path, data, options);
      if (!owner || (isView && !value.entry.owned)) return value;
      await saveRead(key, value, owner).catch(() => {});
      if (options?.serverOnly) return value;
      return showLocal(key, value, await pendingWork().catch(() => []));
    } catch (error) {
      if (options?.serverOnly || !error.network || !scope) throw error;
      const view = await readView(key);
      if (view) return view;
      throw new Error('Open this item online before using it offline.');
    }
  }
  if (scope && data && ['/api/study/delete','/api/study/rename','/api/study/remove-item'].includes(path)) {
    const owner = scope;
    const value = await send(path, data, options);
    const group = scoped('study:' + data.doc, owner);
    const listKey = scoped('study-list', owner);
    try {
      const cached = await readSaved(listKey);
      if (path === '/api/study/delete') {
        const drafts = (await readQueue()).filter(work => work.scope === owner && work.group === 'study:' + data.doc);
        await Promise.all([removeSaved(group), ...drafts.map(work => removeQueue(work.sequence))]);
        if (cached) await writeSaved(listKey, { docs: cached.docs.filter(doc => doc.id !== data.doc) });
      } else {
        await writeSaved(group, value);
        if (cached && path === '/api/study/rename') await writeSaved(listKey, { docs: upsert(cached.docs, studySummary(value)) });
      }
    } catch { /* A successful server edit remains saved if local storage is full. */ }
    return value;
  }
  if (!changes.includes(path) || data === undefined) return send(path, data, options);
  if (!scope) await session();
  if (!scope) return send(path, data, options);

  if (path === '/api/study/create' || path === '/api/study/items' ||
      (path === '/api/study/draw' && data.shape !== 'erase') || (path === '/api/uploads/save' && !data.id)) {
    data = { ...data, newId: crypto.randomUUID() };
  }
  if (path === '/api/uploads/save') data = { ...data, fileIds: data.fileIds ?? data.files.map(() => crypto.randomUUID()) };
  const owner = scope;
  const id = crypto.randomUUID();
  const group = groupFor(path, data);
  const operations = await pendingWork().catch(() => []);
  if (!operations.some(work => work.group === group)) {
    try {
      const value = await send(path, data, {
        ...options, headers: { ...options?.headers, 'X-LCPC-Operation': id, 'X-LCPC-Scope': owner },
      });
      await saveWrite(path, data, value, owner).catch(() => {});
      return value;
    } catch (error) {
      if (!error.network && error.status !== 503) throw error;
    }
  }
  const optimistic = await preview(path, data, group, operations);
  if (path === '/api/uploads/save') {
    await Promise.all(data.files.map((file, index) => keepWork('file:' + data.fileIds[index],
      new Blob([Uint8Array.from(atob(file.content), byte => byte.charCodeAt(0))]))));
  }
  await writeQueue({ id, scope: owner, path, data, group, preview: optimistic });
  notify();
  scheduleSync();
  return { ...optimistic, pending: true };
}

if (supportsSync) {
  window.addEventListener('online', scheduleSync);
  window.addEventListener('pageshow', scheduleSync);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) scheduleSync();
  });
  setInterval(() => {
    if (!document.hidden) scheduleSync();
  }, 45000);
  scheduleSync();
}
