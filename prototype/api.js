import { offlineRequest, supportsSync } from './offline-sync.js';

export async function request(path, data, options = {}) {
  if (supportsSync) return offlineRequest(path, data, options);
  const config = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    ...options,
  };
  const response = await fetch(path, config);
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Learn Create Play Chat is temporarily unavailable.');
    error.status = response.status;
    throw error;
  }
  return result;
}
