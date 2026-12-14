import { fetchApi, readApiResponse } from './api-response.js';
import { offlineRequest, supportsSync } from './offline-sync.js';

let pendingSession = null;
let cachedSession = null;
let cachedSessionAt = 0;
const SESSION_CACHE_MS = 15000;

function isPlainSessionCall(path, data, options) {
  if (path !== '/api/session' || !data || typeof data !== 'object') return false;
  if (options && (options.signal || options.headers)) return false;
  return Object.keys(data).length === 0;
}

export function clearSessionCache() {
  cachedSession = null;
  cachedSessionAt = 0;
  pendingSession = null;
}

export async function request(path, data, options = {}) {
  if (path.startsWith('/api/account/') || path === '/api/profile' || path === '/api/name') {
    clearSessionCache();
  }
  if (isPlainSessionCall(path, data, options)) {
    if (cachedSession && Date.now() - cachedSessionAt < SESSION_CACHE_MS) {
      return cachedSession;
    }
    if (pendingSession) return pendingSession;
  }

  const run = async () => {
    if (supportsSync) return offlineRequest(path, data, options);
    const config = data === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
      ...options,
    };
    const response = await fetchApi(path, config);
    return readApiResponse(response);
  };

  if (path === '/api/session' && data && typeof data === 'object') {
    const promise = run().then(result => {
      if (result && typeof result === 'object' && typeof result.name === 'string') {
        cachedSession = { name: result.name, scope: result.scope, account: result.account };
        cachedSessionAt = Date.now();
      }
      return result;
    }).finally(() => {
      if (pendingSession === promise) pendingSession = null;
    });
    if (isPlainSessionCall(path, data, options)) pendingSession = promise;
    return promise;
  }
  return run();
}
