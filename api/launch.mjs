import { Sandbox } from '@vercel/sandbox';
import { randomBytes, createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const snapshotId = 'snap_to6GOrMhGfTGhavOdNKhNWnJEIAq';
const androidSnapshot = 'snap_8StwZyKPBKz4eyWVNtzAQXflsoqL';
const applications = new Set(['editor', 'calculator', 'notepad', 'android']);
const digest = value => createHash('sha256').update(value).digest('hex');

export default async function launch(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST' || req.headers.origin !== 'https://' + req.headers.host ||
      !req.headers['content-type']?.startsWith('application/json')) {
    return res.status(403).end();
  }
  const { app, name, token } = req.body || {};
  if (app === 'close') {
    if (!/^shared-[a-f0-9]{24}$/.test(name) || typeof token !== 'string') return res.status(400).end();
    const instance = await Sandbox.get({ name });
    if (instance.tags?.owner !== digest(token)) return res.status(403).end();
    await instance.stop();
    return res.status(204).end();
  }
  if (!applications.has(app)) return res.status(400).end();
  let instance;
  try {
    const { sandboxes } = await Sandbox.list({ tags: { feature: 'shared-apps' } });
    if (sandboxes.filter(s => ['pending', 'running'].includes(s.status)).length >= 2) {
      return res.status(429).json({ error: 'Both app sessions are busy. Try again in a few minutes.' });
    }
    const key = randomBytes(32).toString('hex');
    instance = await Sandbox.create({
      name: 'shared-' + randomBytes(12).toString('hex'),
      source: { type: 'snapshot', snapshotId: app === 'android' ? androidSnapshot : snapshotId },
      tags: { feature: 'shared-apps', owner: digest(key) },
      persistent: false, networkPolicy: 'deny-all', ports: [8080], timeout: 600000,
    });
    const content = await readFile('deploy/apps/stream.py');
    await instance.writeFiles([{ path: 'stream.py', content }]);
    await instance.runCommand({
      cmd: '/usr/bin/python3', args: ['stream.py', app], env: { APP_TOKEN: key }, detached: true,
    });
    const ready = await instance.runCommand('bash', ['-c',
      'for i in {1..350}; do test -e /tmp/app-ready && exit 0; sleep .1; done; exit 1']);
    if (ready.exitCode) throw new Error('App display failed to start');
    return res.json({ name: instance.name, token: key, url: instance.domain(8080).replace('https:', 'wss:') });
  } catch (error) {
    console.error('Shared app launch failed', error.message);
    await instance?.stop().catch(() => {});
    return res.status(503).json({ error: 'Vercel could not start an app session. Try again later.' });
  }
}
