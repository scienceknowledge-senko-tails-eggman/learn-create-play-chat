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

async function handleRequest(request) {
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
    const probe = await fetch(asset.browser_download_url, {
      method: 'HEAD',
      headers: githubHeaders('application/octet-stream'),
      redirect: 'manual',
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
  return handleRequest(request);
}

export async function HEAD(request) {
  return handleRequest(request);
}
