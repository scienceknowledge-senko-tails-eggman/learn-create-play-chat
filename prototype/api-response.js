export async function readApiResponse(response) {
  const result = await response.json().catch(() => null);
  if (response.ok && result && typeof result === 'object') return result;
  const message = !response.ok && typeof result?.error === 'string' && result.error
    ? result.error : 'Learn Create Play Chat is temporarily unavailable.';
  const error = new Error(message);
  error.status = response.ok ? 502 : response.status;
  throw error;
}
