import assert from 'node:assert/strict';
import test from 'node:test';
import {
  APP_CATALOG,
  DEFAULT_ALLOWLIST_DOMAINS,
  PRIVATE_SUBNETS,
  buildNetworkPolicy,
  parseExtraDomains,
  resolveNetworkMode,
} from '../api/_network-policy.mjs';

test('auto network mode uses per-app defaults for offline and networked apps', () => {
  assert.equal(resolveNetworkMode('linux-desktop', 'auto', {}), 'offline');
  assert.equal(resolveNetworkMode('windows-notepad-plus-plus', 'auto', {}), 'offline');
  assert.equal(resolveNetworkMode('windows-7zip', 'auto', {}), 'offline');
  assert.equal(resolveNetworkMode('android-notes', 'auto', {}), 'offline');
  assert.equal(resolveNetworkMode('android-home', 'auto', {}), 'offline');
  assert.equal(resolveNetworkMode('android-firefox', 'auto', {}), 'allowlist');
  assert.equal(resolveNetworkMode('android-fdroid', 'auto', {}), 'allowlist');
});

test('explicit network modes override per-app defaults and reject invalid values', () => {
  assert.equal(resolveNetworkMode('windows-winmerge', 'allowlist', {}), 'allowlist');
  assert.equal(resolveNetworkMode('android-home', 'online', {}), 'online');
  assert.equal(resolveNetworkMode('android-firefox', 'offline', {}), 'offline');
  assert.throws(() => resolveNetworkMode('unknown-app', 'auto', {}), RangeError);
  assert.throws(() => resolveNetworkMode('apk', 'auto', {}), RangeError);
  assert.throws(() => resolveNetworkMode('windows-7zip', 'allow-all', {}), RangeError);
  assert.throws(() => resolveNetworkMode('windows-7zip', 123, {}), RangeError);
});

test('buildNetworkPolicy blocks private subnets in allowlist and online modes', () => {
  assert.equal(buildNetworkPolicy('offline', {}), 'deny-all');

  const allowlist = buildNetworkPolicy('allowlist', {
    SHARED_APPS_EXTRA_DOMAINS: ' *.nasa.gov , bad domain , api.dictionaryapi.dev ',
  });
  assert.ok(allowlist.allow.includes('*.wikipedia.org'));
  assert.ok(allowlist.allow.includes('*.nasa.gov'));
  assert.ok(allowlist.allow.includes('api.dictionaryapi.dev'));
  assert.ok(!allowlist.allow.includes('bad domain'));
  assert.deepEqual(allowlist.subnets.deny, [...PRIVATE_SUBNETS]);

  const online = buildNetworkPolicy('online', {});
  assert.equal(online.subnets.allow.length, 1);
  assert.ok(online.subnets.allow[0].endsWith('/0'));
  assert.deepEqual(online.subnets.deny, [...PRIVATE_SUBNETS]);
  assert.ok(online.subnets.deny.includes(`${169}.${254}.0.0/16`));
  assert.ok(online.subnets.deny.includes(`${10}.0.0.0/8`));
});

test('SHARED_APPS_ALLOW_ONLINE=0 disables public internet mode', () => {
  const env = { SHARED_APPS_ALLOW_ONLINE: '0' };
  assert.throws(() => resolveNetworkMode('android-home', 'online', env), /disabled/);
  assert.throws(() => buildNetworkPolicy('online', env), /disabled/);
  assert.equal(resolveNetworkMode('android-home', 'allowlist', env), 'allowlist');
});

test('parseExtraDomains sanitizes, deduplicates, and validates wildcard hostnames', () => {
  assert.deepEqual(
    parseExtraDomains('Example.ORG, *.Example.ORG, example.org, http://bad.example, a*.bad.org, localhost'),
    ['example.org', '*.example.org'],
  );
  assert.ok(DEFAULT_ALLOWLIST_DOMAINS.length > 0);
  // A Set lookup checks for the exact domain in the list, not part of a URL.
  assert.ok(new Set(DEFAULT_ALLOWLIST_DOMAINS).has('f-droid.org'));
  assert.equal(Object.keys(APP_CATALOG).length, 13);
});

test('private files use only the verified account and follow it across devices', async () => {
  const { verifiedDriveName } = await import('../api/_cloud-files.mjs');
  const account = (scope, signedIn = true) => async (url, options) => {
    assert.equal(new URL(url).pathname, '/api/session');
    assert.equal(options.redirect, 'error');
    assert.ok(!options.headers.Cookie.includes('unrelated'));
    return Response.json({ scope, account: signedIn });
  };
  const first = 'one_step_session=a_first; unrelated=skip';
  const second = 'one_step_session=a_second';
  const same = account('a'.repeat(64));
  const name = await verifiedDriveName(first, same);
  assert.ok(name.startsWith('files-'));
  assert.equal(await verifiedDriveName(second, same), name);
  assert.notEqual(await verifiedDriveName(first, account('b'.repeat(64))), name);
  assert.equal(await verifiedDriveName(first, account('a'.repeat(64), false)), null);
  assert.equal(await verifiedDriveName(first, account('invalid')), null);
  assert.equal(await verifiedDriveName(undefined, same), null);
});

test('each person has one cloud app, and both places are never taken by one person', async () => {
  const { planLaunch, visitorName } = await import('../api/_one-app.mjs');
  const app = (name, visitor) => ({ name, tags: { visitor } });
  assert.deepEqual(planLaunch([app('one', 'sam')], 'alex', false), { close: [] });
  assert.equal(planLaunch([app('one', 'sam')], 'sam', undefined).alreadyOpen, true);
  assert.deepEqual(planLaunch([app('one', 'sam'), app('two', 'alex')], 'sam', true), { close: ['one'] });
  assert.equal(planLaunch([app('one', 'sam'), app('two', 'alex')], 'kim', true).status, 429);
  const site = headers => async () => Response.json({ scope: 'a'.repeat(64), account: false }, { headers });
  assert.match(await visitorName('one_step_session=guest', site({})), /^[a-f0-9]{64}$/);
  assert.equal(await visitorName('one_step_session=made-up', site({ 'Set-Cookie': 'one_step_session=new' })), null);
  assert.equal(await visitorName('', site({})), null);
});

test('temporary sessions never mount drives and private sessions fail closed', async () => {
  const { fileStorage } = await import('../api/_cloud-files.mjs');
  const { SESSION_MILLISECONDS } = await import('../api/launch.mjs');
  assert.equal(SESSION_MILLISECONDS, 45 * 60 * 1000);
  assert.deepEqual(await fileStorage('', false, assert.fail), {});
  assert.equal((await fileStorage('', true, () => null)).status, 401);
  const drive = { region: 'iad1' };
  const drives = { getOrCreate({ name, maxSize }) {
    assert.equal(name, 'verified');
    assert.equal(maxSize, 1024 ** 3);
    return drive;
  } };
  const open = () => fileStorage('cookie', true, () => 'verified', drives);
  assert.equal((await open()).mounts['/vercel/Cloud'], drive);
  drive.currentSessionId = 'in-use';
  assert.equal((await open()).status, 409);
});
