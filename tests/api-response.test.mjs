/*
 * Shared Core — API Response & Timeout Tests
 * What it does: Verifies safe API path validation and plain-English timeout handling.
 * Branch: main (Shared core)
 * Connects to: pillars/shared/api-response.js
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchApi, readApiResponse } from '../pillars/shared/api-response.js';

test('fetchApi blocks non-local API paths and turns TimeoutError into a friendly 408', async () => {
  assert.throws(() => fetchApi('https://evil.example/api/session'), TypeError);
  assert.throws(() => fetchApi('/other/path'), TypeError);

  const originalFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  globalThis.location = { origin: 'https://learn-create-play-chat.vercel.app' };
  globalThis.fetch = async () => {
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  };
  try {
    await assert.rejects(
      () => fetchApi('/api/session', { method: 'POST' }),
      (error) => error.status === 408 && error.message.includes('Check your connection'),
    );
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.location = originalLocation;
  }
});

test('readApiResponse preserves server error messages and falls back safely', async () => {
  await assert.rejects(
    () => readApiResponse({ ok: false, status: 429, json: async () => ({ error: 'Too many tries.' }) }),
    (error) => error.status === 429 && error.message === 'Too many tries.',
  );
  await assert.rejects(
    () => readApiResponse({ ok: false, status: 503, json: async () => { throw new Error('bad json'); } }),
    (error) => error.status === 503 && error.message.includes('temporarily unavailable'),
  );
});
