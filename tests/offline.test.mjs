import assert from 'node:assert/strict';
import test from 'node:test';

test('only same-origin activation requests can replace the offline worker', async () => {
  const origin = 'https://club.example';
  const handlers = new Map();
  let activations = 0;
  globalThis.packVersion = 'test';
  globalThis.packFiles = [];
  globalThis.self = {
    location: { origin },
    addEventListener: (type, handler) => handlers.set(type, handler),
    skipWaiting: async () => { activations++; },
  };
  await import('../deploy/vercel/offline-worker.js');
  const activate = (from, data = 'activate-offline-update') => {
    let result;
    handlers.get('message')({ origin: from, data, waitUntil(promise) { result = promise; } });
    return result;
  };
  await activate('https://other.example');
  await activate('');
  await activate(origin, 'other');
  assert.equal(activations, 0);
  await activate(origin);
  assert.equal(activations, 1);
});

test('offline sessions accept only server-format namespace digests', async () => {
  const store = new Map();
  globalThis.location = new URL('https://club.example/');
  globalThis.localStorage = {
    getItem: key => store.get(key),
    setItem: (key, value) => store.set(key, value),
  };
  globalThis.document = { documentElement: { hasAttribute: () => false } };
  const { offlineRequest } = await import('../pillars/shared/offline-sync.js');
  const valid = 'ab'.repeat(32);
  const session = scope => {
    globalThis.fetch = async () => Response.json({ scope });
    return offlineRequest('/api/session', {});
  };
  await session(valid);
  for (const bad of [null, [valid], valid + ':other', 'x'.repeat(64), '']) {
    await assert.rejects(session(bad), /Invalid offline session/);
  }
  assert.equal(store.get('lcpc:sync-scope'), valid);
});

test('direct and offline API calls stay on local routes', async () => {
  globalThis.location = new URL('https://club.example/');
  globalThis.document = { documentElement: { hasAttribute: () => false } };
  const { request } = await import('../pillars/shared/api.js');
  const { offlineRequest } = await import('../pillars/shared/offline-sync.js');
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push(url.href);
    assert.equal(options.mode, 'same-origin');
    assert.equal(options.redirect, 'error');
    return Response.json({ ok: true });
  };
  for (const send of [request, offlineRequest]) {
    for (const path of ['https://other.example/', '//other.example/', '/api/../other', '/api/%2e%2e/other', '/other']) {
      await assert.rejects(send(path, {}), /Invalid API path/);
    }
    await send('/api/feedback?page=2', {});
  }
  assert.deepEqual(calls, Array(2).fill('https://club.example/api/feedback?page=2'));
});

test('Community previews discard legacy profiles, private rooms and user metadata', async () => {
  const store = new Map([['lcpc:community:cache', 'old private data']]);
  globalThis.localStorage = {
    getItem: key => store.get(key) ?? null,
    setItem: (key, value) => store.set(key, value),
    removeItem: key => store.delete(key),
  };
  const { readPublicRooms, savePublicRooms } = await import('../pillars/chat/public-rooms.js');
  assert.deepEqual(readPublicRooms(), []);
  assert.equal(store.size, 0);
  const general = { id: 'general', name: 'General', kind: 'shared' };
  savePublicRooms([{ ...general, owned: true, device: 'private' },
    { kind: 'direct', name: 'private' }, { kind: 'individual', name: 'private' },
    { kind: 'voice', name: 'private', hidden: true }]);
  assert.deepEqual(readPublicRooms(), [general]);
  assert.doesNotMatch(store.get('lcpc:community:public-rooms'), /private|owned/);
});

test('presence shares Community startup and logout clears saved identity', async () => {
  const { request, clearSessionCache } = await import('../pillars/shared/api.js');
  clearSessionCache();
  const store = new Map([['lcpc:community:cache', 'old'], ['lcpc:sync-scope', 'old']]);
  globalThis.localStorage = {
    removeItem: key => store.delete(key),
    setItem: (key, value) => store.set(key, value),
  };
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return Response.json({ name: 'Test', rooms: [] });
  };
  const [community, presence] = await Promise.all([
    request('/api/session', { includeRooms: true }), request('/api/session', {}),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(community.rooms, []);
  assert.equal(presence.name, 'Test');
  await request('/api/account/logout', {});
  assert.deepEqual([...store.keys()], ['lcpc:account-change']);
  await request('/api/session', {});
  assert.equal(calls, 3);
});

test('offline updates reuse unchanged files and roll back failed downloads', async () => {
  const handlers = new Map();
  globalThis.self = {
    location: { origin: 'https://club.example' },
    addEventListener: (type, handler) => handlers.set(type, handler),
  };
  const stores = new Map();
  globalThis.caches = {
    keys: async () => [...stores.keys()],
    delete: name => stores.delete(name),
    open: async name => {
      if (!stores.has(name)) stores.set(name, new Map());
      const files = stores.get(name);
      return {
        match: async key => files.get(key.url || key)?.clone(),
        put: async (key, response) => files.set(key.url || key, response),
      };
    },
  };
  const requests = [];
  globalThis.fetch = async request => {
    requests.push(new URL(request.url).pathname);
    return new Response('file', { status: packVersion === 'broken' ? 503 : 200 });
  };
  async function install(version) {
    globalThis.packVersion = version;
    globalThis.packFiles = ['/constant.js', '/changed.js'];
    globalThis.revisions = { '/constant.js': 'fixed', '/changed.js': version };
    await import('../deploy/vercel/offline-worker.js?' + version);
    let installation;
    handlers.get('install')({ waitUntil(promise) { installation = promise; } });
    await installation;
  }
  await install('first');
  await install('second');
  assert.deepEqual(requests, ['/constant.js', '/changed.js', '/changed.js']);
  await assert.rejects(install('broken'), /Offline file unavailable/);
  assert.ok(stores.has('lcpc-offline-second'));
  assert.equal(stores.has('lcpc-offline-broken'), false);
});

test('offline navigation finds versioned Home scripts by their original paths', async () => {
  const origin = 'https://club.example';
  const handlers = {};
  globalThis.self = { location: { origin }, addEventListener(name, handler) { handlers[name] = handler; } };
  globalThis.packVersion = 'home';
  globalThis.packFiles = ['/workspace.js', '/homepage-customizer.js', '/governance.js', '/town-square.js'];
  globalThis.fetch = async () => { throw new Error('Offline'); };
  globalThis.caches = { open: async () => ({ match: async path => new Response(path) }) };
  await import('../deploy/vercel/offline-worker.js?home');
  for (const path of packFiles) {
    let response;
    handlers.fetch({
      request: new Request(origin + path + '?v=updated'),
      respondWith(value) { response = value; },
    });
    assert.equal(await (await response).text(), path);
  }
});

test('the saved copy opens without the network only when it is exactly the version the page wants', async () => {
  const origin = 'https://club.example';
  const handlers = {};
  globalThis.self = { location: { origin }, addEventListener(name, handler) { handlers[name] = handler; } };
  globalThis.packVersion = 'saved';
  globalThis.packFiles = ['/site.css', '/chunks/home-ABC.js', '/lessons.json'];
  globalThis.revisions = { '/site.css': 'new', '/chunks/home-ABC.js': 'any', '/lessons.json': 'any' };
  globalThis.fetch = async () => new Response('network');
  globalThis.caches = { open: async () => ({ match: async () => new Response('saved') }) };
  await import('../deploy/vercel/offline-worker.js?saved');
  const answers = { '/site.css?v=new': 'saved', '/site.css?v=old': 'network', '/site.css': 'network',
    '/chunks/home-ABC.js': 'saved', '/lessons.json': 'network' };
  for (const [address, expected] of Object.entries(answers)) {
    let response;
    handlers.fetch({ request: new Request(origin + address), respondWith(value) { response = value; } });
    assert.equal(await (await response).text(), expected, address);
  }
});

test('Room Hub checks cached destinations before opening external rooms', async () => {
  const { destinationFor } = await import('../pillars/chat/public-rooms.js');
  const room = { kind: 'voice', provider: 'discord', link: 'https://discord.gg/example' };
  assert.equal(destinationFor(room), room.link);
  assert.equal(destinationFor({ ...room, provider: 'telegram' }), null);
  assert.equal(destinationFor({ ...room, kind: 'direct' }), null);
  for (const link of ['http://discord.gg/example', 'https://discord.gg.example.org/', 'javascript:bad']) {
    assert.equal(destinationFor({ ...room, link }), null);
  }
});
