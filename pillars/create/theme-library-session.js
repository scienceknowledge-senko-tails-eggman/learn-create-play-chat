/*
 * Create Pillar — Theme Library session
 * What it does: Shares one /api/session request between Theme Library parts.
 * Branch: pillar/create (merges to main)
 * Connects to: ./api.js
 */
import { request } from './api.js';

let pending;
export function themeLibrarySession() {
  pending ||= request('/api/session', {}).finally(() => { pending = null; });
  return pending;
}
