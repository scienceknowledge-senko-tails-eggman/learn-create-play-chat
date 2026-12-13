import { fetchApi, readApiResponse } from './api-response.js';
import { offlineRequest, supportsSync } from './offline-sync.js';

export async function request(path, data, options = {}) {
  if (supportsSync) return offlineRequest(path, data, options);
  const config = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    ...options,
  };
  const response = await fetchApi(path, config);
  return readApiResponse(response);
}
