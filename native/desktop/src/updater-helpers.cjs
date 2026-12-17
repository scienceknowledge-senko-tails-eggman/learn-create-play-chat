'use strict';

const fs = require('node:fs');
const path = require('node:path');

function compareSemver(left, right) {
  const parse = (value) => String(value || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  const leftParts = parse(left);
  const rightParts = parse(right);
  for (let i = 0; i < 3; i += 1) {
    if ((leftParts[i] || 0) !== (rightParts[i] || 0)) return (leftParts[i] || 0) > (rightParts[i] || 0) ? 1 : -1;
  }
  return 0;
}

function platformKey(platform = process.platform) {
  if (platform === 'win32') return 'windows';
  if (platform === 'darwin') return 'macos';
  return 'linux';
}

function archKey(arch = process.arch) {
  return arch === 'arm64' ? 'arm64' : 'x64';
}

function detectLinuxPackageKind(env = process.env, existsSync = fs.existsSync) {
  if (env?.APPIMAGE) return 'appimage';
  if (env?.FLATPAK_ID) return 'flatpak';
  if (env?.SNAP) return 'snap';
  if (existsSync('/usr/bin/pacman')) return 'arch';
  if (existsSync('/usr/bin/dpkg')) return 'deb';
  if (existsSync('/usr/bin/rpm')) return 'rpm';
  return 'appimage';
}

function pickSiteDownloadAsset(
  releaseData,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
) {
  const entry = releaseData?.platforms?.[platformKey(platform)];
  if (!entry) return null;
  const targetArch = archKey(arch);
  const candidates = Array.isArray(entry.assets) ? entry.assets : [];
  if (platform === 'linux') {
    if (env?.FLATPAK_ID) {
      const flatpak = candidates.find((item) => item.arch === targetArch && item.kind === 'flatpak');
      if (flatpak) return flatpak;
    }
    if (env?.SNAP) {
      const snap = candidates.find((item) => item.arch === targetArch && item.kind === 'snap');
      if (snap) return snap;
    }
  }
  return candidates.find((item) => item.arch === targetArch && item.primary)
    || candidates.find((item) => item.arch === targetArch)
    || candidates[0]
    || null;
}

function pickAutoInstallAsset(
  releaseData,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  linuxKind = null,
) {
  const entry = releaseData?.platforms?.[platformKey(platform)];
  if (!entry) return null;
  const targetArch = archKey(arch);
  const candidates = Array.isArray(entry.assets) ? entry.assets : [];

  if (platform === 'darwin') {
    return candidates.find((item) => item.arch === targetArch && item.kind === 'zip')
      || candidates.find((item) => item.arch === targetArch && item.kind === 'dmg')
      || candidates.find((item) => item.arch === targetArch)
      || null;
  }

  if (platform === 'linux') {
    const preferred = linuxKind || detectLinuxPackageKind(env);
    return candidates.find((item) => item.arch === targetArch && item.kind === preferred)
      || pickSiteDownloadAsset(releaseData, platform, arch, env);
  }

  return pickSiteDownloadAsset(releaseData, platform, arch, env);
}

function resolveMacAppBundlePath(execPath = process.execPath) {
  let current = path.resolve(String(execPath || ''));
  while (current && current !== path.dirname(current)) {
    if (current.endsWith('.app')) return current;
    current = path.dirname(current);
  }
  return null;
}

function isSafeUpdateFilename(name) {
  return typeof name === 'string' && /^[A-Za-z0-9._-]{1,140}$/.test(name) && !name.includes('..');
}

function isTrustedDownloadUrl(rawUrl, siteOrigin) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (siteOrigin && parsed.origin === siteOrigin) return true;
    return parsed.hostname === 'github.com'
      || parsed.hostname === 'objects.githubusercontent.com'
      || parsed.hostname === 'release-assets.githubusercontent.com'
      || parsed.hostname.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

module.exports = {
  archKey,
  compareSemver,
  detectLinuxPackageKind,
  isSafeUpdateFilename,
  isTrustedDownloadUrl,
  pickAutoInstallAsset,
  pickSiteDownloadAsset,
  platformKey,
  resolveMacAppBundlePath,
};
