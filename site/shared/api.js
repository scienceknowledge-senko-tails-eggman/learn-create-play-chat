/*
 * Shared Core — Talking to the server
 * What it does: Sends requests to /api/ on this site, and asks for the visitor's session only once at a time.
 * Branch: main
 * Connects to: ./api-response.js, ./offline-sync.js, community/server.py
 */
import { fetchApi, readApiResponse } from './api-response.js';
import { forgetSession, offlineRequest, supportsSync } from './offline-sync.js';

let sessionGeneration = 0;
let inFlightSession = null;
let cachedSession = null;
let cachedSessionAt = 0;
const SESSION_CACHE_MS = 45000;

function sessionType(path, payload, options) {
  if (path !== '/api/session' || !payload || typeof payload !== 'object') return null;
  if (options.signal || options.headers) return null;
  const keys = Object.keys(payload);
  if (!keys.length) return 'plain';
  return keys.length === 1 && payload.includeRooms === true ? 'rooms' : null;
}

export function clearSessionCache() {
  sessionGeneration++;
  cachedSession = null;
  cachedSessionAt = 0;
  inFlightSession = null;
}

export async function request(path, payload, options = {}) {
  if (path.startsWith('/api/account/') || path === '/api/profile' || path === '/api/name') {
    clearSessionCache();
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

  const type = sessionType(path, payload, options);
  if (type) return sharedSession(type, sendRequest);
  const response = await sendRequest();
  if (['/api/account/login', '/api/account/logout', '/api/account/passkey/finish'].includes(path)) {
    clearSessionCache();
    forgetSession();
  }
  return response;
}

async function sharedSession(type, sendRequest) {
  if (inFlightSession) {
    const session = await inFlightSession;
    if (type === 'rooms' && !Array.isArray(session.rooms)) {
      return { ...session, ...await request('/api/rooms') };
    }
    return session;
  }
  if (type === 'plain' && cachedSession && Date.now() - cachedSessionAt < SESSION_CACHE_MS) {
    return cachedSession;
  }
  const generation = sessionGeneration;
  const pending = sendRequest();
  inFlightSession = pending;
  try {
    const result = await pending;
    if (generation === sessionGeneration && typeof result?.name === 'string') {
      cachedSession = { name: result.name, scope: result.scope, account: result.account };
      cachedSessionAt = Date.now();
    }
    return result;
  } finally {
    if (inFlightSession === pending) inFlightSession = null;
  }
}
