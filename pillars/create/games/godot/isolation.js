/*
 * Create Pillar — Safety headers for Godot
 * What it does: Adds the safety headers the Godot editor needs when the server does not send them.
 * Branch: pillar/create (merges to main)
 * Connects to: ./index.html, ./launch.js
 */
self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const scope = self.registration.scope;
const wasm = new URL('editor/godot.editor.wasm', scope);

async function isolatedResponse(request) {
  const url = new URL(request.url);
  const compressed = url.pathname === wasm.pathname;
  const response = await fetch(compressed ? wasm.href + '.gz' : request);
  if (!response.ok) return response;

  const headers = new Headers(response.headers);
  headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  let body = response.body;
  if (compressed) {
    headers.delete('Content-Encoding');
    headers.delete('Content-Length');
    headers.set('Content-Type', 'application/wasm');
    body = body.pipeThrough(new DecompressionStream('gzip'));
  }
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method === 'GET' && event.request.url.startsWith(scope)) {
    event.respondWith(isolatedResponse(event.request));
  }
});
