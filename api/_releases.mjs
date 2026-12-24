/*
 * Home Pillar — Native app download list
 * What it does: Sorts the files of a GitHub release by device, and checks that download links are safe.
 * Branch: main
 * Connects to: ./releases.mjs, pillars/home/downloads.js
 */
export const GITHUB_OWNER = process.env.RELEASES_GITHUB_OWNER || 'scienceknowledge-senko-tails-eggman';
export const GITHUB_REPO = process.env.RELEASES_GITHUB_REPO || 'learn-create-play-chat';
export const SITE_URL = 'https://learn-create-play-chat.vercel.app';
const SAFE_ASSET_RE = /^[A-Za-z0-9._-]{1,140}$/;

const PLATFORM_META = {
  tvos: { id: 'tvos', name: 'Apple TV', summary: 'tvOS 17+' },
  watchos: { id: 'watchos', name: 'Apple Watch', summary: 'watchOS 10+' },
  wearos: { id: 'wearos', name: 'Wear OS', summary: 'Offline quizzes with Pip' },
  windows: {
    id: 'windows',
    name: 'Windows',
    summary: 'Silent auto-updating installer',
    autoUpdate: 'Auto-install & relaunch (NSIS)',
  },
  macos: {
    id: 'macos',
    name: 'macOS',
    summary: 'Apple Silicon (ARM64) & Intel (x64)',
    autoUpdate: 'In-place .app auto-updater & relaunch',
  },
  linux: {
    id: 'linux',
    name: 'Linux',
    summary: 'AppImage, Flatpak, Snap, .deb, .rpm, Arch',
    autoUpdate: 'Native package auto-install & relaunch',
  },
  android: {
    id: 'android',
    name: 'Android',
    summary: 'Signed APK with in-app updater',
    autoUpdate: 'SHA-256 verified PackageInstaller auto-updater',
  },
  ios: {
    id: 'ios',
    name: 'iOS',
    summary: 'iPhone & iPad (.ipa) + Mac Simulator',
    autoUpdate: '1-tap SideStore / AltStore / TrollStore / OTA + live site sync',
  },
};

// The names our release files use, before and after they were shortened. Group 1 is the chip type.
const APP = '^(?:LCPC|LearnCreatePlayChat)';
const LINUX = APP + '-linux-(x64|x86_64|amd64|arm64|aarch64)';
const MAC = '^(?:LCPC-mac|LearnCreatePlayChat-macos)-(x64|arm64)';
const rule = (pattern, platform, kind, label, primary, shortLabel = label) =>
  ({ match: new RegExp(pattern + '$', 'i'), platform, kind, label, shortLabel, primary });
const ASSET_RULES = [
  // Companion packages have separate device and simulator names without a chip suffix.
  ...['tvos', 'watchos'].flatMap((platform) => [
    rule('^LCPC-' + platform + String.raw`-unsigned\.ipa`, platform, 'ipa', 'Unsigned (.ipa)', true),
    rule('^LCPC-' + platform + String.raw`-simulator\.zip`, platform, 'simulator', 'Simulator (.zip)', false),
  ]),
  rule(String.raw`^LCPC-wearos\.apk`, 'wearos', 'apk', 'Wear OS (.apk)', true),
  rule(String.raw`^(?:LCPC-win|LearnCreatePlayChat-windows)-(x64|arm64)(?:-setup)?\.exe`, 'windows', 'installer', 'Installer (.exe)', true),
  rule(MAC + String.raw`\.dmg`, 'macos', 'dmg', 'Disk Image (.dmg)', true),
  rule(MAC + String.raw`\.zip`, 'macos', 'zip', 'Archive (.zip)', false),
  rule(LINUX + String.raw`\.AppImage`, 'linux', 'appimage', 'AppImage', true),
  rule(LINUX + String.raw`\.flatpak`, 'linux', 'flatpak', 'Flatpak', true),
  rule(LINUX + String.raw`\.snap`, 'linux', 'snap', 'Snap', false),
  rule(LINUX + String.raw`\.deb`, 'linux', 'deb', 'Debian / Ubuntu (.deb)', false, 'Debian (.deb)'),
  rule(LINUX + String.raw`\.rpm`, 'linux', 'rpm', 'Fedora / RPM (.rpm)', false, 'Fedora (.rpm)'),
  rule(LINUX + String.raw`\.pkg\.tar\.zst`, 'linux', 'arch', 'Arch (.pkg.tar.zst)', false),
  rule(APP + String.raw`-android-(arm64|x64)\.apk`, 'android', 'apk', 'Android (.apk)', true),
  rule(APP + String.raw`-ios-(arm64)\.ipa`, 'ios', 'ipa', 'iPhone / iPad (.ipa)', true),
  rule(String.raw`^(?:LCPC-ios-sim|LearnCreatePlayChat-ios-simulator)-(x64)\.zip`, 'ios', 'simulator', 'Simulator (.zip)', true),
  rule(String.raw`^(?:LCPC-ios-sim|LearnCreatePlayChat-ios-simulator)-(arm64)\.zip`, 'ios', 'simulator', 'Simulator (.zip)', false),
];
// Linux builds use several names for the same two chips.
const CHIP_NAMES = { x86_64: 'x64', amd64: 'x64', aarch64: 'arm64' };

export function isSafeAssetName(name) {
  return typeof name === 'string' && SAFE_ASSET_RE.test(name) && !name.includes('..');
}

export function isAllowedGitHubDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname === 'github.com'
      || parsed.hostname === 'objects.githubusercontent.com'
      || parsed.hostname === 'release-assets.githubusercontent.com'
      || parsed.hostname.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

function stripTrailingSlashes(value) {
  let result = String(value || '');
  while (result.endsWith('/')) result = result.slice(0, -1);
  return result;
}

export function parseChecksums(text) {
  const map = new Map();
  if (typeof text !== 'string') return map;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length < 66) continue;
    const digest = line.slice(0, 64);
    if (!/^[a-f0-9]{64}$/i.test(digest)) continue;
    const separator = line[64];
    if (separator !== ' ' && separator !== '\t') continue;
    let fileName = line.slice(65).trimStart();
    if (fileName.startsWith('*')) fileName = fileName.slice(1);
    if (fileName) {
      map.set(fileName, digest.toLowerCase());
    }
  }
  return map;
}

export function classifyAsset(asset, checksumMap = new Map()) {
  const name = String(asset?.name || '');
  if (!isSafeAssetName(name)) return null;
  for (const { match, ...details } of ASSET_RULES) {
    const matched = match.exec(name);
    if (!matched) continue;
    const chip = matched[1]?.toLowerCase() || 'universal';
    // GitHub provides a SHA-256 digest even for files added after the checksum list.
    const digest = /^sha256:([a-f0-9]{64})$/i.exec(asset.digest)?.[1];
    return {
      name,
      arch: CHIP_NAMES[chip] || chip,
      ...details,
      size: Number(asset.size) || 0,
      contentType: asset.content_type || 'application/octet-stream',
      sha256: checksumMap.get(name) || digest || null,
      downloadUrl: `/downloads/file/${encodeURIComponent(name)}`,
    };
  }
  return null;
}

export function buildReleaseManifest(ghRelease, checksumMap = new Map()) {
  const tag = String(ghRelease?.tag_name || '').trim();
  const version = tag.replace(/^v/i, '') || '0.0.0';
  const platforms = {};
  for (const [key, meta] of Object.entries(PLATFORM_META)) {
    platforms[key] = { ...meta, assets: [] };
  }

  const rawAssets = Array.isArray(ghRelease?.assets) ? ghRelease.assets : [];
  const signedIpa = rawAssets.some((item) => item?.name === 'ios-signed.txt');
  for (const rawAsset of rawAssets) {
    const classified = classifyAsset(rawAsset, checksumMap);
    if (!classified) continue;
    platforms[classified.platform].assets.push(classified);
  }

  for (const entry of Object.values(platforms)) {
    entry.assets.sort((left, right) => {
      if (left.primary !== right.primary) return left.primary ? -1 : 1;
      if (left.arch !== right.arch) return left.arch === 'arm64' ? -1 : 1;
      return left.name.localeCompare(right.name, 'en');
    });
  }

  return {
    version,
    tag,
    name: ghRelease?.name || `Learn Create Play Chat ${tag}`,
    publishedAt: ghRelease?.published_at || null,
    notes: typeof ghRelease?.body === 'string' ? ghRelease.body : '',
    syncedSiteUrl: SITE_URL,
    altStoreSourceUrl: '/downloads/altstore.json',
    otaManifestUrl: '/downloads/ios-manifest.plist',
    signedIpa,
    platforms,
  };
}

function escapeXml(value) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll('\'', '&apos;');
}

export function buildIosOtaManifest(manifest, origin = SITE_URL) {
  const base = stripTrailingSlashes(origin);
  const iosAssets = manifest?.platforms?.ios?.assets || [];
  const ipa = iosAssets.find((asset) => asset.kind === 'ipa');
  const ipaUrl = ipa ? `${base}${ipa.downloadUrl}` : `${base}/downloads/file/LearnCreatePlayChat-ios-arm64.ipa`;
  const iconUrl = `${base}/app-icon-512.png`;
  const version = manifest?.version || '1.0.0';

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>items</key>
  <array>
    <dict>
      <key>assets</key>
      <array>
        <dict>
          <key>kind</key>
          <string>software-package</string>
          <key>url</key>
          <string>${escapeXml(ipaUrl)}</string>
        </dict>
        <dict>
          <key>kind</key>
          <string>display-image</string>
          <key>url</key>
          <string>${escapeXml(iconUrl)}</string>
        </dict>
        <dict>
          <key>kind</key>
          <string>full-size-image</string>
          <key>url</key>
          <string>${escapeXml(iconUrl)}</string>
        </dict>
      </array>
      <key>metadata</key>
      <dict>
        <key>bundle-identifier</key>
        <string>app.learncreateplaychat.app</string>
        <key>bundle-version</key>
        <string>${escapeXml(version)}</string>
        <key>kind</key>
        <string>software</string>
        <key>title</key>
        <string>Learn Create Play Chat</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>
`;
}

export function buildAltStoreSource(manifest, origin = SITE_URL) {
  const base = stripTrailingSlashes(origin);
  const iosAssets = manifest?.platforms?.ios?.assets || [];
  const ipa = iosAssets.find((asset) => asset.kind === 'ipa');
  const versions = ipa ? [{
    version: manifest.version,
    date: (manifest.publishedAt || new Date().toISOString()).slice(0, 10),
    localizedDescription: manifest.notes || 'Synced live with Learn Create Play Chat.',
    downloadURL: `${base}${ipa.downloadUrl}`,
    size: ipa.size,
    minOSVersion: '16.0',
  }] : [];

  return {
    name: 'Learn Create Play Chat',
    identifier: 'app.learncreateplaychat.source',
    subtitle: 'Official native iOS releases synced directly from Learn Create Play Chat.',
    website: base,
    iconURL: `${base}/app-icon-512.png`,
    tintColor: '#6040AE',
    apps: [{
      name: 'Learn Create Play Chat',
      bundleIdentifier: 'app.learncreateplaychat.app',
      developerName: 'Learn Create Play Chat',
      subtitle: 'Free community playground synced live with the main site.',
      localizedDescription: 'Learn, create, play, and chat together. The native iOS app stays synced with the main site and supports automatic updates via this feed.',
      iconURL: `${base}/app-icon-512.png`,
      tintColor: '#6040AE',
      category: 'education',
      versions,
      appPermissions: {
        entitlements: [],
        privacy: {
          NSCameraUsageDescription: 'Used for camera and video rooms on Learn Create Play Chat.',
          NSMicrophoneUsageDescription: 'Used for voice chat, language practice, and audio recording on Learn Create Play Chat.',
        },
      },
    }],
    news: [],
  };
}
