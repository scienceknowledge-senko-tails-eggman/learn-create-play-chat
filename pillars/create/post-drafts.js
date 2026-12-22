/*
 * Create Pillar — Drafts
 * What it does: Keeps unfinished posts, with their photos and videos, on this device.
 * Branch: pillar/create (merges to main)
 * Connects to: ./composer.js, ./media.js, ../shared/offline-sync.js
 */
import { keepWork, savedWork } from './offline-sync.js';

const LIST = 'post-drafts';
const MAX_DRAFTS = 30;

export async function listDrafts() {
  return (await Promise.resolve(savedWork(LIST)).catch(() => null)) || [];
}
export const readDraft = (key) => Promise.resolve(savedWork('post-draft:' + key)).catch(() => null);

export async function saveDraft(key, post) {
  const others = (await listDrafts()).filter((draft) => draft.key !== key);
  await keepWork('post-draft:' + key, post);
  await keepWork(LIST, [{ key, topic: post.topic, kind: post.kind, updated: post.updated }, ...others].slice(0, MAX_DRAFTS));
  // The oldest draft makes room for the newest one.
  for (const old of others.slice(MAX_DRAFTS - 1)) await keepWork('post-draft:' + old.key, null);
}
export async function forgetDraft(key) {
  await keepWork('post-draft:' + key, null);
  await keepWork(LIST, (await listDrafts()).filter((draft) => draft.key !== key));
}
