import {
  GITHUB_OWNER,
  GITHUB_REPO,
  SITE_URL,
  buildAltStoreSource,
  buildReleaseManifest,
  guessMimeType,
  isAllowedGitHubDownloadUrl,
  isSafeAssetName,
  parseChecksums,
} from './_releases.mjs';

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedState = null;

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
  const response = await fetch(releaseUrl, { headers: githubHeaders() });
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
      const sumRes = await fetch(checksumAsset.browser_download_url, {
        headers: githubHeaders('application/octet-stream'),
      });
      if (sumRes.ok) {
        checksumMap = parseChecksums(await sumRes.text());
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

function jsonResponse(payload, status = 200, cacheControl = 'public, s-maxage=300, stale-while-revalidate=600') {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function handleRequest(request, isHead) {
  const url = new URL(request.url);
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

  const upstreamHeaders = githubHeaders('application/octet-stream');
  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    upstreamHeaders.Range = rangeHeader;
  }

  const upstream = await fetch(asset.browser_download_url, {
    method: isHead ? 'HEAD' : 'GET',
    headers: upstreamHeaders,
    redirect: 'follow',
  });

  if (!upstream.ok && upstream.status !== 206) {
    return jsonResponse(
      { error: 'Could not retrieve the requested file right now.' },
      502,
      'no-store',
    );
  }

  const responseHeaders = new Headers({
    'Content-Type': guessMimeType(asset.name),
    'Content-Disposition': `attachment; filename="${asset.name}"`,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=3600',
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
