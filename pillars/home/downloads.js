/*
 * Home Pillar — Native App Downloads
 * What it does: Detects the visitor's OS and architecture, filters GitHub
 * release installers, and highlights the simplest download for their device.
 * Branch: main (Home pillar)
 * Connects to: ./downloads.html, GitHub Releases API, ./i18n.js
 */

import { webInstallPanel } from './web-install.js';
import { devicePlatform, installChoice } from './install-choice.js';
import { appLanguage, t } from './i18n.js';

const RELEASE_TIMEOUT_MS = 12000;
const COMPANIONS = ['tvos', 'watchos', 'wearos', 'watches'];
const PLATFORM_ORDER = ['windows', 'macos', 'linux', 'android', 'ios', ...COMPANIONS];
const PLATFORM_LABELS = {
  windows: 'Windows',
  macos: 'macOS',
  linux: 'Linux',
  android: 'Android',
  ios: 'iOS',
  tvos: 'Apple TV',
  watchos: 'Apple Watch',
  wearos: 'Wear OS',
  watches: t('Other watches'),
};
const ARCH_OPTIONS = [
  { id: 'arm64', label: 'ARM64', hint: 'Apple Silicon / Mobile' },
  { id: 'x64', label: 'x64', hint: 'Intel / AMD' },
  { id: 'all', label: 'All', hint: '' },
];

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size >= 10 || index === 0 ? Math.round(size) : size.toFixed(1)} ${units[index]}`;
}

async function detectClientEnvironment() {
  const userAgent = navigator.userAgent || '';
  const os = devicePlatform(navigator);
  if (os === 'ios') return { os, arch: 'arm64' };
  if (COMPANIONS.includes(os) || os === 'web') return { os, arch: 'unknown' };

  let arch = os === 'android' ? 'arm64' : 'x64';
  let archKnown = os === 'android';
  if (typeof navigator.userAgentData?.getHighEntropyValues === 'function') {
    try {
      const entropy = await navigator.userAgentData.getHighEntropyValues(['architecture']);
      const detected = String(entropy?.architecture || '').toLowerCase();
      if (detected.includes('arm')) { arch = 'arm64'; archKnown = true; }
      else if (detected.includes('x86') || detected.includes('x64')) { arch = 'x64'; archKnown = true; }
    } catch {
      // Fallback to UA heuristics below.
    }
  } else if (/aarch64|arm64/i.test(userAgent)) {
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
    const webgl = document.createElement('canvas').getContext('webgl');
    const info = webgl?.getExtension('WEBGL_debug_renderer_info');
    return String(info ? webgl.getParameter(info.UNMASKED_RENDERER_WEBGL) : webgl?.getParameter(webgl.RENDERER) || '');
  } catch {
    return '';
  }
}

function createDownloadLink(asset, highlightPrimary) {
  const link = makeElement('a', undefined, `download-link${highlightPrimary ? ' is-primary' : ''}`);
  link.href = asset.downloadUrl;
  link.setAttribute('download', asset.name);
  link.title = asset.name;

  const main = makeElement('span', undefined, 'download-link-arch');
  if (asset.arch !== 'universal') {
    main.append(makeElement('span', asset.arch === 'arm64' ? 'ARM64' : 'x64', 'arch-tag'));
  }
  main.append(makeElement('span', t(asset.shortLabel || asset.label || asset.name), 'download-link-title'));

  const size = makeElement('span', formatBytes(asset.size) || t('Download'), 'download-size');
  link.append(main, size);
  return link;
}

function renderNativeRunningBanner(container) {
  const native = globalThis.lcpcNative;
  if (!native) return;
  const banner = makeElement('div', undefined, 'downloads-native-banner');
  const copy = makeElement('div');
  copy.append(
    makeElement('h3', t('You are using the native app')),
    makeElement('p', `v${native.version || '1.0.0'} · ${String(native.platform || '').toUpperCase()} (${String(native.arch || '').toUpperCase()})`),
  );
  const actions = makeElement('div', undefined, 'tool-actions');
  const button = makeElement('button', t('Check for updates'), 'primary');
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

function renderInstallOptions(container, manifest, env) {
  if (globalThis.lcpcNative || globalThis.lcpcAndroidBridge) return;
  const chosen = installChoice(manifest, env);
  if (chosen === 'signing') return;
  if (chosen === 'reader') {
    container.append(watchLink('primary'));
    return;
  }
  if (chosen !== 'web') renderRecommendedBar(container, manifest, env, chosen);
  if (env.os !== 'wearos') container.append(webInstallPanel(env.os, chosen === 'web', t));
}

function watchLink(style) {
  const reader = makeElement('a', t('Watch view'), style);
  reader.href = appLanguage === 'en' ? './watch.html' : `./watch-${appLanguage}.html`;
  return reader;
}

function renderRecommendedBar(container, manifest, env, chosen) {
  const platform = manifest.platforms[env.os];
  if (chosen === 'chips') {
    renderMacChipChoice(container, platform, platform.assets);
    return;
  }
  const box = makeElement('div', undefined, 'downloads-recommended');
  const copy = makeElement('div');
  const archLabel = { arm64: ' · ARM64', x64: ' · x64' }[chosen.arch] || '';
  copy.append(
    makeElement('h3', `${t('Recommended for your device')}: ${platform.name}${archLabel}`),
    makeElement('p', `${chosen.shortLabel || chosen.name}${chosen.size ? ` · ${formatBytes(chosen.size)}` : ''}`),
  );
  const button = makeElement('a', `${t('Download')} ${chosen.shortLabel || platform.name}`, 'primary');
  button.href = chosen.downloadUrl;
  button.setAttribute('download', chosen.name);
  box.append(copy, button);
  container.append(box);
}

function renderMacChipChoice(container, platform, assets) {
  const box = makeElement('div', undefined, 'downloads-recommended');
  const copy = makeElement('div');
  copy.append(
    makeElement('h3', `${t('Recommended for your device')}: ${platform.name}`),
    makeElement('p', t('Not sure which Mac you have? Open the Apple menu, choose About This Mac, and check "Chip" (M1 or newer means Apple Silicon).')),
  );
  const actions = makeElement('div', undefined, 'tool-actions');
  for (const [arch, label] of [['arm64', t('Apple Silicon (M1 or newer)')], ['x64', t('Intel Mac')]]) {
    const asset = assets.find((item) => item.arch === arch && item.primary) || assets.find((item) => item.arch === arch);
    if (!asset) continue;
    const button = makeElement('a', label, arch === 'arm64' ? 'primary' : 'tool-button');
    button.href = asset.downloadUrl;
    button.setAttribute('download', asset.name);
    actions.append(button);
  }
  box.append(copy, actions);
  container.append(box);
}

function renderFilterBar(state, env, onChange) {
  const bar = makeElement('div', undefined, 'downloads-filter-bar');
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', t('Filter installers by OS and architecture'));

  const osGroup = makeElement('div', undefined, 'downloads-filter-group');
  osGroup.append(makeElement('span', t('Platform'), 'downloads-filter-label'));
  const osPills = makeElement('div', undefined, 'downloads-filter-pills');

  const osItems = [
    ...PLATFORM_ORDER.map((id) => ({ id, label: PLATFORM_LABELS[id], detected: id === env.os })),
    { id: 'all', label: t('All'), detected: false },
  ];
  for (const item of osItems) {
    const button = makeElement('button', item.label, `downloads-filter-pill${state.os === item.id ? ' is-active' : ''}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', state.os === item.id ? 'true' : 'false');
    if (item.detected) {
      button.append(makeElement('span', t('You'), 'downloads-filter-tag'));
    }
    button.addEventListener('click', () => {
      state.os = item.id;
      if (item.id === 'ios' && state.arch === 'x64') {
        state.arch = 'arm64';
      }
      onChange();
    });
    osPills.append(button);
  }
  osGroup.append(osPills);

  const archGroup = makeElement('div', undefined, 'downloads-filter-group');
  archGroup.append(makeElement('span', t('Architecture'), 'downloads-filter-label'));
  const archPills = makeElement('div', undefined, 'downloads-filter-pills');

  for (const item of ARCH_OPTIONS) {
    const button = makeElement('button', item.label, `downloads-filter-pill${state.arch === item.id ? ' is-active' : ''}`);
    button.type = 'button';
    button.setAttribute('aria-pressed', state.arch === item.id ? 'true' : 'false');
    if (item.hint) button.title = item.hint;
    if (item.id === env.arch) {
      button.append(makeElement('span', t('You'), 'downloads-filter-tag'));
    }
    button.addEventListener('click', () => {
      state.arch = item.id;
      onChange();
    });
    archPills.append(button);
  }
  archGroup.append(archPills);

  bar.append(osGroup);
  if (!COMPANIONS.includes(state.os)) bar.append(archGroup);
  return bar;
}

function appendChecksums(card, filteredAssets) {
  const sums = makeElement('details', undefined, 'download-extra');
  sums.append(makeElement('summary', t('SHA-256 checksums')));
  const sumList = makeElement('div', undefined, 'download-extra-list');
  for (const asset of filteredAssets) {
    if (!asset.sha256) continue;
    const row = makeElement('div', undefined, 'checksum-row');
    row.append(
      makeElement('strong', asset.name),
      makeElement('code', asset.sha256),
    );
    const copyButton = makeElement('button', t('Copy'), 'tool-button');
    copyButton.type = 'button';
    copyButton.addEventListener('click', () => {
      navigator.clipboard?.writeText(asset.sha256).then(() => {
        copyButton.textContent = t('Copied');
        setTimeout(() => { copyButton.textContent = t('Copy'); }, 1500);
      }).catch(() => {});
    });
    row.append(copyButton);
    sumList.append(row);
  }
  sums.append(sumList);
  card.append(sums);
}

function renderPlatformCard(platform, env, selectedArch, isSingleOs, isFullView) {
  const isDetected = platform.id === env.os;
  const card = makeElement('article', undefined, `download-card${isDetected ? ' is-detected' : ''}${isSingleOs ? ' is-single' : ''}`);
  const head = makeElement('div', undefined, 'download-card-head');
  head.append(makeElement('h3', platform.name));
  if (isDetected) {
    head.append(makeElement('span', t('Your device'), 'download-badge'));
  }
  const summary = platform.id === 'ios'
    ? t('The native iPhone and iPad app needs signing or a sideloading tool.')
    : t(platform.summary);
  card.append(head, makeElement('p', summary, 'download-summary'));

  const allAssets = Array.isArray(platform.assets) ? platform.assets : [];
  const filteredAssets = selectedArch === 'all'
    ? allAssets
    : allAssets.filter((item) => item.arch === selectedArch || item.arch === 'universal');

  if (platform.id === 'watchos' || platform.id === 'tvos') {
    card.append(makeElement('p', t('Sign the IPA before installing. The ZIP is for Xcode Simulator on Mac.')));
  }
  if (filteredAssets.length) {
    const list = makeElement('div', undefined, `download-arch-list${isSingleOs ? ' is-grid' : ''}`);
    for (const asset of filteredAssets) {
      const highlight = isDetected && asset.primary && asset.arch === env.arch;
      list.append(createDownloadLink(asset, highlight));
    }
    card.append(list);
  } else if (platform.id !== 'watches') {
    const missing = COMPANIONS.includes(platform.id)
      ? t('Native app downloads are being prepared. Check back shortly.')
      : t('No packages for this architecture — switch to ARM64 or All.');
    card.append(makeElement('p', missing, 'downloads-status'));
  }
  if (['watchos', 'wearos', 'watches'].includes(platform.id)) {
    card.append(watchLink('tool-button'));
  }

  if (isFullView && filteredAssets.some((item) => item.sha256)) {
    appendChecksums(card, filteredAssets);
  }
  if (platform.autoUpdate && platform.id !== 'ios') {
    card.append(makeElement('p', platform.autoUpdate, 'download-auto-note'));
  }
  return card;
}

function renderAltStoreBox(container, manifest) {
  const sourceUrl = new URL(manifest.altStoreSourceUrl || '/downloads/altstore.json', location.origin).toString();
  const iosIpa = (manifest.platforms?.ios?.assets || []).find((item) => item.kind === 'ipa');
  const ipaUrl = iosIpa ? new URL(iosIpa.downloadUrl, location.origin).toString() : '';
  const otaUrl = new URL(manifest.otaManifestUrl || '/downloads/ios-manifest.plist', location.origin).toString();

  const card = makeElement('section', undefined, 'downloads-notes-card');
  card.append(makeElement('h2', 'SideStore · AltStore · TrollStore'));

  const quickActions = makeElement('div', undefined, 'tool-actions');
  if (manifest.signedIpa) {
    const otaLink = makeElement('a', t('Install Directly on iPhone (OTA)'), 'primary');
    otaLink.href = `itms-services://?action=download-manifest&url=${encodeURIComponent(otaUrl)}`;
    quickActions.append(otaLink);
  }
  const sideStoreLink = makeElement('a', t('Add to SideStore'), 'primary');
  sideStoreLink.href = `sidestore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(sideStoreLink);

  const altStoreLink = makeElement('a', t('Add to AltStore'), 'tool-button');
  altStoreLink.href = `altstore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(altStoreLink);

  if (ipaUrl) {
    const trollLink = makeElement('a', t('Install via TrollStore'), 'tool-button');
    trollLink.href = `apple-magnifier://install?url=${encodeURIComponent(ipaUrl)}`;
    quickActions.append(trollLink);
  }
  card.append(quickActions);

  const row = makeElement('div', undefined, 'downloads-altstore-row');
  const input = makeElement('input');
  input.type = 'text';
  input.readOnly = true;
  input.value = sourceUrl;
  input.setAttribute('aria-label', t('AltStore source URL'));
  const copyButton = makeElement('button', t('Copy source URL'), 'tool-button');
  copyButton.type = 'button';
  copyButton.addEventListener('click', () => {
    navigator.clipboard?.writeText(sourceUrl).then(() => {
      copyButton.textContent = t('Copied');
      setTimeout(() => { copyButton.textContent = t('Copy source URL'); }, 1500);
    }).catch(() => {});
  });
  row.append(input, copyButton);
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
  // Only show the server's own error text. Browser errors (offline, a page that is not JSON) are not readable for people.
  let serverError = '';
  try {
    const response = await fetch('/downloads/latest', {
      headers: { Accept: 'application/json' },
      signal: globalThis.AbortSignal?.timeout?.(RELEASE_TIMEOUT_MS),
    });
    manifest = await response.json();
    if (!response.ok || !manifest?.available) {
      serverError = typeof manifest?.error === 'string' ? manifest.error : '';
      throw new Error('Release not available');
    }
  } catch {
    body.replaceChildren();
    renderNativeRunningBanner(body);
    renderInstallOptions(body, {}, env);
    body.append(makeElement('p', serverError || t('Native app downloads are being prepared. Check back shortly.'), 'downloads-status'));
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
    os: env.os === 'web' ? 'all' : env.os,
    arch: env.arch === 'unknown' ? 'all' : env.arch,
  };

  body.replaceChildren();
  renderNativeRunningBanner(body);
  const recommendation = makeElement('div');
  renderInstallOptions(recommendation, manifest, env);
  const catalog = makeElement('div');
  body.append(recommendation, catalog);

  function render() {
    recommendation.hidden = !['all', env.os].includes(filterState.os)
      || (env.arch !== 'unknown' && !['all', env.arch].includes(filterState.arch));
    catalog.replaceChildren(renderFilterBar(filterState, env, render));

    const visibleKeys = filterState.os === 'all'
      ? PLATFORM_ORDER
      : PLATFORM_ORDER.filter((key) => key === filterState.os);
    const isSingleOs = visibleKeys.length === 1;

    const grid = makeElement('div', undefined, `downloads-grid${isSingleOs ? ' is-single' : ''}`);
    for (const key of visibleKeys) {
      const platform = key === 'watches'
        ? { id: key, name: PLATFORM_LABELS[key], summary: 'Open the lessons and quizzes in your watch browser.' }
        : manifest.platforms?.[key];
      if (!platform) continue;
      grid.append(renderPlatformCard(platform, env, filterState.arch, isSingleOs, isFullView));
    }
    catalog.append(grid);

    if ((isFullView && filterState.os === 'all') || filterState.os === 'ios') {
      renderAltStoreBox(catalog, manifest);
    }
    if (isFullView && manifest.notes) {
      const notesCard = makeElement('details', undefined, 'downloads-notes-card');
      notesCard.append(
        makeElement('summary', t('Release notes')),
        makeElement('pre', manifest.notes, 'downloads-notes-body'),
      );
      catalog.append(notesCard);
    }
  }

  render();
}

for (const root of document.querySelectorAll('[data-downloads-root]')) {
  mountDownloads(root).catch(() => {});
}
