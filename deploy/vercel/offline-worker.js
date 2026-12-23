/*
 * Shared Core — Offline site
 * What it does: Saves the site on the device, so pages open without internet. The build adds the list of files at the top.
 * Branch: main
 * Connects to: tools/build_hosted_assets.py, pillars/shared/offline.js
 */
const prefix = 'lcpc-offline-';
const cacheName = prefix + packVersion;
const paths = new Set(packFiles);

const manifestPath = '/.lcpc-offline-revisions';

async function previousPack() {
  const names = await caches.keys();
  const name = names.reverse().find(key => key.startsWith(prefix) && key !== cacheName);
  if (!name) return null;
  const cache = await caches.open(name);
  const manifest = await cache.match(manifestPath);
  return manifest ? { cache, revisions: await manifest.json() } : null;
}

// Files in /chunks/ get a new name whenever they change, so a copy of one is never out of date.
const neverChanges = path => path.startsWith('/chunks/');

async function installFile(cache, previous, path) {
  const request = new Request(new URL(path, self.location.origin),
    { cache: neverChanges(path) ? 'default' : 'reload', credentials: 'omit' });
  const unchanged = previous?.revisions[path] === revisions[path];
  const saved = unchanged && await previous.cache.match(request);
  const response = saved || await fetch(request);
  if (response.status !== 200 || response.redirected) throw new Error('Offline file unavailable: ' + path);
  await cache.put(request, response);
}

async function installPack() {
  const previous = await previousPack();
  const cache = await caches.open(cacheName);
  try {
    // Finish each batch before removing an incomplete update.
    for (let offset = 0; offset < packFiles.length; offset += 12) {
      const batch = packFiles.slice(offset, offset + 12);
      const downloads = await Promise.allSettled(batch.map(path => installFile(cache, previous, path)));
      const failure = downloads.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    }
    await cache.put(manifestPath, new Response(JSON.stringify(revisions)));
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

self.addEventListener('install', event => event.waitUntil(installPack()));

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    await Promise.all((await caches.keys())
      .filter(key => key.startsWith(prefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.origin !== self.location.origin) return;
  if (event.data === 'activate-offline-update') event.waitUntil(self.skipWaiting());
});

async function mediaRange(response, range) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  const file = await response.blob();
  const start = match?.[1] ? Number(match[1]) : Math.max(0, file.size - Number(match?.[2]));
  const end = match?.[1] && match[2] ? Math.min(file.size - 1, Number(match[2])) : file.size - 1;
  if (!match || (!match[1] && !match[2]) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      start > end || start >= file.size) {
    return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + file.size } });
  }
  const body = file.slice(start, end + 1, file.type);
  return new Response(body, {
    status: 206,
    headers: {
      'Content-Type': file.type || 'application/octet-stream',
      'Content-Length': String(body.size),
      'Content-Range': `bytes ${start}-${end}/${file.size}`,
      'Accept-Ranges': 'bytes',
    },
  });
}

/* True when the page asks for exactly the version that is saved on this device. */
function savedCopyIsCurrent(url, path) {
  return neverChanges(path) || (Boolean(revisions[path]) && url.searchParams.get('v') === revisions[path]);
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/') || url.pathname.startsWith('/downloads/') ||
      /^\/games\/godot(?:\/|$)/.test(url.pathname)) return;

  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  const inPack = paths.has(path);
  if (!inPack && request.mode !== 'navigate') return;

  event.respondWith((async () => {
    if (inPack && savedCopyIsCurrent(url, path) && !request.headers.has('Range')) {
      const saved = await (await caches.open(cacheName)).match(path);
      if (saved) return saved;
    }
    try {
      return await fetch(request);
    } catch {
      const cache = await caches.open(cacheName);
      const response = inPack ? await cache.match(path) : null;
      if (response) {
        const range = request.headers.get('Range');
        return range ? mediaRange(response, range) : response;
      }
      if (request.mode === 'navigate') return await cache.match('/offline.html') || Response.error();
      return Response.error();
    }
  })());
});
