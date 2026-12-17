/*
 * Shared Core — API Response Parser
 * What it does: Safely parses JSON responses from /api/* endpoints and
 * turns server errors into plain-English Error messages.
 * Branch: main (Shared core used by all 5 pillars)
 * Connects to: ./api.js, ./offline-sync.js
 */

export async function readApiResponse(response) {
  const result = await response.json().catch(() => null);
  if (response.ok && result && typeof result === 'object') return result;
  const message = !response.ok && typeof result?.error === 'string' && result.error
    ? result.error : 'Learn Create Play Chat is temporarily unavailable.';
  const error = new Error(message);
  error.status = response.ok ? 502 : response.status;
  throw error;
}

// Both direct requests and replayed offline edits must stay on local API routes.
const DEFAULT_TIMEOUT_MS = 20000;

export function fetchApi(path, config = {}) {
  if (typeof path !== 'string' || !/^\/api\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*(?:\?[^#\r\n]*)?$/.test(path)) {
    throw new TypeError('Invalid API path');
  }
  const headers = config.method === 'POST'
    ? { 'X-LCPC-Request': '1', ...config.headers }
    : config.headers;
  const signal = config.signal ?? (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
    : undefined);
  return fetch(new URL(path, location.origin), {
    ...config,
    headers,
    signal,
    mode: 'same-origin',
    redirect: 'error',
  }).catch((error) => {
    if (error?.name === 'TimeoutError') {
      const timeoutError = new Error('The site took too long to answer. Try again in a moment.');
      timeoutError.status = 408;
      throw timeoutError;
    }
    throw error;
  });
}
