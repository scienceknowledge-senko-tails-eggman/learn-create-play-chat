/* When a new Linux desktop cannot be saved, the site keeps using the newest older one. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { APPS_SNAPSHOT } from '../api/_apps-snapshot.mjs';
import { newestDesktops } from '../tools/build_desktop.mjs';

test('only finished desktops count, and the newest comes first', () => {
  const sandboxes = [
    { name: 'older', createdAt: 1, tags: { desktopBuild: 'a' }, currentSnapshotId: 'snap_old' },
    { name: 'visitor', createdAt: 9, tags: { feature: 'shared-apps' }, currentSnapshotId: 'snap_visitor' },
    { name: 'unfinished', createdAt: 8, tags: { desktopBuild: 'c' }, currentSnapshotId: APPS_SNAPSHOT },
    { name: 'newer', createdAt: 5, tags: { desktopBuild: 'b' }, currentSnapshotId: 'snap_new' },
    { name: 'no tags', createdAt: 7, currentSnapshotId: 'snap_other' },
  ];
  assert.deepEqual(newestDesktops(sandboxes).map((item) => item.name), ['newer', 'older']);
});
