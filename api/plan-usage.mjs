// Public, read-only summary of how much of the GitHub Free and Vercel Hobby limits the site uses.
// Tokens stay on the server. Only rounded totals are sent to visitors.
import {
  activeLimitMultiplier,
  buildDeploymentRows,
  buildGithubRows,
  buildVercelRow,
  busiestPercent,
  VERCEL_METRICS,
  vercelPauseNotice,
  vercelProductsWithAllowance,
} from './_plan-usage.mjs';

const GITHUB_OWNER = process.env.RELEASES_GITHUB_OWNER || 'scienceknowledge-senko-tails-eggman';
const GITHUB_REPO = process.env.RELEASES_GITHUB_REPO || 'learn-create-play-chat';
const CACHE_TTL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 10000;
let cachedSummary = null;

function upstreamSignal() {
  return typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) : undefined;
}

function githubHeaders() {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'learn-create-play-chat-usage-meter' };
  const token = process.env.GITHUB_TOKEN || process.env.RELEASES_GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function readGithubJson(path) {
  try {
    const signal = upstreamSignal();
    const response = await fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}${path}`, {
      headers: githubHeaders(),
      ...(signal ? { signal } : {}),
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

async function loadGithub() {
  const [repository, cacheUsage, release] = await Promise.all([
    readGithubJson(''),
    readGithubJson('/actions/cache/usage'),
    readGithubJson('/releases/latest'),
  ]);
  const rows = buildGithubRows({ repository, cacheUsage, release });
  return { plan: 'GitHub Free', available: rows.length > 0, rows };
}

async function readVercelJson(path, options = {}, query = {}) {
  const token = process.env.VERCEL_USAGE_TOKEN;
  const teamId = process.env.VERCEL_USAGE_TEAM_ID;
  const signal = upstreamSignal();
  const response = await fetch(`https://api.vercel.com${path}?${new URLSearchParams({ ...query, teamId })}`, {
    ...options,
    ...(signal ? { signal } : {}),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (!response.ok) throw new Error(`Vercel usage lookup failed (${response.status})`);
  return response.json();
}

// Lists every deployment made in the last 24 hours across the team (100 per page).
async function loadDeploymentTimes(now) {
  const times = [];
  let until = null;
  for (let page = 0; page < 5; page += 1) {
    const query = { limit: '100', since: String(now - DAY_MS) };
    if (until) query.until = String(until);
    const answer = await readVercelJson('/v6/deployments', {}, query);
    const deployments = Array.isArray(answer?.deployments) ? answer.deployments : [];
    times.push(...deployments.map(deployment => Number(deployment.createdAt ?? deployment.created)));
    until = answer?.pagination?.next;
    if (!until || deployments.length === 0) break;
  }
  return times;
}

async function loadVercel() {
  if (!process.env.VERCEL_USAGE_TOKEN || !process.env.VERCEL_USAGE_TEAM_ID) {
    return { plan: 'Vercel Hobby', available: false, rows: [] };
  }
  try {
    const to = new Date();
    const from = new Date(to.getTime() - 30 * DAY_MS);
    const [pricing, team, mainStatus] = await Promise.all([
      readVercelJson('/v1/billing/pricing'),
      readVercelJson(`/teams/${encodeURIComponent(process.env.VERCEL_USAGE_TEAM_ID)}`).catch(() => null),
      readGithubJson('/commits/main/status'),
    ]);
    const multiplier = activeLimitMultiplier(team?.billing);
    const products = vercelProductsWithAllowance(pricing?.products);
    const [rows, deploymentTimes] = await Promise.all([
      Promise.all(products.map(async product => {
        const { metric } = VERCEL_METRICS[product.slug];
        const answer = await readVercelJson('/v1/usage-metrics/query', {
          method: 'POST',
          body: JSON.stringify({
            metric,
            from: from.toISOString(),
            to: to.toISOString(),
            format: 'scalar',
            views: { total: { groupBy: [] } },
            userAgent: 'learn-create-play-chat-usage-meter',
          }),
        });
        return buildVercelRow(product, answer, multiplier);
      })),
      loadDeploymentTimes(to.getTime()).catch(() => null),
    ]);
    if (deploymentTimes) rows.push(...buildDeploymentRows(deploymentTimes, to.getTime()));
    const cleanRows = rows.filter(Boolean).sort((first, second) => second.percent - first.percent);
    const paused = vercelPauseNotice(mainStatus?.statuses);
    return { plan: 'Vercel Hobby', available: cleanRows.length > 0, rows: cleanRows, paused };
  } catch (error) {
    console.error('Usage meter:', error?.message || error);
    return { plan: 'Vercel Hobby', available: false, rows: [] };
  }
}

async function loadSummary() {
  if (cachedSummary && Date.now() < cachedSummary.expiresAt) return cachedSummary.summary;
  const [github, vercel] = await Promise.all([loadGithub(), loadVercel()]);
  const summary = {
    updatedAt: new Date().toISOString(),
    busiestPercent: busiestPercent([...github.rows, ...vercel.rows]),
    github,
    vercel,
  };
  cachedSummary = { expiresAt: Date.now() + CACHE_TTL_MS, summary };
  return summary;
}

export async function GET() {
  const summary = await loadSummary();
  return new Response(JSON.stringify(summary), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
