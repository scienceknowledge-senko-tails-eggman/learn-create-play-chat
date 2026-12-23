/*
 * Tools — Old site version cleanup
 * What it does: Deletes old Vercel deployments and keeps the newest few.
 * Branch: main
 * Connects to: .github/workflows/vercel-cleanup.yml
 */
import process from 'node:process';

const token = String(process.env.VERCEL_TOKEN || '').trim();
const teamId = String(process.env.VERCEL_TEAM_ID || '').trim();
const projectId = String(process.env.VERCEL_PROJECT_ID || '').trim();
const keepCount = Math.max(1, Math.min(20, Number.parseInt(process.env.VERCEL_KEEP_DEPLOYMENTS || '2', 10) || 2));

if (!token || !projectId) {
  console.log('VERCEL_TOKEN or VERCEL_PROJECT_ID not configured; skipping cleanup.');
  process.exit(0);
}

const headers = { Authorization: `Bearer ${token}` };

async function api(path, options = {}) {
  const response = await fetch(`https://api.vercel.com${path}`, { ...options, headers });
  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function withTeam(params) {
  if (teamId) params.set('teamId', teamId);
  return params.toString();
}

const projectQuery = withTeam(new URLSearchParams());
const projectResponse = await api(`/v9/projects/${encodeURIComponent(projectId)}${projectQuery ? `?${projectQuery}` : ''}`);
if (projectResponse.status < 200 || projectResponse.status >= 300) {
  console.error(`Failed to fetch Vercel project (${projectResponse.status}).`);
  process.exit(1);
}

const activeProdId = projectResponse.data?.targets?.production?.id || null;
if (!activeProdId) {
  console.log('No active production deployment found; skipping cleanup to stay safe.');
  process.exit(0);
}

const all = [];
let until = null;
while (true) {
  const query = new URLSearchParams({ projectId, limit: '100' });
  if (teamId) query.set('teamId', teamId);
  if (until) query.set('until', String(until));
  const response = await api(`/v6/deployments?${query.toString()}`);
  if (response.status < 200 || response.status >= 300) {
    console.error(`Failed to list Vercel deployments (${response.status}).`);
    process.exit(1);
  }
  const batch = Array.isArray(response.data?.deployments) ? response.data.deployments : [];
  if (!batch.length) break;
  all.push(...batch);
  if (!response.data?.pagination?.next) break;
  until = response.data.pagination.next;
}

const readyProduction = all.filter((deployment) => deployment.target === 'production' && (deployment.readyState || deployment.state) === 'READY');
if (!readyProduction.length) {
  console.log('No READY production deployment found; skipping cleanup to stay safe.');
  process.exit(0);
}

const keepIds = new Set();
if (readyProduction.some((deployment) => deployment.uid === activeProdId)) {
  keepIds.add(activeProdId);
}
for (const deployment of readyProduction) {
  if (keepIds.size >= keepCount) break;
  keepIds.add(deployment.uid);
}

// Keep everything from the last 24 hours. Vercel counts deleted deployments toward the
// daily limit, and the home page usage meter can only count the ones still listed.
const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
const toDelete = all.filter((deployment) => {
  if (keepIds.has(deployment.uid)) return false;
  if (Number(deployment.createdAt ?? deployment.created) > dayAgo) return false;
  const state = deployment.readyState || deployment.state;
  if (state === 'BUILDING' || state === 'INITIALIZING' || state === 'QUEUED') return false;
  return true;
});
console.log(`Found ${all.length} deployment(s). Keeping ${keepIds.size}. Deleting ${toDelete.length}.`);

let deleted = 0;
let failed = 0;
for (let i = 0; i < toDelete.length; i += 5) {
  const chunk = toDelete.slice(i, i + 5);
  const results = await Promise.all(chunk.map(async (deployment) => {
    const query = withTeam(new URLSearchParams());
    const response = await api(`/v13/deployments/${encodeURIComponent(deployment.uid)}${query ? `?${query}` : ''}`, { method: 'DELETE' });
    return { uid: deployment.uid, status: response.status };
  }));
  for (const result of results) {
    if (result.status >= 200 && result.status < 300) deleted += 1;
    else failed += 1;
  }
}

console.log(`Vercel cleanup finished: deleted=${deleted}, failed=${failed}, kept=${keepIds.size}`);
if (failed > 0) {
  process.exit(1);
}
