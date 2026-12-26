/*
 * What it does: Prepares a reusable Linux desktop image on Vercel before visitors arrive.
 * Branch: main
 * Connects to: deploy/apps/provision-desktop.sh and api/launch.mjs
 */
import { Sandbox, Snapshot } from '@vercel/sandbox';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { APPS_SNAPSHOT } from '../api/_apps-snapshot.mjs';

/* The newest desktop from an earlier deployment that still exists. */
async function findOlderDesktop() {
  const everyPage = await Sandbox.list();
  const desktops = newestDesktops(await everyPage.toArray());
  for (const { currentSnapshotId } of desktops) {
    const { status } = await Snapshot.get({ snapshotId: currentSnapshotId }).catch(() => ({}));
    if (status === 'created') return currentSnapshotId;
  }
  return null;
}

export function newestDesktops(sandboxes) {
  return sandboxes
    .filter(item => item.tags?.desktopBuild && item.currentSnapshotId && item.currentSnapshotId !== APPS_SNAPSHOT)
    .sort((first, second) => second.createdAt - first.createdAt);
}

async function prepareDesktop() {
  if (process.env.LINUX_DESKTOP_SNAPSHOT) return process.env.LINUX_DESKTOP_SNAPSHOT;
  const setup = await readFile('deploy/apps/provision-desktop.sh');
  const version = createHash('sha256').update(APPS_SNAPSHOT).update(setup).digest('hex');
  const tags = { desktopBuild: version };
  const { sandboxes } = await Sandbox.list({ tags });
  const image = sandboxes.find(item => item.tags?.desktopBuild === version && item.currentSnapshotId && item.currentSnapshotId !== APPS_SNAPSHOT);
  if (image) return image.currentSnapshotId;

  // Only this clean build machine is saved. Visitor sessions are always disposable.
  const builder = await Sandbox.create({
    source: { type: 'snapshot', snapshotId: APPS_SNAPSHOT },
    persistent: false, timeout: 5 * 60 * 1000,
  });
  try {
    await builder.writeFiles([{ path: 'setup.sh', content: setup }]);
    const result = await builder.runCommand('bash', ['setup.sh']);
    if (result.exitCode !== 0) throw new Error('Linux desktop setup failed: ' + await result.stderr());
    await builder.update({ tags, persistent: true, snapshotExpiration: 0 });
    const { snapshot } = await builder.stop();
    if (!snapshot?.id) throw new Error('No desktop image returned by Vercel.');
    return snapshot.id;
  } catch (error) {
    await builder.stop().catch(() => {});
    // A full storage must not stop the whole site from updating. The older desktop still works.
    const older = await findOlderDesktop();
    if (!older) throw error;
    console.warn('The new Linux desktop could not be saved, so the older one stays.', error.message);
    return older;
  }
}

if (process.env.VERCEL === '1') {
  const image = await prepareDesktop();
  await writeFile('deploy/apps/desktop-image.txt', image);
  console.log('Linux desktop image ready', image);
}
