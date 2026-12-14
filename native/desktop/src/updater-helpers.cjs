'use strict';

function compareSemver(left, right) {
  const parse = (value) => String(value || '0.0.0')
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0);
  const a = parse(left);
  const b = parse(right);
  for (let i = 0; i < 3; i += 1) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0) ? 1 : -1;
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

module.exports = {
  archKey,
  compareSemver,
  pickSiteDownloadAsset,
  platformKey,
};
