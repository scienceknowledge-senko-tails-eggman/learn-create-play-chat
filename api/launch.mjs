import { Sandbox } from '@vercel/sandbox';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  APP_CATALOG,
  NETWORK_MODES,
  buildNetworkPolicy,
  resolveNetworkMode,
} from './_network-policy.mjs';

const snapshots = {
  desktop: process.env.SHARED_APPS_DESKTOP_SNAPSHOT || 'snap_uBKZwcDksgfeAqWAiecwRsTI2s0l',
  android: process.env.SHARED_APPS_ANDROID_SNAPSHOT || 'snap_dJFbO0iydjomIpLAL0qVio2MA4QD',
  apk: process.env.SHARED_APPS_APK_SNAPSHOT || 'snap_WDQWmo8CXA8P6FCIHzKAAuzdtvs8',
};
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

export default async function launch(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (req.method !== 'POST' || req.headers.origin !== 'https://' + req.headers.host ||
      !req.headers['content-type']?.startsWith('application/json')) {
    return res.status(403).end();
  }
  const { app, name, token, network } = req.body || {};
  if (app === 'close' || app === 'network') {
    if (!/^shared-[a-f0-9]{24}$/.test(name) || typeof token !== 'string') return res.status(400).end();
    const instance = await Sandbox.get({ name });
    if (!safeDigestEqual(instance.tags?.owner, digest(token))) return res.status(403).end();
    if (app === 'close') {
      await instance.stop();
      return res.status(204).end();
    }
    if (typeof network !== 'string' || !NETWORK_MODES.includes(network)) {
      return res.status(400).json({ error: 'Choose offline, allowlist, or online network access.' });
    }
    let networkPolicy;
    try {
      networkPolicy = buildNetworkPolicy(network);
    } catch (error) {
      return res.status(403).json({ error: error.message });
    }
    try {
      await applyNetworkPolicy(instance, networkPolicy);
      await instance.writeFiles([{ path: '.app-network', content: Buffer.from(network) }]).catch(() => {});
      return res.json({ network });
    } catch (error) {
      console.error('Shared app network update failed', error.message);
      return res.status(503).json({ error: 'Could not update network access for this session.' });
    }
  }
  const entry = APP_CATALOG[app];
  if (!entry) return res.status(400).end();
  let networkMode;
  let networkPolicy;
  try {
    networkMode = resolveNetworkMode(app, network);
    networkPolicy = buildNetworkPolicy(networkMode);
  } catch (error) {
    const status = error.message.includes('disabled') ? 403 : 400;
    return res.status(status).json({ error: error.message });
  }
  const files = [];
  if (app === 'apk') {
    const payload = req.body.apk;
    if (typeof payload !== 'string' || payload.length > 4 * 1024 * 1024 || !payload.startsWith('UEsDB')) {
      return res.status(400).json({ error: 'Choose a standalone APK up to 3 MiB.' });
    }
    files.push({ path: 'upload.apk', content: Buffer.from(payload, 'base64') });
  }
  let instance;
  try {
    const { sandboxes } = await Sandbox.list({ tags: { feature: 'shared-apps' } });
    if (sandboxes.filter(s => ['pending', 'running'].includes(s.status)).length >= 2) {
      return res.status(429).json({ error: 'Both app sessions are busy. Try again in a few minutes.' });
    }
    const key = randomBytes(32).toString('hex');
    instance = await Sandbox.create({
      name: 'shared-' + randomBytes(12).toString('hex'),
      source: { type: 'snapshot', snapshotId: snapshots[entry.snapshot] },
      tags: { feature: 'shared-apps', owner: digest(key), network: networkMode },
      persistent: false, networkPolicy, ports: [8080], timeout: 600000,
    });
    const content = await readFile('deploy/apps/stream.py');
    await instance.writeFiles([
      ...files,
      { path: 'stream.py', content },
      { path: '.app-network', content: Buffer.from(networkMode) },
    ]);
    await instance.runCommand({
      cmd: '/usr/bin/python3',
      args: ['stream.py', app],
      env: { APP_TOKEN: key, APP_NETWORK: networkMode },
      detached: true,
    });
    const ready = await instance.runCommand('bash', ['-c',
      'for i in {1..450}; do test -e .app-failed && exit 2; test -e .app-ready && exit 0; sleep .1; done; exit 1']);
    if (ready.exitCode && app === 'apk') {
      await instance.stop();
      return res.status(422).json({ error: 'This APK could not start. Try a standalone app with a standard launcher activity and no Play services or native library dependencies.' });
    }
    if (ready.exitCode) throw new Error('App display failed to start');
    return res.json({
      name: instance.name,
      token: key,
      network: networkMode,
      url: instance.domain(8080).replace('https:', 'wss:'),
    });
  } catch (error) {
    console.error('Shared app launch failed', error.message);
    await instance?.stop().catch(() => {});
    return res.status(503).json({ error: 'Vercel could not start an app session. Try again later.' });
  }
}
