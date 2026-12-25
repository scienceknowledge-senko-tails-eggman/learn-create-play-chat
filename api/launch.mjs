/*
 * Create Pillar — Start and stop Cloud Apps
 * What it does: Opens Linux, Windows and Android apps in a private cloud computer, and closes them again.
 * Branch: pillar/create (merges to main)
 * Connects to: ./_network-policy.mjs, ./_cloud-files.mjs, ./_one-app.mjs, ./_apps-snapshot.mjs, deploy/vercel/computer.js
 */
import { Sandbox } from '@vercel/sandbox';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  APP_CATALOG,
  NETWORK_MODES,
  buildNetworkPolicy,
  resolveNetworkMode,
} from './_network-policy.mjs';
import { fileStorage } from './_cloud-files.mjs';
import { planLaunch, visitorName } from './_one-app.mjs';
import { APPS_SNAPSHOT } from './_apps-snapshot.mjs';

// Files copied into each new session; they run the app and share its screen.
const SESSION_FILES = ['stream.py', 'android_session.py', 'android_input.py'];
// The hosting plan allows 45 minutes per run. Files live on a separate drive.
export const SESSION_MILLISECONDS = 45 * 60 * 1000;
// Android boots in about 10 seconds; allow 45 before giving up.
const READY_WAIT_STEPS = 450;
const digest = value => createHash('sha256').update(value).digest('hex');

function safeDigestEqual(expectedHex, actualHex) {
  if (typeof expectedHex !== 'string' || typeof actualHex !== 'string') return false;
  if (expectedHex.length !== actualHex.length) return false;
  return timingSafeEqual(Buffer.from(expectedHex, 'utf8'), Buffer.from(actualHex, 'utf8'));
}

async function applyNetworkPolicy(instance, networkPolicy) {
  if (typeof instance.updateNetworkPolicy === 'function') {
    await instance.updateNetworkPolicy(networkPolicy);
    return;
  }
  await instance.update({ networkPolicy });
}

export default async function launch(request, response) {
  response.setHeader('Cache-Control', 'no-store');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  if (request.method !== 'POST' || request.headers.origin !== 'https://' + request.headers.host ||
      !request.headers['content-type']?.startsWith('application/json')) {
    return response.status(403).end();
  }
  const { app, name, token, network } = request.body || {};
  if (app === 'close' || app === 'network') {
    if (!/^shared-[a-f0-9]{24}$/.test(name) || typeof token !== 'string') return response.status(400).end();
    const instance = await Sandbox.get({ name }).catch(() => null);
    // The session has already ended, or never existed.
    if (!instance) return response.status(404).end();
    if (!safeDigestEqual(instance.tags?.owner, digest(token))) return response.status(403).end();
    if (app === 'close') {
      await instance.stop();
      return response.status(204).end();
    }
    if (typeof network !== 'string' || !NETWORK_MODES.includes(network)) {
      return response.status(400).json({ error: 'Choose offline, allowlist, or online network access.' });
    }
    let networkPolicy;
    try {
      networkPolicy = buildNetworkPolicy(network);
    } catch (error) {
      return response.status(403).json({ error: error.message });
    }
    try {
      await applyNetworkPolicy(instance, networkPolicy);
      await instance.writeFiles([{ path: '.app-network', content: Buffer.from(network) }]).catch(() => {});
      return response.json({ network });
    } catch (error) {
      console.error('Shared app network update failed', error.message);
      return response.status(503).json({ error: 'Could not update network access for this session.' });
    }
  }
  if (!Object.hasOwn(APP_CATALOG, app)) return response.status(400).end();
  let networkMode;
  let networkPolicy;
  try {
    networkMode = resolveNetworkMode(app, network);
    networkPolicy = buildNetworkPolicy(networkMode);
  } catch (error) {
    const status = error.message.includes('disabled') ? 403 : 400;
    return response.status(status).json({ error: error.message });
  }
  let instance;
  try {
    const visitor = await visitorName(request.headers.cookie).catch(() => null);
    if (!visitor) {
      return response.status(401).json({ error: 'Could not check who is opening the app. Reload the page and try again.' });
    }
    const { sandboxes } = await Sandbox.list({ tags: { feature: 'shared-apps' } });
    const openApps = sandboxes.filter(sandbox => ['pending', 'running'].includes(sandbox.status));
    const { status, close, ...refusal } = planLaunch(openApps, visitor, request.body.replace);
    if (status) return response.status(status).json(refusal);
    await Promise.all(close.map(async name => (await Sandbox.get({ name })).stop()));
    const saved = request.body.storage === 'saved';
    const storage = await fileStorage(request.headers.cookie, saved).catch(() => ({
      status: 503, error: 'Could not open your private drive. Try again later or choose Temporary.',
    }));
    if (storage.error) return response.status(storage.status).json({ error: storage.error });
    const key = randomBytes(32).toString('hex');
    const desktop = app === 'linux-desktop';
    const snapshotId = desktop ? await readFile('deploy/apps/desktop-image.txt', 'utf8') : APPS_SNAPSHOT;
    instance = await Sandbox.create({
      ...storage,
      name: 'shared-' + randomBytes(12).toString('hex'),
      source: { type: 'snapshot', snapshotId },
      tags: { feature: 'shared-apps', owner: digest(key), visitor, network: networkMode },
      persistent: false, networkPolicy, ports: [8080], timeout: SESSION_MILLISECONDS,
    });
    const files = desktop ? [...SESSION_FILES, 'desktop.py'] : SESSION_FILES;
    const sessionFiles = await Promise.all(files.map(async path => ({
      path, content: await readFile('deploy/apps/' + path),
    })));
    await instance.writeFiles([
      ...sessionFiles,
      { path: '.app-network', content: Buffer.from(networkMode) },
    ]);
    await instance.runCommand({
      cmd: '/usr/bin/python3',
      args: ['stream.py', app],
      env: { APP_TOKEN: key, APP_NETWORK: networkMode, CLOUD_FILES: saved ? '1' : '0' },
      detached: true,
    });
    const ready = await instance.runCommand('bash', ['-c',
      `for i in {1..${READY_WAIT_STEPS}}; do test -e .app-failed && exit 2; test -e .app-ready && exit 0; sleep .1; done; exit 1`]);
    if (ready.exitCode) throw new Error('App display failed to start');
    return response.json({
      name: instance.name,
      saved,
      remainingMs: instance.expiresAt ? instance.expiresAt.getTime() - Date.now() : SESSION_MILLISECONDS,
      token: key,
      network: networkMode,
      url: instance.domain(8080).replace('https:', 'wss:'),
    });
  } catch (error) {
    console.error('Shared app launch failed', error.message);
    await instance?.stop().catch(() => {});
    return response.status(503).json({ error: 'Vercel could not start an app session. Try again later.' });
  }
}
