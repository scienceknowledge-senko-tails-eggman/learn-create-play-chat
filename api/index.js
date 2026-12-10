import { handleApi } from '../worker/src/index.js';
import { databaseBinding, openDatabase } from '../deploy/vercel/database.js';
import { gatewayBinding } from '../deploy/vercel/gateway.js';

let client;

function unavailable() {
  return Response.json({ error: 'The community database is temporarily unavailable.' },
    { status: 503, headers: { 'Cache-Control': 'no-store' } });
}

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const route = url.searchParams.get('__route');
    // Depending on the runtime, a rewrite can expose the destination URL to the function.
    if (url.pathname === '/api/index' && route && /^[a-z]+(?:\/[a-z]+)*$/.test(route)) {
      url.pathname = '/api/' + route;
      url.searchParams.delete('__route');
    }
    try {
      client ??= openDatabase();
      if (url.pathname === '/api/health' && request.method === 'GET') {
        const result = await client?.execute("SELECT 1 FROM rooms WHERE id = 'general'");
        if (!result?.rows.length) return unavailable();
        return Response.json({ status: 'ready' }, { headers: { 'Cache-Control': 'no-store' } });
      }
    } catch {
      return unavailable();
    }
    return handleApi(request, {
      DB: client && databaseBinding(client),
      AI: gatewayBinding(process.env.AI_GATEWAY_API_KEY),
      AI_MODEL: process.env.AI_GATEWAY_MODEL || 'meta/llama-3.1-8b',
      SESSION_COOKIE: 'one_step_vercel',
    }, url);
  },
};
