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
  const res = await fetch(`https://api.vercel.com${path}`, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

function withTeam(params) {
  if (teamId) params.set('teamId', teamId);
  return params.toString();
}

const projectQuery = withTeam(new URLSearchParams());
const projectRes = await api(`/v9/projects/${encodeURIComponent(projectId)}${projectQuery ? `?${projectQuery}` : ''}`);
if (projectRes.status < 200 || projectRes.status >= 300) {
  console.error(`Failed to fetch Vercel project (${projectRes.status}).`);
  process.exit(1);
}

const activeProdId = projectRes.data?.targets?.production?.id || null;
if (!activeProdId) {
  console.log('No active production deployment found; skipping cleanup to stay safe.');
  process.exit(0);
}

const all = [];
let until = null;
while (true) {
  const qs = new URLSearchParams({ projectId, limit: '100' });
  if (teamId) qs.set('teamId', teamId);
  if (until) qs.set('until', String(until));
  const res = await api(`/v6/deployments?${qs.toString()}`);
  if (res.status < 200 || res.status >= 300) {
    console.error(`Failed to list Vercel deployments (${res.status}).`);
    process.exit(1);
  }
  const batch = Array.isArray(res.data?.deployments) ? res.data.deployments : [];
  if (!batch.length) break;
  all.push(...batch);
  if (!res.data?.pagination?.next) break;
  until = res.data.pagination.next;
}

const readyProduction = all.filter((dep) => dep.target === 'production' && (dep.readyState || dep.state) === 'READY');
if (!readyProduction.length) {
  console.log('No READY production deployment found; skipping cleanup to stay safe.');
  process.exit(0);
}

const keepIds = new Set();
if (readyProduction.some((dep) => dep.uid === activeProdId)) {
  keepIds.add(activeProdId);
}
for (const dep of readyProduction) {
  if (keepIds.size >= keepCount) break;
  keepIds.add(dep.uid);
}

// Keep everything from the last 24 hours. Vercel counts deleted deployments toward the
// daily limit, and the home page usage meter can only count the ones still listed.
const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
const toDelete = all.filter((dep) => {
  if (keepIds.has(dep.uid)) return false;
  if (Number(dep.createdAt ?? dep.created) > dayAgo) return false;
  const state = dep.readyState || dep.state;
  if (state === 'BUILDING' || state === 'INITIALIZING' || state === 'QUEUED') return false;
  return true;
});
console.log(`Found ${all.length} deployment(s). Keeping ${keepIds.size}. Deleting ${toDelete.length}.`);

let deleted = 0;
let failed = 0;
for (let i = 0; i < toDelete.length; i += 5) {
  const chunk = toDelete.slice(i, i + 5);
  const results = await Promise.all(chunk.map(async (dep) => {
    const q = withTeam(new URLSearchParams());
    const res = await api(`/v13/deployments/${encodeURIComponent(dep.uid)}${q ? `?${q}` : ''}`, { method: 'DELETE' });
    return { uid: dep.uid, status: res.status };
  }));
  for (const r of results) {
    if (r.status >= 200 && r.status < 300) deleted += 1;
    else failed += 1;
  }
}

console.log(`Vercel cleanup finished: deleted=${deleted}, failed=${failed}, kept=${keepIds.size}`);
if (failed > 0) {
  process.exit(1);
}
