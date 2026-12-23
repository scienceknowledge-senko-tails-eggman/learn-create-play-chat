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
