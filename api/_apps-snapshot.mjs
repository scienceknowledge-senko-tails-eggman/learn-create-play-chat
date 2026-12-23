/*
 * Create Pillar — Saved image for Cloud Apps
 * What it does: Names the ready-made computer image that Cloud Apps starts from.
 * Branch: pillar/create (merges to main)
 * Connects to: ./launch.mjs, deploy/apps/README.md
 */
// The Windows and Android image is also the starting point for the Linux desktop.
export const APPS_SNAPSHOT = process.env.SHARED_APPS_SNAPSHOT || 'snap_7440ed8e93eb9ae57a4688fabb3d';
