/*
 * Home Pillar — Sums for the free plan meter
 * What it does: Turns GitHub and Vercel answers into simple rows the home page can draw.
 * Branch: main
 * Connects to: ./plan-usage.mjs, pillars/home/usage-meter.js
 */
const GIGABYTE = 1024 ** 3;

const GITHUB_LIMITS = Object.freeze({
  // GitHub asks for repositories to stay under 1 GB and strongly under 5 GB.
  repositorySizeBytes: 1 * GIGABYTE,
  // Each repository gets 10 GB of Actions cache. Older caches are removed when it is full.
  actionsCacheBytes: 10 * GIGABYTE,
  // Each file attached to a release must be under 2 GB.
  releaseFileBytes: 2 * GIGABYTE,
});

// Vercel product slugs that have a Hobby allowance, with the metric that measures them.
export const VERCEL_METRICS = Object.freeze({
  'cdn-requests': { metric: 'edge_requests', label: 'Page and file requests' },
  'fast-data-transfer': { metric: 'fast_data_transfer', label: 'Data sent to visitors', unit: { kind: 'digitalStorage', name: 'gigabyte' } },
  'fast-origin-transfer': { metric: 'fast_origin_transfer', label: 'Data from server code', unit: { kind: 'digitalStorage', name: 'gigabyte' } },
  'function-invocations': { metric: 'function_invocations', label: 'Server code runs' },
  'active-cpu': { metric: 'fluid_cpu_duration', label: 'Server CPU time', unit: { kind: 'duration', name: 'hour' } },
  'provisioned-memory': { metric: 'fluid_duration', label: 'Server memory time', unit: { kind: 'computeTime', name: 'gigabyte-hour' } },
});

const UNIT_SIZES = Object.freeze({
  byte: 1,
  kilobyte: 1e3,
  megabyte: 1e6,
  gigabyte: 1e9,
  microsecond: 0.001,
  millisecond: 1,
  second: 1e3,
  minute: 6e4,
  hour: 36e5,
  'byte-millisecond': 1,
  'megabyte-millisecond': 1e6,
  'gigabyte-hour': 1e9 * 36e5,
});

export function percentOf(used, limit) {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) return 0;
  return Math.max(0, (used / limit) * 100);
}

function makeRow(id, name, used, limit, unit, note) {
  return { id, name, used, limit, unit, percent: percentOf(used, limit), note };
}

// repository: GET /repos/{owner}/{repo}; cacheUsage: GET /repos/{owner}/{repo}/actions/cache/usage;
// release: GET /repos/{owner}/{repo}/releases/latest. Any of them may be null when GitHub did not answer.
export function buildGithubRows({ repository, cacheUsage, release }) {
  const rows = [];
  if (Number.isFinite(repository?.size)) {
    rows.push(makeRow('repository-size', 'Code and history size', (repository.size * 1024) / GIGABYTE,
      GITHUB_LIMITS.repositorySizeBytes / GIGABYTE, 'GB', 'GitHub asks repositories to stay under 1 GB.'));
  }
  if (Number.isFinite(cacheUsage?.active_caches_size_in_bytes)) {
    rows.push(makeRow('actions-cache', 'Build cache', cacheUsage.active_caches_size_in_bytes / GIGABYTE,
      GITHUB_LIMITS.actionsCacheBytes / GIGABYTE, 'GB', 'When it is full, GitHub deletes the oldest caches by itself.'));
  }
  const sizes = (Array.isArray(release?.assets) ? release.assets : [])
    .map(asset => asset?.size)
    .filter(Number.isFinite);
  if (sizes.length > 0) {
    rows.push(makeRow('release-file', 'Biggest app download', Math.max(...sizes) / GIGABYTE,
      GITHUB_LIMITS.releaseFileBytes / GIGABYTE, 'GB', 'Each release file must be under 2 GB.'));
  }
  if (repository && repository.private === false) {
    rows.push({ id: 'actions-minutes', name: 'Build and test minutes', unlimited: true, note: 'Free and unlimited for public repositories.' });
  }
  return rows.sort((first, second) => (second.percent ?? -1) - (first.percent ?? -1));
}

export function convertUnit(value, metricUnit, wantedUnit) {
  if (!Number.isFinite(value)) return undefined;
  if (!wantedUnit) return value;
  if (metricUnit?.kind !== wantedUnit.kind) return undefined;
  const from = UNIT_SIZES[metricUnit.name];
  const to = UNIT_SIZES[wantedUnit.name];
  if (from === undefined || to === undefined) return undefined;
  return (value * from) / to;
}

// products: the `products` list from GET /v1/billing/pricing.
export function vercelProductsWithAllowance(products) {
  return (Array.isArray(products) ? products : [])
    .filter(product => product?.included && Object.hasOwn(VERCEL_METRICS, product.slug));
}

// answer: the reply from POST /v1/usage-metrics/query for one product.
export function buildVercelRow(product, answer, limitMultiplier = 1) {
  const { label, unit } = VERCEL_METRICS[product.slug];
  const used = convertUnit(answer?.results?.totalValue, answer?.metric?.unit, unit);
  const included = Number(product.included.quantity);
  if (used === undefined || !Number.isFinite(included)) return null;
  const limit = included * limitMultiplier;
  const row = makeRow(product.slug, label, used, limit, product.unit?.plural || '', '');
  row.pausesAtLimit = product.overage === 'blocked';
  return row;
}

// billing: the `billing` object from GET /teams/{id}. Hobby teams can get a short limit increase.
export function activeLimitMultiplier(billing, now = Date.now()) {
  const modifier = billing?.hobbyBlockThresholdModifier?.[0];
  if (!modifier || !(modifier.multiplier > 1) || modifier.startsAt > now || modifier.expiresAt <= now) return 1;
  return modifier.multiplier;
}

// Hobby deployment limits (vercel.com/docs/limits): 100 a day and 32 an hour, previews included.
// Each older deployment frees a slot when it leaves the window.
const VERCEL_DEPLOYMENT_LIMITS = Object.freeze([
  { id: 'deployments-day', name: 'Deployments today', limit: 100, windowMs: 24 * 60 * 60 * 1000, note: 'Counted over the last 24 hours.' },
  { id: 'deployments-hour', name: 'Deployments this hour', limit: 32, windowMs: 60 * 60 * 1000, note: 'Counted over the last hour.' },
]);

// createdTimes: when each recent deployment was made, in milliseconds.
export function buildDeploymentRows(createdTimes, now = Date.now()) {
  return VERCEL_DEPLOYMENT_LIMITS.map(({ id, name, limit, windowMs, note }) => {
    const recent = createdTimes
      .filter(time => Number.isFinite(time) && now - time < windowMs)
      .sort((first, second) => first - second);
    const row = makeRow(id, name, recent.length, limit, 'deployments', note);
    // When full, the deployment that has to leave the window last decides when a slot opens.
    if (recent.length >= limit) row.freesAt = new Date(recent[recent.length - limit] + windowMs).toISOString();
    return row;
  });
}

// statuses: GitHub's combined commit status for main. Vercel says when it stopped deploying.
export function vercelPauseNotice(statuses) {
  const vercel = (Array.isArray(statuses) ? statuses : []).find(status => status?.context === 'Vercel');
  if (!vercel || vercel.state === 'success' || vercel.state === 'pending') return null;
  const description = String(vercel.description || '');
  return /rate limit|limited/i.test(description) ? description.slice(0, 140) : null;
}

export function busiestPercent(rows) {
  return rows.reduce((highest, row) => Math.max(highest, row.percent ?? 0), 0);
}
