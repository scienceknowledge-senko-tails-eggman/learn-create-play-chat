/**
 * Shared API Request Helper.
 * Pillar: Shared (used by Home, Learn, Create, Play, and Chat).
 * Sends same-origin requests to /api/* and shares in-flight /api/session calls.
 */
import { fetchApi, readApiResponse } from './api-response.js';
import { offlineRequest, supportsSync } from './offline-sync.js';

let inFlightSession = null;
let cachedSession = null;
let cachedSessionAt = 0;
const SESSION_CACHE_MS = 15000;

function isPlainSessionRequest(path, payload, options) {
  if (path !== '/api/session' || !payload || typeof payload !== 'object') return false;
  if (options && (options.signal || options.headers)) return false;
  return Object.keys(payload).length === 0;
}

export function clearSessionCache() {
  cachedSession = null;
  cachedSessionAt = 0;
  inFlightSession = null;
}

export async function request(path, payload, options = {}) {
  if (path.startsWith('/api/account/') || path === '/api/profile' || path === '/api/name') {
    clearSessionCache();
  }
  if (isPlainSessionRequest(path, payload, options)) {
    if (cachedSession && Date.now() - cachedSessionAt < SESSION_CACHE_MS) {
      return cachedSession;
    }
    if (inFlightSession) return inFlightSession;
  }

  const sendRequest = async () => {
    if (supportsSync) return offlineRequest(path, payload, options);
    const fetchOptions = payload === undefined ? {} : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      ...options,
    };
    const response = await fetchApi(path, fetchOptions);
    return readApiResponse(response);
  };

  if (path === '/api/session' && payload && typeof payload === 'object') {
    const promise = sendRequest().then(result => {
      if (result && typeof result === 'object' && typeof result.name === 'string') {
        cachedSession = { name: result.name, scope: result.scope, account: result.account };
        cachedSessionAt = Date.now();
      }
      return result;
    }).finally(() => {
      if (inFlightSession === promise) inFlightSession = null;
    });
    if (isPlainSessionRequest(path, payload, options)) inFlightSession = promise;
    return promise;
  }
  return sendRequest();
}
