import test from 'node:test';
import assert from 'node:assert/strict';

import {
  activeLimitMultiplier,
  buildDeploymentRows,
  buildGithubRows,
  buildVercelRow,
  busiestPercent,
  convertUnit,
  percentOf,
  vercelPauseNotice,
  vercelProductsWithAllowance,
} from '../api/_plan-usage.mjs';

const GIGABYTE = 1024 ** 3;

test('percentOf handles normal, empty, and broken limits', () => {
  assert.equal(percentOf(25, 100), 25);
  assert.equal(percentOf(5, 0), 0);
  assert.equal(percentOf(Number.NaN, 10), 0);
  assert.equal(percentOf(12, 10), 120);
});

test('buildGithubRows turns GitHub answers into sorted rows', () => {
  const rows = buildGithubRows({
    repository: { size: 102_400, private: false },
    cacheUsage: { active_caches_size_in_bytes: 5 * GIGABYTE },
    release: { assets: [{ size: 0.5 * GIGABYTE }, { size: 0.2 * GIGABYTE }, { name: 'no size' }] },
  });
  assert.deepEqual(rows.map(row => row.id), ['actions-cache', 'release-file', 'repository-size', 'actions-minutes']);
  assert.equal(rows[0].percent, 50);
  assert.equal(rows[1].percent, 25);
  assert.ok(Math.abs(rows[2].used - 0.09765625) < 1e-9);
  assert.equal(rows[3].unlimited, true);
});

test('buildGithubRows skips answers GitHub did not give', () => {
  assert.deepEqual(buildGithubRows({ repository: null, cacheUsage: null, release: null }), []);
  const privateRepo = buildGithubRows({ repository: { size: 10, private: true } });
  assert.deepEqual(privateRepo.map(row => row.id), ['repository-size']);
});

test('convertUnit converts matching units and refuses mismatched ones', () => {
  assert.equal(convertUnit(2e9, { kind: 'digitalStorage', name: 'byte' }, { kind: 'digitalStorage', name: 'gigabyte' }), 2);
  assert.equal(convertUnit(72e5, { kind: 'duration', name: 'millisecond' }, { kind: 'duration', name: 'hour' }), 2);
  assert.equal(convertUnit(5, { kind: 'duration', name: 'second' }, { kind: 'digitalStorage', name: 'gigabyte' }), undefined);
  assert.equal(convertUnit(42, undefined, undefined), 42);
  assert.equal(convertUnit(undefined, undefined, undefined), undefined);
});

test('Vercel rows use included amounts, units, and limit increases', () => {
  const products = vercelProductsWithAllowance([
    { slug: 'cdn-requests', included: { quantity: '1000000' }, unit: { plural: 'requests' }, overage: 'blocked' },
    { slug: 'fast-data-transfer', included: { quantity: 100 }, unit: { plural: 'GB' }, overage: 'blocked' },
    { slug: 'web-analytics', included: { quantity: 50000 } },
    { slug: 'active-cpu' },
  ]);
  assert.deepEqual(products.map(product => product.slug), ['cdn-requests', 'fast-data-transfer']);

  const requests = buildVercelRow(products[0], { metric: { unit: { kind: 'count' } }, results: { totalValue: 50_000 } });
  assert.equal(requests.percent, 5);
  assert.equal(requests.unit, 'requests');
  assert.equal(requests.pausesAtLimit, true);

  const transfer = buildVercelRow(products[1], { metric: { unit: { kind: 'digitalStorage', name: 'byte' } }, results: { totalValue: 25e9 } }, 2);
  assert.equal(transfer.limit, 200);
  assert.equal(transfer.percent, 12.5);

  assert.equal(buildVercelRow(products[1], { metric: { unit: { kind: 'duration', name: 'second' } }, results: { totalValue: 1 } }), null);
});

test('activeLimitMultiplier only counts a current increase', () => {
  const now = Date.parse('2026-12-16T00:00:00Z');
  const current = { hobbyBlockThresholdModifier: [{ multiplier: 2, startsAt: now - 1000, expiresAt: now + 1000 }] };
  const expired = { hobbyBlockThresholdModifier: [{ multiplier: 2, startsAt: now - 2000, expiresAt: now - 1000 }] };
  assert.equal(activeLimitMultiplier(current, now), 2);
  assert.equal(activeLimitMultiplier(expired, now), 1);
  assert.equal(activeLimitMultiplier(undefined, now), 1);
});

test('busiestPercent ignores unlimited rows', () => {
  assert.equal(busiestPercent([{ percent: 4 }, { unlimited: true }, { percent: 61 }]), 61);
  assert.equal(busiestPercent([]), 0);
});

test('buildDeploymentRows counts the day and hour windows and says when a slot frees up', () => {
  const now = Date.parse('2026-12-16T12:00:00Z');
  const minute = 60 * 1000;
  const [day, hour] = buildDeploymentRows([now - 5 * minute, now - 90 * minute, now - 25 * 60 * minute, Number.NaN], now);
  assert.equal(day.used, 2);
  assert.equal(hour.used, 1);
  assert.equal(day.freesAt, undefined);

  const times = Array.from({ length: 33 }, (_, index) => now - (index + 1) * minute);
  const [, fullHour] = buildDeploymentRows(times, now);
  assert.equal(fullHour.used, 33);
  assert.equal(fullHour.limit, 32);
  // Two must leave the window to get back under 32: the second-oldest decides.
  const secondOldest = [...times].sort((first, second) => first - second)[1];
  assert.equal(fullHour.freesAt, new Date(secondOldest + 60 * minute).toISOString());
});

test('vercelPauseNotice only reports a Vercel rate limit', () => {
  const limited = [{ context: 'Vercel', state: 'failure', description: 'Deployment rate limited — retry in 24 hours.' }];
  assert.equal(vercelPauseNotice(limited), 'Deployment rate limited — retry in 24 hours.');
  assert.equal(vercelPauseNotice([{ context: 'Vercel', state: 'failure', description: 'Build failed' }]), null);
  assert.equal(vercelPauseNotice([{ context: 'Vercel', state: 'success', description: 'Deployment has completed' }]), null);
  assert.equal(vercelPauseNotice(undefined), null);
});
