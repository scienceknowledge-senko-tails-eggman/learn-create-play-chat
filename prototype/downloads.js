import { t } from './i18n.js';

const PLATFORM_ORDER = ['windows', 'macos', 'linux', 'android', 'ios'];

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
  if (typeof navigator.userAgentData?.getHighEntropyValues === 'function') {
    try {
      const entropy = await navigator.userAgentData.getHighEntropyValues(['architecture']);
      const detected = String(entropy?.architecture || '').toLowerCase();
      if (detected.includes('arm')) arch = 'arm64';
      else if (detected.includes('x86') || detected.includes('x64')) arch = 'x64';
    } catch {
      // Fallback to UA heuristics below.
    }
  } else if (/aarch64|arm64/i.test(ua)) {
    arch = 'arm64';
  }

  return { os, arch };
}

function createDownloadLink(asset, highlightPrimary) {
  const link = el('a', undefined, `download-link${highlightPrimary ? ' is-primary' : ''}`);
  link.href = asset.downloadUrl;
  link.setAttribute('download', asset.name);

  const main = el('span', undefined, 'download-link-main');
  const archRow = el('span', undefined, 'download-link-arch');
  archRow.append(
    el('span', asset.arch === 'arm64' ? 'ARM64' : 'x64', 'arch-tag'),
    el('span', asset.shortLabel || asset.name),
  );
  main.append(archRow);
  if (asset.label) {
    main.append(el('span', asset.label, 'download-link-sub'));
  }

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
    el('p', `${t('Version')} v${native.version || '1.0.0'} · ${String(native.platform || '').toUpperCase()} (${String(native.arch || '').toUpperCase()}) · ${t('Synced live with the main site')}`),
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
  const chosen = assets.find((item) => item.arch === env.arch && item.primary)
    || assets.find((item) => item.arch === env.arch)
    || assets.find((item) => item.primary)
    || assets[0];
  if (!chosen) return;

  const box = el('div', undefined, 'downloads-recommended');
  const copy = el('div');
  copy.append(
    el('h3', `${t('Recommended for your device')}: ${platform.name} (${chosen.arch === 'arm64' ? 'ARM64' : 'x64'})`),
    el('p', `${chosen.name}${chosen.size ? ` · ${formatBytes(chosen.size)}` : ''} · ${t('Downloads directly from this site')}`),
  );
  const button = el('a', `${t('Download')} ${platform.name} (${chosen.arch === 'arm64' ? 'ARM64' : 'x64'})`, 'primary');
  button.href = chosen.downloadUrl;
  button.setAttribute('download', chosen.name);
  box.append(copy, button);
  container.append(box);
}

function renderPlatformCard(platform, detectedOs, isFullView) {
  const card = el('article', undefined, `download-card${platform.id === detectedOs ? ' is-detected' : ''}`);
  const head = el('div', undefined, 'download-card-head');
  head.append(el('h3', platform.name));
  if (platform.id === detectedOs) {
    head.append(el('span', t('Your device'), 'download-badge'));
  }
  card.append(head, el('p', platform.summary, 'download-summary'));

  const assets = Array.isArray(platform.assets) ? platform.assets : [];
  const primaryAssets = assets.filter((item) => item.primary);
  const extraAssets = assets.filter((item) => !item.primary);
  const mainList = primaryAssets.length ? primaryAssets : assets;

  if (mainList.length) {
    const list = el('div', undefined, 'download-arch-list');
    for (const asset of mainList) {
      list.append(createDownloadLink(asset, platform.id === detectedOs));
    }
    card.append(list);
  } else {
    card.append(el('p', t('Build pending for this platform.'), 'downloads-status'));
  }

  if (extraAssets.length) {
    const details = el('details', undefined, 'download-extra');
    if (isFullView) details.open = true;
    const summaryLabel = platform.id === 'linux'
      ? `${t('More Linux packages (Snap, .deb, .rpm, Arch)')} (${extraAssets.length})`
      : `${t('More formats & architectures')} (${extraAssets.length})`;
    details.append(el('summary', summaryLabel));
    const extraList = el('div', undefined, 'download-extra-list');
    for (const asset of extraAssets) {
      extraList.append(createDownloadLink(asset, false));
    }
    details.append(extraList);
    card.append(details);
  }

  if (isFullView && assets.some((item) => item.sha256)) {
    const sums = el('details', undefined, 'download-extra');
    sums.append(el('summary', t('SHA-256 verification')));
    const sumList = el('div', undefined, 'download-extra-list');
    for (const asset of assets) {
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
    el('p', t('On iPhone and iPad, site updates sync automatically in the background. For native .ipa updates without manual file handling, install via SideStore, AltStore, TrollStore, or signed OTA:'), 'downloads-status'),
  );

  const quickActions = el('div', undefined, 'tool-actions');
  if (manifest.signedIpa) {
    const otaLink = el('a', t('Install Directly on iPhone (OTA)'), 'primary');
    otaLink.href = `itms-services://?action=download-manifest&url=${encodeURIComponent(otaUrl)}`;
    quickActions.append(otaLink);
  }
  const sideStoreLink = el('a', t('Add Auto-Updates in SideStore'), 'primary');
  sideStoreLink.href = `sidestore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(sideStoreLink);

  const altStoreLink = el('a', t('Add Auto-Updates in AltStore'), 'tool-button');
  altStoreLink.href = `altstore://source?url=${encodeURIComponent(sourceUrl)}`;
  quickActions.append(altStoreLink);

  if (ipaUrl) {
    const trollLink = el('a', t('1-Tap Install via TrollStore'), 'tool-button');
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

  body.replaceChildren();
  renderNativeRunningBanner(body);
  renderRecommendedBar(body, manifest, env);

  const grid = el('div', undefined, 'downloads-grid');
  for (const key of PLATFORM_ORDER) {
    const platform = manifest.platforms?.[key];
    if (!platform) continue;
    grid.append(renderPlatformCard(platform, env.os, isFullView));
  }
  body.append(grid);

  if (isFullView) {
    renderAltStoreBox(body, manifest);
    if (manifest.notes) {
      const notesCard = el('section', undefined, 'downloads-notes-card');
      notesCard.append(
        el('h2', t('Release notes')),
        el('pre', manifest.notes, 'downloads-notes-body'),
      );
      body.append(notesCard);
    }
  }
}

for (const root of document.querySelectorAll('[data-downloads-root]')) {
  mountDownloads(root).catch(() => {});
}
