/*
 * Home Pillar — Native App Downloads
 * What it does: Detects the visitor's OS and architecture, filters GitHub
 * release installers, and highlights the simplest download for their device.
 * Branch: main (Home pillar)
 * Connects to: ./downloads.html, GitHub Releases API, ./i18n.js
 */

import { t } from './i18n.js';

const PLATFORM_ORDER = ['windows', 'macos', 'linux', 'android', 'ios'];
const PLATFORM_LABELS = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
};
const ARCH_OPTIONS = [
  { id: 'arm64', label: 'ARM64', hint: 'Apple Silicon / Mobile' },
  { id: 'x64', label: 'x64', hint: 'Intel / AMD' },
  { id: 'all', label: 'All', hint: '' },
];

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let idx = 0;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx += 1;
  }
  return `${size >= 10 || idx === 0 ? Math.round(size) : size.toFixed(1)} ${units[idx]}`;
}

async function detectClientEnvironment() {
  const ua = navigator.userAgent || '';
  const platformStr = (navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();

  let os = 'windows';
  if (/android/i.test(ua)) os = 'android';
  else if (/iphone|ipad|ipod/i.test(ua) || (platformStr.includes('mac') && navigator.maxTouchPoints > 1)) os = 'ios';
  else if (/mac/i.test(platformStr) || /mac os x/i.test(ua)) os = 'macos';
  else if (/linux/i.test(platformStr) || /linux/i.test(ua)) os = 'linux';
  else if (/win/i.test(platformStr) || /windows/i.test(ua)) os = 'windows';

  let arch = (os === 'android' || os === 'ios') ? 'arm64' : 'x64';
  let archKnown = os === 'android' || os === 'ios';
  if (typeof navigator.userAgentData?.getHighEntropyValues === 'function') {
    try {
      const entropy = await navigator.userAgentData.getHighEntropyValues(['architecture']);
      const detected = String(entropy?.architecture || '').toLowerCase();
      if (detected.includes('arm')) { arch = 'arm64'; archKnown = true; }
      else if (detected.includes('x86') || detected.includes('x64')) { arch = 'x64'; archKnown = true; }
    } catch {
      // Fallback to UA heuristics below.
    }
  } else if (/aarch64|arm64/i.test(ua)) {
    arch = 'arm64';
    archKnown = true;
  }

  // Safari and Firefox on Apple Silicon still say "Intel Mac" in the user agent, so ask the GPU instead.
  if (os === 'macos' && !archKnown) {
    const renderer = readGpuName();
    if (/apple m\d/i.test(renderer)) arch = 'arm64';
    else if (/intel|amd|radeon|nvidia/i.test(renderer)) arch = 'x64';
    else arch = 'unknown';
  }

  return { os, arch };
}

function readGpuName() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) || '');
  } catch {
    return '';
  }
}

function createDownloadLink(asset, highlightPrimary) {
  const link = el('a', undefined, `download-link${highlightPrimary ? ' is-primary' : ''}`);
  link.href = asset.downloadUrl;
  link.setAttribute('download', asset.name);
  link.title = asset.name;

  const main = el('span', undefined, 'download-link-arch');
  main.append(
    el('span', asset.arch === 'arm64' ? 'ARM64' : 'x64', 'arch-tag'),
    el('span', asset.shortLabel || asset.label || asset.name, 'download-link-title'),
  );

  const size = el('span', formatBytes(asset.size) || t('Download'), 'download-size');
  link.append(main, size);
  return link;
}

function renderNativeRunningBanner(container) {
  const native = globalThis.lcpcNative;
  if (!native) return;
  const banner = el('div', undefined, 'downloads-native-banner');
  const copy = el('div');
  copy.append(
    el('h3', t('You are using the native app')),
    el('p', `v${native.version || '1.0.0'} · ${String(native.platform || '').toUpperCase()} (${String(native.arch || '').toUpperCase()})`),
  );
  const actions = el('div', undefined, 'tool-actions');
  const button = el('button', t('Check for updates'), 'primary');
  button.type = 'button';
  button.addEventListener('click', () => {
    button.disabled = true;
    Promise.resolve(native.checkForUpdates?.())
      .catch(() => {})
      .finally(() => {
        setTimeout(() => { button.disabled = false; }, 1200);
      });
  });
  actions.append(button);
  banner.append(copy, actions);
  container.append(banner);
}

function renderRecommendedBar(container, manifest, env) {
  const platform = manifest.platforms?.[env.os];
  const assets = platform?.assets || [];
  if (!assets.length) return;
  if (env.os === 'macos' && env.arch === 'unknown') {
    renderMacChipChoice(container, platform, assets);
    return;
  }
  const chosen = assets.find((item) => item.arch === env.arch && item.primary)
    || assets.find((item) => item.arch === env.arch)
    || assets.find((item) => item.primary)
    || assets[0];
  if (!chosen) return;

  const box = el('div', undefined, 'downloads-recommended');
  const copy = el('div');
  const archLabel = chosen.arch === 'arm64' ? 'ARM64' : 'x64';
  copy.append(
    el('h3', `${t('Recommended for your device')}: ${platform.name} · ${archLabel}`),
    el('p', `${chosen.shortLabel || chosen.name}${chosen.size ? ` · ${formatBytes(chosen.size)}` : ''}`),
  );
  const button = el('a', `${t('Download')} ${chosen.shortLabel || platform.name}`, 'primary');
  button.href = chosen.downloadUrl;
  button.setAttribute('download', chosen.name);
  box.append(copy, button);
  container.append(box);
}

function renderMacChipChoice(container, platform, assets) {
  const box = el('div', undefined, 'downloads-recommended');
  const copy = el('div');
  copy.append(
    el('h3', `${t('Recommended for your device')}: ${platform.name}`),
    el('p', t('Not sure which Mac you have? Open the Apple menu, choose About This Mac, and check "Chip" (M1 or newer means Apple Silicon).')),
  );
  const actions = el('div', undefined, 'tool-actions');
  for (const [arch, label] of [['arm64', t('Apple Silicon (M1 or newer)')], ['x64', t('Intel Mac')]]) {
    const asset = assets.find((item) => item.arch === arch && item.primary) || assets.find((item) => item.arch === arch);
    if (!asset) continue;
    const button = el('a', label, arch === 'arm64' ? 'primary' : 'tool-button');
    button.href = asset.downloadUrl;
    button.setAttribute('download', asset.name);
    actions.append(button);
  }
  box.append(copy, actions);
  container.append(box);
}

function renderFilterBar(state, env, onChange) {
  const bar = el('div', undefined, 'downloads-filter-bar');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', t('Filter installers by OS and architecture'));

  const osGroup = el('div', undefined, 'downloads-filter-group');
  osGroup.append(el('span', t('Platform'), 'downloads-filter-label'));
  const osPills = el('div', undefined, 'downloads-filter-pills');

  const osItems = [
    ...PLATFORM_ORDER.map((id) => ({ id, label: PLATFORM_LABELS[id], detected: id === env.os })),
    { id: 'all', label: t('All'), detected: false },
  ];
  for (const item of osItems) {
    const btn = el('button', item.label, `downloads-filter-pill${state.os === item.id ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', state.os === item.id ? 'true' : 'false');
    if (item.detected) {
      btn.append(el('span', t('You'), 'downloads-filter-tag'));
    }
    btn.addEventListener('click', () => {
      state.os = item.id;
      if (item.id === 'ios' && state.arch === 'x64') {
        state.arch = 'arm64';
      }
      onChange();
    });
    osPills.append(btn);
  }
  osGroup.append(osPills);

  const archGroup = el('div', undefined, 'downloads-filter-group');
  archGroup.append(el('span', t('Architecture'), 'downloads-filter-label'));
  const archPills = el('div', undefined, 'downloads-filter-pills');

  for (const item of ARCH_OPTIONS) {
    const btn = el('button', item.label, `downloads-filter-pill${state.arch === item.id ? ' is-active' : ''}`);
    btn.type = 'button';
    btn.setAttribute('aria-pressed', state.arch === item.id ? 'true' : 'false');
    if (item.hint) btn.title = item.hint;
    if (item.id === env.arch) {
      btn.append(el('span', t('You'), 'downloads-filter-tag'));
    }
    btn.addEventListener('click', () => {
      state.arch = item.id;
      onChange();
    });
    archPills.append(btn);
  }
  archGroup.append(archPills);

  bar.append(osGroup, archGroup);
  return bar;
}

function renderPlatformCard(platform, env, selectedArch, isSingleOs, isFullView) {
  const isDetected = platform.id === env.os;
  const card = el('article', undefined, `download-card${isDetected ? ' is-detected' : ''}${isSingleOs ? ' is-single' : ''}`);
  const head = el('div', undefined, 'download-card-head');
  head.append(el('h3', platform.name));
  if (isDetected) {
    head.append(el('span', t('Your device'), 'download-badge'));
  }
  card.append(head, el('p', platform.summary, 'download-summary'));

  const allAssets = Array.isArray(platform.assets) ? platform.assets : [];
  const filteredAssets = selectedArch === 'all'
    ? allAssets
    : allAssets.filter((item) => item.arch === selectedArch);

  if (filteredAssets.length) {
    const list = el('div', undefined, `download-arch-list${isSingleOs ? ' is-grid' : ''}`);
    for (const asset of filteredAssets) {
      const highlight = isDetected && asset.primary && asset.arch === env.arch;
      list.append(createDownloadLink(asset, highlight));
    }
    card.append(list);
  } else {
    card.append(el('p', t('No packages for this architecture — switch to ARM64 or All.'), 'downloads-status'));
  }

  if (isFullView && filteredAssets.some((item) => item.sha256)) {
    const sums = el('details', undefined, 'download-extra');
    sums.append(el('summary', t('SHA-256 checksums')));
    const sumList = el('div', undefined, 'download-extra-list');
    for (const asset of filteredAssets) {
      if (!asset.sha256) continue;
      const row = el('div', undefined, 'checksum-row');
      row.append(
        el('strong', asset.name),
        el('code', asset.sha256),
      );
      const copyBtn = el('button', t('Copy'), 'tool-button');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', () => {
        navigator.clipboard?.writeText(asset.sha256).then(() => {
          copyBtn.textContent = t('Copied');
          setTimeout(() => { copyBtn.textContent = t('Copy'); }, 1500);
        }).catch(() => {});
      });
      row.append(copyBtn);
      sumList.append(row);
    }
    sums.append(sumList);
    card.append(sums);
  }

  if (platform.autoUpdate) {
    card.append(el('p', platform.autoUpdate, 'download-auto-note'));
  }
  return card;
}

function renderAltStoreBox(container, manifest) {
  const sourceUrl = new URL(manifest.altStoreSourceUrl || '/downloads/altstore.json', location.origin).toString();
  const iosIpa = (manifest.platforms?.ios?.assets || []).find((item) => item.kind === 'ipa');
  const ipaUrl = iosIpa ? new URL(iosIpa.downloadUrl, location.origin).toString() : '';
  const otaUrl = new URL(manifest.otaManifestUrl || '/downloads/ios-manifest.plist', location.origin).toString();

  const card = el('section', undefined, 'downloads-notes-card');
  card.append(
    el('h2', t('iOS 1-tap install & automatic updates')),
    el('p', t('Install directly via SideStore, AltStore, TrollStore, or signed OTA so iOS updates automatically without manual files:'), 'downloads-status'),
  );

  const quickActions = el('div', undefined, 'tool-actions');
  if (manifest.signedIpa) {
    const otaLink = el('a', t('Install Directly on iPhone (OTA)'), 'primary');
    otaLink.href = `itms-services://?action=download-manifest&url=${encodeURIComponent(otaUrl)}`;
    quickActions.append(otaLink);
  }
  const sideStoreLink = el('a', t('Add to SideStore'), 'primary');
  sideStoreLink.href = `sidestore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(sideStoreLink);

  const altStoreLink = el('a', t('Add to AltStore'), 'tool-button');
  altStoreLink.href = `altstore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(altStoreLink);

  if (ipaUrl) {
    const trollLink = el('a', t('Install via TrollStore'), 'tool-button');
    trollLink.href = `apple-magnifier://install?url=${encodeURIComponent(ipaUrl)}`;
    quickActions.append(trollLink);
  }
  card.append(quickActions);

  const row = el('div', undefined, 'downloads-altstore-row');
  const input = el('input');
  input.type = 'text';
  input.readOnly = true;
  input.value = sourceUrl;
  input.setAttribute('aria-label', t('AltStore source URL'));
  const copyBtn = el('button', t('Copy source URL'), 'tool-button');
  copyBtn.type = 'button';
  copyBtn.addEventListener('click', () => {
    navigator.clipboard?.writeText(sourceUrl).then(() => {
      copyBtn.textContent = t('Copied');
      setTimeout(() => { copyBtn.textContent = t('Copy source URL'); }, 1500);
    }).catch(() => {});
  });
  row.append(input, copyBtn);
  card.append(row);
  container.append(card);
}

async function mountDownloads(root) {
  const isFullView = root.dataset.downloadsView === 'full';
  const versionSlot = root.querySelector('[data-downloads-version]');
  const updatedSlot = root.querySelector('[data-downloads-updated]');
  const body = root.querySelector('[data-downloads-body]');
  if (!body) return;

  const env = await detectClientEnvironment();
  let manifest;
  try {
    const response = await fetch('/downloads/latest', { headers: { Accept: 'application/json' } });
    manifest = await response.json();
    if (!response.ok || !manifest?.available) {
      throw new Error(manifest?.error || 'Release not available');
    }
  } catch (error) {
    body.replaceChildren();
    renderNativeRunningBanner(body);
    body.append(el('p', error?.message || t('Native app downloads are being prepared. Check back shortly.'), 'downloads-status'));
    return;
  }

  if (versionSlot && manifest.version) {
    versionSlot.textContent = `v${manifest.version}`;
    versionSlot.hidden = false;
  }
  if (updatedSlot && manifest.publishedAt) {
    const date = new Date(manifest.publishedAt);
    if (!Number.isNaN(date.getTime())) {
      updatedSlot.textContent = date.toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
      updatedSlot.hidden = false;
    }
  }

  const filterState = {
    os: env.os,
    arch: env.arch === 'unknown' ? 'all' : env.arch,
  };

  function render() {
    body.replaceChildren();
    renderNativeRunningBanner(body);
    renderRecommendedBar(body, manifest, env);
    body.append(renderFilterBar(filterState, env, render));

    const visibleKeys = filterState.os === 'all'
      ? PLATFORM_ORDER
      : PLATFORM_ORDER.filter((key) => key === filterState.os);
    const isSingleOs = visibleKeys.length === 1;

    const grid = el('div', undefined, `downloads-grid${isSingleOs ? ' is-single' : ''}`);
    for (const key of visibleKeys) {
      const platform = manifest.platforms?.[key];
      if (!platform) continue;
      grid.append(renderPlatformCard(platform, env, filterState.arch, isSingleOs, isFullView));
    }
    body.append(grid);

    if (isFullView || filterState.os === 'ios') {
      renderAltStoreBox(body, manifest);
    }
    if (isFullView && manifest.notes) {
      const notesCard = el('details', undefined, 'downloads-notes-card');
      notesCard.append(
        el('summary', t('Release notes')),
        el('pre', manifest.notes, 'downloads-notes-body'),
      );
      body.append(notesCard);
    }
  }

  render();
}

for (const root of document.querySelectorAll('[data-downloads-root]')) {
  mountDownloads(root).catch(() => {});
}
