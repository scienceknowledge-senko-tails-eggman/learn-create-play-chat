import {
  GITHUB_OWNER,
  GITHUB_REPO,
  SITE_URL,
  buildAltStoreSource,
  buildIosOtaManifest,
  buildReleaseManifest,
  isAllowedGitHubDownloadUrl,
  isSafeAssetName,
  parseChecksums,
} from './_releases.mjs';

const CACHE_TTL_MS = 5 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 10000;
const WASM_START_TIMEOUT_MS = 15000;
let cachedState = null;

function timeoutSignal(milliseconds) {
  return typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(milliseconds) : undefined;
}

// Give up if GitHub does not start answering in time, but never cut off a big file
// while it is still streaming to someone on a slow connection.
async function fetchWithStartTimeout(url, options, milliseconds) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), milliseconds);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function githubHeaders(accept = 'application/vnd.github+json') {
  const headers = {
    Accept: accept,
    'User-Agent': 'learn-create-play-chat-releases-proxy',
  };
  const token = process.env.GITHUB_TOKEN || process.env.RELEASES_GITHUB_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

async function fetchLatestReleaseState() {
  if (cachedState && Date.now() < cachedState.expiresAt) {
    return cachedState;
  }

  const releaseUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;
  const releaseSignal = timeoutSignal(UPSTREAM_TIMEOUT_MS);
  const response = await fetch(releaseUrl, {
    headers: githubHeaders(),
    ...(releaseSignal ? { signal: releaseSignal } : {}),
  });
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`GitHub release lookup failed (${response.status})`);
  }

  const ghRelease = await response.json();
  const assetByName = new Map();
  let checksumAsset = null;
  for (const asset of Array.isArray(ghRelease?.assets) ? ghRelease.assets : []) {
    if (!isSafeAssetName(asset?.name)) continue;
    assetByName.set(asset.name, asset);
    if (asset.name === 'SHA256SUMS.txt') checksumAsset = asset;
  }

  let checksumMap = new Map();
  if (checksumAsset && isAllowedGitHubDownloadUrl(checksumAsset.browser_download_url)) {
    try {
      const checksumSignal = timeoutSignal(UPSTREAM_TIMEOUT_MS);
      const checksumResponse = await fetch(checksumAsset.browser_download_url, {
        headers: githubHeaders('application/octet-stream'),
        ...(checksumSignal ? { signal: checksumSignal } : {}),
      });
      if (checksumResponse.ok) {
        checksumMap = parseChecksums(await checksumResponse.text());
      }
    } catch {
      // Checksums are optional metadata; continue without blocking downloads.
    }
  }

  const manifest = buildReleaseManifest(ghRelease, checksumMap);
  cachedState = {
    expiresAt: Date.now() + CACHE_TTL_MS,
    manifest,
    assetByName,
  };
  return cachedState;
}

function jsonResponse(payload, status = 200, cacheControl = 'public, s-maxage=600, stale-while-revalidate=1800') {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

const GITHUB_OWNER_WASM = process.env.RELEASES_GITHUB_OWNER || 'scienceknowledge-senko-tails-eggman';
const GITHUB_REPO_WASM = process.env.RELEASES_GITHUB_REPO || 'learn-create-play-chat';
const WASM_RELEASE_TAG = process.env.WASM_ASSETS_TAG || 'web-wasm-assets';
const ALLOWED_WASM_ASSETS = new Map([
  ['ffmpeg-core.wasm', 'application/wasm'],
  ['godot.editor.wasm.gz', 'application/gzip'],
]);

async function handleWasmAsset(request, wasmName, isHead) {
  const contentType = ALLOWED_WASM_ASSETS.get(wasmName);
  if (!contentType) {
    return jsonResponse({ error: 'Asset not found.' }, 404, 'no-store');
  }
  const upstreamUrl = `https://github.com/${GITHUB_OWNER_WASM}/${GITHUB_REPO_WASM}/releases/download/${WASM_RELEASE_TAG}/${encodeURIComponent(wasmName)}`;
  const headers = {
    Accept: 'application/octet-stream',
    'User-Agent': 'learn-create-play-chat-wasm-proxy',
  };
  const range = request.headers.get('range');
  if (range) headers.Range = range;

  let upstream;
  try {
    upstream = await fetchWithStartTimeout(upstreamUrl, {
      method: isHead ? 'HEAD' : 'GET',
      headers,
      redirect: 'follow',
    }, WASM_START_TIMEOUT_MS);
  } catch {
    upstream = null;  // GitHub was too slow to answer, or the network failed.
  }
  if (!upstream || (!upstream.ok && upstream.status !== 206)) {
    return jsonResponse({ error: 'Static asset temporarily unavailable.' }, 502, 'no-store');
  }
  const responseHeaders = new Headers({
    'Content-Type': contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, s-maxage=86400, max-age=3600, stale-while-revalidate=604800',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const key of ['content-length', 'content-range', 'etag']) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }
  return new Response(isHead ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

async function handleRequest(request, isHead = false) {
  const url = new URL(request.url);
  const wasmParam = url.searchParams.get('wasm');
  if (wasmParam) {
    return handleWasmAsset(request, wasmParam, isHead);
  }
  const assetParam = url.searchParams.get('asset');
  const format = url.searchParams.get('format');

  let state;
  try {
    state = await fetchLatestReleaseState();
  } catch (error) {
    console.error('Release proxy error:', error?.message || error);
    return jsonResponse(
      { error: 'Unable to load the latest native app releases right now. Please try again shortly.' },
      503,
      'no-store',
    );
  }

  if (!state) {
    return jsonResponse(
      { error: 'No published native app release is available yet.', available: false, platforms: {} },
      404,
      'public, s-maxage=60',
    );
  }

  if (format === 'altstore') {
    const origin = url.origin && url.origin.startsWith('http') ? url.origin : SITE_URL;
    return jsonResponse(buildAltStoreSource(state.manifest, origin));
  }

  if (format === 'ios-manifest') {
    const origin = url.origin && url.origin.startsWith('http') ? url.origin : SITE_URL;
    return new Response(buildIosOtaManifest(state.manifest, origin), {
      status: 200,
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  }

  if (!assetParam) {
    return jsonResponse({ available: true, ...state.manifest });
  }

  if (!isSafeAssetName(assetParam)) {
    return jsonResponse({ error: 'Invalid download filename.' }, 400, 'no-store');
  }

  const asset = state.assetByName.get(assetParam);
  if (!asset || !isAllowedGitHubDownloadUrl(asset.browser_download_url)) {
    return jsonResponse({ error: 'Requested release file was not found.' }, 404, 'no-store');
  }

  // Resolve GitHub's direct CDN asset URL so the browser downloads the binary straight from
  // GitHub's file CDN without opening any GitHub page and without consuming Vercel bandwidth.
  let directUrl = asset.browser_download_url;
  try {
    const probeSignal = timeoutSignal(UPSTREAM_TIMEOUT_MS);
    const probe = await fetch(asset.browser_download_url, {
      method: 'HEAD',
      headers: githubHeaders('application/octet-stream'),
      redirect: 'manual',
      ...(probeSignal ? { signal: probeSignal } : {}),
    });
    const location = probe.headers.get('location');
    if (location && isAllowedGitHubDownloadUrl(location)) {
      directUrl = location;
    }
  } catch {
    // Fall back to GitHub's direct asset download endpoint.
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: directUrl,
      'Cache-Control': 'public, s-maxage=300, max-age=60',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function GET(request) {
  return handleRequest(request, false);
}

export async function HEAD(request) {
  return handleRequest(request, true);
}
