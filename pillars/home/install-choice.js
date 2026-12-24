/*
 * What it does: Matches a device to a usable native download or the browser version.
 * Branch: main
 * Connects to: ./downloads.js, api/_releases.mjs
 */
export function devicePlatform(device) {
  const agent = device.userAgent || '';
  const platform = device.userAgentData?.platform || device.platform || '';
  // Match watch and TV identifiers before phone and desktop names shared by their browsers.
  if (/wear os|android wear|android.*watch/i.test(agent)) return 'wearos';
  if (/watchos|apple watch/i.test(agent)) return 'watchos';
  if (/tvos|apple ?tv/i.test(agent)) return 'tvos';
  if (/smartwatch|tizen.*watch|wearable/i.test(agent)) return 'watches';
  if (/android/i.test(agent)) return 'android';
  // Smart TVs and ChromeOS often advertise Linux but cannot run desktop Linux installers.
  if (/smart[- ]?tv|tizen|webos|\bcros\b|chrome os|playstation|xbox/i.test(agent + ' ' + platform)) return 'web';
  if (/iphone|ipad|ipod/i.test(agent) || (/mac/i.test(platform) && device.maxTouchPoints > 1)) return 'ios';
  if (/mac/i.test(platform) || /mac os x/i.test(agent)) return 'macos';
  if (/windows/i.test(agent) || /win/i.test(platform)) return 'windows';
  if (/linux/i.test(agent + ' ' + platform)) return 'linux';
  return 'web';
}

export function installChoice(manifest, device) {
  const { os, arch } = device;
  if (os === 'watches' || os === 'watchos') return 'reader';
  if (os === 'tvos') return 'signing';
  if (os === 'ios' && !manifest.signedIpa) return 'web';
  const assets = manifest.platforms?.[os]?.assets || [];
  // Never recommend a simulator or a different processor when a release is incomplete.
  const primary = assets.filter(asset => asset.primary && asset.kind !== 'simulator');
  if (os === 'macos' && arch === 'unknown' && primary.length) return 'chips';
  const matching = primary.filter(asset => asset.arch === arch || asset.arch === 'universal');
  // Linux also marks Flatpak as primary. Prefer the portable app on both chips.
  const download = matching.find(asset => asset.kind === 'appimage') || matching[0];
  if (download) return download;
  return os === 'wearos' ? 'reader' : 'web';
}
