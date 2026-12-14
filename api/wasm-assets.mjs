const GITHUB_OWNER = process.env.RELEASES_GITHUB_OWNER || 'scienceknowledge-senko-tails-eggman';
const GITHUB_REPO = process.env.RELEASES_GITHUB_REPO || 'learn-create-play-chat';
const WASM_RELEASE_TAG = process.env.WASM_ASSETS_TAG || 'web-wasm-assets';

const ALLOWED_ASSETS = new Map([
  ['ffmpeg-core.wasm', {
    contentType: 'application/wasm',
  }],
  ['godot.editor.wasm.gz', {
    contentType: 'application/gzip',
  }],
]);

async function handleRequest(request, isHead) {
  const url = new URL(request.url);
  const asset = url.searchParams.get('asset') || '';
  const meta = ALLOWED_ASSETS.get(asset);
  if (!meta) {
    return new Response(JSON.stringify({ error: 'Asset not found.' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const upstreamUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/download/${WASM_RELEASE_TAG}/${encodeURIComponent(asset)}`;
  const headers = {
    Accept: 'application/octet-stream',
    'User-Agent': 'learn-create-play-chat-wasm-proxy',
  };
  const range = request.headers.get('range');
  if (range) headers.Range = range;

  const upstream = await fetch(upstreamUrl, {
    method: isHead ? 'HEAD' : 'GET',
    headers,
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    return new Response(JSON.stringify({ error: 'Static asset temporarily unavailable.' }), {
      status: 502,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  const responseHeaders = new Headers({
    'Content-Type': meta.contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, s-maxage=31536000, max-age=31536000, immutable',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) responseHeaders.set('Content-Length', contentLength);
  const contentRange = upstream.headers.get('content-range');
  if (contentRange) responseHeaders.set('Content-Range', contentRange);
  const etag = upstream.headers.get('etag');
  if (etag) responseHeaders.set('ETag', etag);

  return new Response(isHead ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(request) {
  return handleRequest(request, false);
}

export async function HEAD(request) {
  return handleRequest(request, true);
}
