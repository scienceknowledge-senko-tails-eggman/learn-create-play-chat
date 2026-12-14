export const GITHUB_OWNER = process.env.RELEASES_GITHUB_OWNER || 'scienceknowledge-senko-tails-eggman';
export const GITHUB_REPO = process.env.RELEASES_GITHUB_REPO || 'learn-create-play-chat';
export const SITE_URL = 'https://learn-create-play-chat.vercel.app';
export const SAFE_ASSET_RE = /^[A-Za-z0-9._-]{1,140}$/;

const PLATFORM_META = {
  windows: {
    id: 'windows',
    name: 'Windows',
    summary: 'Native desktop installer with silent background auto-install & relaunch.',
    autoUpdate: 'Silent auto-install & relaunch (NSIS)',
  },
  macos: {
    id: 'macos',
    name: 'macOS',
    summary: 'Native Apple Silicon (ARM64) and Intel (x64) desktop apps.',
    autoUpdate: 'In-place auto-install & relaunch (.app replacement)',
  },
  linux: {
    id: 'linux',
    name: 'Linux',
    summary: 'AppImage, Flatpak, Snap, Debian (.deb), Fedora/RPM (.rpm), and Arch (.pkg.tar.zst).',
    autoUpdate: 'Auto-install & relaunch (AppImage, Flatpak, Snap, .deb, .rpm, Arch)',
  },
  android: {
    id: 'android',
    name: 'Android',
    summary: 'Signed native Android APKs with in-app SHA-256 verified PackageInstaller updater.',
    autoUpdate: 'In-app PackageInstaller auto-updater & relaunch',
  },
  ios: {
    id: 'ios',
    name: 'iOS',
    summary: 'Native iPhone & iPad app (.ipa) plus ARM64 & x64 Simulator builds.',
    autoUpdate: 'Direct TrollStore / SideStore / AltStore / OTA 1-tap install + instant site sync',
  },
};

const ASSET_RULES = [
  {
    match: /^LearnCreatePlayChat-windows-(x64|arm64)-setup\.exe$/i,
    build: (arch) => ({
      platform: 'windows',
      arch,
      kind: 'installer',
      label: `Windows Installer (${arch.toUpperCase()} .exe)`,
      shortLabel: '.exe installer',
      primary: true,
    }),
  },
  {
    match: /^LearnCreatePlayChat-macos-(x64|arm64)\.dmg$/i,
    build: (arch) => ({
      platform: 'macos',
      arch,
      kind: 'dmg',
      label: `macOS Disk Image (${arch === 'arm64' ? 'Apple Silicon ARM64' : 'Intel x64'} .dmg)`,
      shortLabel: '.dmg disk image',
      primary: true,
    }),
  },
  {
    match: /^LearnCreatePlayChat-macos-(x64|arm64)\.zip$/i,
    build: (arch) => ({
      platform: 'macos',
      arch,
      kind: 'zip',
      label: `macOS Archive (${arch === 'arm64' ? 'Apple Silicon ARM64' : 'Intel x64'} .zip)`,
      shortLabel: '.zip archive',
      primary: false,
    }),
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.AppImage$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'appimage',
        label: `Linux AppImage (${arch.toUpperCase()} · auto-updating)`,
        shortLabel: '.AppImage',
        primary: true,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.flatpak$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'flatpak',
        label: `Linux Flatpak (${arch.toUpperCase()})`,
        shortLabel: '.flatpak',
        primary: true,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.snap$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'snap',
        label: `Linux Snap (${arch.toUpperCase()})`,
        shortLabel: '.snap',
        primary: false,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.deb$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'deb',
        label: `Debian / Ubuntu (${arch.toUpperCase()} .deb)`,
        shortLabel: '.deb package',
        primary: false,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.rpm$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'rpm',
        label: `Fedora / RHEL / openSUSE (${arch.toUpperCase()} .rpm)`,
        shortLabel: '.rpm package',
        primary: false,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-linux-(x64|x86_64|amd64|arm64|aarch64)\.pkg\.tar\.zst$/i,
    build: (rawArch) => {
      const arch = /arm64|aarch64/i.test(rawArch) ? 'arm64' : 'x64';
      return {
        platform: 'linux',
        arch,
        kind: 'arch',
        label: `Arch / Manjaro / EndeavourOS (${arch.toUpperCase()} .pkg.tar.zst)`,
        shortLabel: 'Arch .pkg.tar.zst',
        primary: false,
      };
    },
  },
  {
    match: /^LearnCreatePlayChat-android-(arm64|x64)\.apk$/i,
    build: (arch) => ({
      platform: 'android',
      arch,
      kind: 'apk',
      label: `Android APK (${arch === 'arm64' ? 'ARM64 devices' : 'x64 devices & emulators'})`,
      shortLabel: '.apk',
      primary: true,
    }),
  },
  {
    match: /^LearnCreatePlayChat-ios-(arm64)\.ipa$/i,
    build: (arch) => ({
      platform: 'ios',
      arch,
      kind: 'ipa',
      label: 'iOS App (ARM64 .ipa · iPhone & iPad)',
      shortLabel: '.ipa (iPhone/iPad)',
      primary: true,
    }),
  },
  {
    match: /^LearnCreatePlayChat-ios-simulator-(arm64|x64)\.zip$/i,
    build: (arch) => ({
      platform: 'ios',
      arch,
      kind: 'simulator',
      label: `iOS Simulator (${arch === 'arm64' ? 'Apple Silicon ARM64' : 'Intel x64'} .zip)`,
      shortLabel: 'Simulator .zip',
      primary: arch === 'x64',
    }),
  },
];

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
  for (const rule of ASSET_RULES) {
    const match = name.match(rule.match);
    if (!match) continue;
    const arch = match[1].toLowerCase();
    const meta = rule.build(arch);
    return {
      name,
      platform: meta.platform,
      arch: meta.arch,
      kind: meta.kind,
      label: meta.label,
      shortLabel: meta.shortLabel,
      primary: meta.primary,
      size: Number(asset.size) || 0,
      contentType: asset.content_type || 'application/octet-stream',
      sha256: checksumMap.get(name) || null,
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
    entry.assets.sort((a, b) => {
      if (a.primary !== b.primary) return a.primary ? -1 : 1;
      if (a.arch !== b.arch) return a.arch === 'arm64' ? -1 : 1;
      return a.name.localeCompare(b.name, 'en');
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

export function guessMimeType(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.exe')) return 'application/vnd.microsoft.portable-executable';
  if (lower.endsWith('.dmg')) return 'application/x-apple-diskimage';
  if (lower.endsWith('.deb')) return 'application/vnd.debian.binary-package';
  if (lower.endsWith('.rpm')) return 'application/x-rpm';
  if (lower.endsWith('.flatpak')) return 'application/vnd.flatpak';
  if (lower.endsWith('.snap')) return 'application/vnd.snap';
  if (lower.endsWith('.pkg.tar.zst') || lower.endsWith('.zst')) return 'application/zstd';
  if (lower.endsWith('.apk')) return 'application/vnd.android.package-archive';
  if (lower.endsWith('.ipa')) return 'application/octet-stream';
  if (lower.endsWith('.zip')) return 'application/zip';
  if (lower.endsWith('.yml') || lower.endsWith('.yaml')) return 'text/yaml; charset=utf-8';
  if (lower.endsWith('.txt')) return 'text/plain; charset=utf-8';
  if (lower.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}
