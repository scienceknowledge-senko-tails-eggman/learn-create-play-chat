/*
 * Create Pillar — One cloud app per person
 * What it does: Finds out who opens a cloud app, and makes sure nobody takes both places.
 * Branch: pillar/create (merges to main)
 * Connects to: launch.mjs, _cloud-files.mjs, deploy/vercel/computer.js
 */
import { createHash } from 'node:crypto';
import { siteSession } from './_cloud-files.mjs';

const PLACES = 2;

/* A private name for this person, the same in every browser they sign in with. */
export async function visitorName(cookie, send = fetch) {
  const session = await siteSession(cookie, send);
  return session && createHash('sha256').update('cloud-apps:' + session.scope).digest('hex');
}

/* Says which open apps to close first, or why this app cannot open now. */
export function planLaunch(openApps, visitor, replace) {
  const mine = openApps.filter(app => app.tags?.visitor === visitor);
  if (mine.length && replace !== true) {
    return { status: 409, alreadyOpen: true, error: 'You already have an app open. Close it first, so others get a turn.' };
  }
  if (openApps.length - mine.length >= PLACES) {
    return { status: 429, error: 'Both app sessions are busy. Try again in a few minutes.' };
  }
  return { close: mine.map(app => app.name) };
}
