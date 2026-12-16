// Pure helpers for the public "how much of the free plans are we using" meter.
// They turn GitHub and Vercel API answers into simple rows the home page can draw.

const GIGABYTE = 1024 ** 3;

export const GITHUB_LIMITS = Object.freeze({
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

export function busiestPercent(rows) {
  return rows.reduce((highest, row) => Math.max(highest, row.percent ?? 0), 0);
}
