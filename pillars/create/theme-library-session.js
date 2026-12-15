import { request } from './api.js';

let pending;
export function themeLibrarySession() {
  pending ||= request('/api/session', {}).finally(() => { pending = null; });
  return pending;
}
