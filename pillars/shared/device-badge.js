/*
 * Shared Pillar — Device badges
 * What it does: Shows optional, privacy-first device badges (OS, browser, hardware) next to names.
 * Branch: main
 * Connects to: ../chat/community.js, ../chat/presence.js, ../home/account.js, ./api.js
 */
import { request } from './api.js';
import { t } from './i18n.js';

const PREFS_KEY = 'lcpc:device-badge-prefs';
const SVG_NS = 'http://www.w3.org/2000/svg';

export const OS_META = {
  windows: { label: 'Windows', color: '#0078D4' },
  macos: { label: 'macOS', color: '#5856D6' },
  linux: { label: 'Linux', color: '#E95420' },
  ios: { label: 'iOS', color: '#0A84FF' },
  android: { label: 'Android', color: '#2FB96E' },
  cli: { label: 'CLI', color: '#64748B' },
  unknown: { label: 'Device', color: '#7A718B' },
};

export const DISTRO_COLORS = {
  ubuntu: '#E95420',
  arch: '#1793D1',
  'arch linux': '#1793D1',
  fedora: '#3C6EB4',
  debian: '#A81D33',
  manjaro: '#35BF5C',
  'linux mint': '#21B573',
  mint: '#21B573',
  opensuse: '#73BA25',
  'pop!_os': '#48B9C7',
  nixos: '#5277C3',
  endeavouros: '#7F3FBF',
  cachyos: '#00AA88',
  steamos: '#1A9FFF',
  bazzite: '#6C3CE9',
  kali: '#268BEE',
  alpine: '#0D597F',
  gentoo: '#54487A',
};

export const LINUX_DISTRO_OPTIONS = [
  '',
  'Ubuntu',
  'Arch Linux',
  'Fedora',
  'Debian',
  'Linux Mint',
  'Manjaro',
  'openSUSE',
  'Pop!_OS',
  'NixOS',
  'EndeavourOS',
  'CachyOS',
  'Bazzite',
  'SteamOS',
  'Kali Linux',
  'Alpine Linux',
  'Gentoo',
];

export const BROWSER_META = {
  'native-app': { label: 'Native App', color: '#6040AE' },
  chrome: { label: 'Chrome', color: '#4285F4' },
  brave: { label: 'Brave', color: '#FB542B' },
  firefox: { label: 'Firefox', color: '#FF7139' },
  safari: { label: 'Safari', color: '#007AFF' },
  edge: { label: 'Edge', color: '#0078D7' },
  arc: { label: 'Arc', color: '#7C5CFF' },
  vivaldi: { label: 'Vivaldi', color: '#EF3939' },
  opera: { label: 'Opera', color: '#FF1B2D' },
  zen: { label: 'Zen', color: '#E05A47' },
  tor: { label: 'Tor', color: '#7D4698' },
  samsung: { label: 'Samsung', color: '#1428A0' },
  chromium: { label: 'Chromium', color: '#4C8BF5' },
  cli: { label: 'CLI', color: '#64748B' },
  web: { label: 'Browser', color: '#7A718B' },
};

const DEFAULT_PREFS = Object.freeze({
  visible: true,
  showBrowser: true,
  showChip: true,
  showHardware: false,
  customDistro: '',
  customManufacturer: '',
  customModel: '',
});

function cleanText(value, maxLen) {
  if (typeof value !== 'string') return '';
  return value.replaceAll(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, maxLen);
}

function normalizePrefs(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    visible: src.visible !== false,
    showBrowser: src.showBrowser !== false,
    showChip: src.showChip !== false,
    showHardware: src.showHardware === true,
    customDistro: cleanText(src.customDistro, 32),
    customManufacturer: cleanText(src.customManufacturer, 32),
    customModel: cleanText(src.customModel, 48),
  };
}

export function readDevicePrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return normalizePrefs(raw ? JSON.parse(raw) : DEFAULT_PREFS);
  } catch {
    return normalizePrefs(DEFAULT_PREFS);
  }
}

export function saveDevicePrefs(next) {
  const safe = normalizePrefs(next);
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(safe));
  } catch {
    // Keep working in-memory when storage is restricted.
  }
  return safe;
}

const PLACEHOLDER_HW_RE = /^(to be filled|default string|system product|system manufacturer|not specified|unknown|none|invalid|o\.?e\.?m\.?)/i;

function simplifyVendorName(raw) {
  const vendorName = cleanText(raw, 32);
  if (!vendorName || PLACEHOLDER_HW_RE.test(vendorName)) return '';
  if (/asustek|asus/i.test(vendorName)) return 'ASUS';
  if (/^dell/i.test(vendorName)) return 'Dell';
  if (/hewlett|^hp\b/i.test(vendorName)) return 'HP';
  if (/lenovo/i.test(vendorName)) return 'Lenovo';
  if (/micro-star|^msi\b/i.test(vendorName)) return 'MSI';
  if (/^acer/i.test(vendorName)) return 'Acer';
  if (/microsoft/i.test(vendorName)) return 'Microsoft';
  if (/gigabyte/i.test(vendorName)) return 'Gigabyte';
  if (/framework/i.test(vendorName)) return 'Framework';
  if (/system76/i.test(vendorName)) return 'System76';
  if (/valve/i.test(vendorName)) return 'Valve';
  if (/raspberry\s*pi/i.test(vendorName)) return 'Raspberry Pi';
  if (/apple/i.test(vendorName)) return 'Apple';
  return vendorName.replaceAll(/\b(inc\.?|corp\.?|corporation|ltd\.?|co\.?,?\s*ltd\.?)\b/gi, '').trim().slice(0, 24);
}

function stripParentheticals(text) {
  let result = '';
  let depth = 0;
  for (const character of text) {
    if (character === '(') depth += 1;
    else if (character === ')' && depth > 0) depth -= 1;
    else if (depth === 0) result += character;
  }
  return result.trim();
}

function simplifyHardware(os, manufacturer, model) {
  let mfg = simplifyVendorName(manufacturer);
  let mod = cleanText(model, 48);
  if (PLACEHOLDER_HW_RE.test(mod)) mod = '';

  if (os === 'ios') {
    return { manufacturer: mfg || 'Apple', model: /ipad/i.test(mod) ? 'iPad' : 'iPhone' };
  }

  if (os === 'macos') {
    let macName = 'Mac';
    if (/macbook\s*pro/i.test(mod)) macName = 'MacBook Pro';
    else if (/macbook\s*air/i.test(mod)) macName = 'MacBook Air';
    else if (/macbook/i.test(mod)) macName = 'MacBook';
    else if (/mac\s*mini/i.test(mod)) macName = 'Mac mini';
    else if (/mac\s*studio/i.test(mod)) macName = 'Mac Studio';
    else if (/imac/i.test(mod)) macName = 'iMac';
    else if (/mac\s*pro/i.test(mod)) macName = 'Mac Pro';
    return { manufacturer: 'Apple', model: macName };
  }

  if (os === 'android') {
    if (!mfg && mod) mfg = inferManufacturerFromModel(mod);
    const upper = mod.toUpperCase();
    if (/^SM-S/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy S'; }
    else if (/^SM-A/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy A'; }
    else if (/^SM-F/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy Z'; }
    else if (/^SM-N/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy Note'; }
    else if (/^SM-[TX]/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy Tab'; }
    else if (/^SM-/.test(upper)) { mfg = mfg || 'Samsung'; mod = 'Galaxy'; }
    else if (/^CPH/.test(upper)) { mfg = mfg || 'OPPO'; mod = ''; }
    else if (/^RMX/.test(upper)) { mfg = mfg || 'Realme'; mod = ''; }
    else if (/^XT\d/.test(upper)) { mfg = mfg || 'Motorola'; mod = 'Moto'; }
    if (mfg && mod && mod.toLowerCase().startsWith(mfg.toLowerCase())) {
      mod = mod.slice(mfg.length).trim();
    }
    return { manufacturer: mfg, model: mod.split(/\s+/).slice(0, 3).join(' ').slice(0, 28) };
  }

  if (os === 'linux' || os === 'windows') {
    if (!mfg && mod) mfg = inferManufacturerFromModel(mod);
    mod = stripParentheticals(mod);
    if (mfg && mod && mod.toLowerCase().startsWith(mfg.toLowerCase())) {
      mod = mod.slice(mfg.length).trim();
    }
    mod = mod.split(/\s+/).slice(0, 3).join(' ').slice(0, 28);
    return { manufacturer: mfg, model: mod };
  }

  if (mfg && mod && mod.toLowerCase().startsWith(mfg.toLowerCase())) {
    mod = mod.slice(mfg.length).trim();
  }
  return { manufacturer: mfg, model: mod };
}

function inferManufacturerFromModel(model) {
  const text = String(model || '').trim();
  if (!text) return '';
  const upper = text.toUpperCase();
  if (/^(SM-|GT-|SC-|SCH-|SGH-|SHV-)/.test(upper)) return 'Samsung';
  if (/^PIXEL\b/.test(upper)) return 'Google';
  if (/^(IPHONE|IPAD|MAC|MACBOOK)/.test(upper)) return 'Apple';
  if (/^(ONEPLUS|CPH|LE2|NE2|PGP)/.test(upper)) return 'OnePlus';
  if (/^(MOTO|XT\d)/.test(upper)) return 'Motorola';
  if (/^(REDMI|POCO|XIAOMI|MI\s)/.test(upper)) return 'Xiaomi';
  if (/^(NOTHING|A0\d{2})/.test(upper)) return 'Nothing';
  if (/^(ASUS|ROG|ZENFONE)/.test(upper)) return 'ASUS';
  if (/^(THINKPAD|LENOVO|IDEAPAD)/.test(upper)) return 'Lenovo';
  if (/^(DELL|XPS|LATITUDE|INSPIRON)/.test(upper)) return 'Dell';
  if (/^(HP|ELITEBOOK|SPECTRE|OMEN)/.test(upper)) return 'HP';
  if (/^(SURFACE)/.test(upper)) return 'Microsoft';
  if (/^(FRAMEWORK)/.test(upper)) return 'Framework';
  return '';
}

function detectDistroFromUa(ua) {
  const checks = [
    [/Ubuntu/i, 'Ubuntu'],
    [/Fedora/i, 'Fedora'],
    [/Debian/i, 'Debian'],
    [/Arch\s*Linux|ArchLinux/i, 'Arch Linux'],
    [/Manjaro/i, 'Manjaro'],
    [/Linux\s*Mint/i, 'Linux Mint'],
    [/openSUSE|SUSE/i, 'openSUSE'],
    [/Pop!_OS|Pop_OS/i, 'Pop!_OS'],
    [/NixOS/i, 'NixOS'],
    [/EndeavourOS/i, 'EndeavourOS'],
    [/CachyOS/i, 'CachyOS'],
    [/Bazzite/i, 'Bazzite'],
    [/SteamOS/i, 'SteamOS'],
    [/Kali/i, 'Kali Linux'],
    [/Alpine/i, 'Alpine Linux'],
    [/Gentoo/i, 'Gentoo'],
    [/CrOS/i, 'ChromeOS'],
  ];
  for (const [pattern, name] of checks) {
    if (pattern.test(ua)) return name;
  }
  return '';
}

function detectMacChipViaWebGL() {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    if (!gl) return '';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    if (/apple\s*(m\d|gpu)/i.test(renderer)) return 'apple-silicon';
    if (/intel|amd|radeon|nvidia/i.test(renderer)) return 'intel';
  } catch {
    // Ignore when WebGL is disabled.
  }
  return '';
}

async function detectBrowser(ua, uaData) {
  if (globalThis.lcpcNative) return 'native-app';
  try {
    if (navigator.brave && typeof navigator.brave.isBrave === 'function' && await navigator.brave.isBrave()) {
      return 'brave';
    }
  } catch {
    // Ignore Brave probe errors.
  }
  const brands = Array.isArray(uaData?.brands) ? uaData.brands.map((b) => String(b?.brand || '')).join(' ') : '';
  const combined = `${brands} ${ua}`;
  if (/Brave/i.test(combined)) return 'brave';
  if (/Edg\//i.test(ua) || /Microsoft Edge/i.test(brands)) return 'edge';
  if (/Vivaldi/i.test(combined)) return 'vivaldi';
  if (/OPR\/|Opera/i.test(combined)) return 'opera';
  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Zen\//i.test(ua)) return 'zen';
  if (/Arc\//i.test(ua)) return 'arc';
  if (/Firefox\//i.test(ua)) return 'firefox';
  if (/Chrome\/|CriOS\//i.test(ua)) return 'chrome';
  if (/Chromium/i.test(combined)) return 'chromium';
  if (/Safari\//i.test(ua)) return 'safari';
  return 'web';
}

let cachedDetectedPromise = null;

export function detectRawDevice() {
  if (cachedDetectedPromise) return cachedDetectedPromise;
  cachedDetectedPromise = (async () => {
    const native = globalThis.lcpcNative || null;
    const nativeInfo = native?.deviceInfo && typeof native.deviceInfo === 'object' ? native.deviceInfo : null;
    const ua = navigator.userAgent || '';
    const platformStr = String(navigator.userAgentData?.platform || navigator.platform || '').toLowerCase();

    let os = 'unknown';
    if (nativeInfo?.os && Object.hasOwn(OS_META, nativeInfo.os)) {
      os = nativeInfo.os;
    } else if (native?.platform === 'win32') {
      os = 'windows';
    } else if (native?.platform === 'darwin') {
      os = 'macos';
    } else if (native?.platform === 'linux') {
      os = 'linux';
    } else if (native?.platform === 'android' || /android/i.test(ua)) {
      os = 'android';
    } else if (native?.platform === 'ios' || /iphone|ipad|ipod/i.test(ua) || (platformStr.includes('mac') && navigator.maxTouchPoints > 1)) {
      os = 'ios';
    } else if (/mac/i.test(platformStr) || /mac os x/i.test(ua)) {
      os = 'macos';
    } else if (/win/i.test(platformStr) || /windows/i.test(ua)) {
      os = 'windows';
    } else if (/linux|x11|cros/i.test(platformStr) || /linux|cros/i.test(ua)) {
      os = 'linux';
    }

    let entropy = null;
    if (typeof navigator.userAgentData?.getHighEntropyValues === 'function') {
      try {
        entropy = await navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platform', 'fullVersionList']);
      } catch {
        entropy = null;
      }
    }

    let arch = '';
    const rawArch = String(nativeInfo?.arch || native?.arch || entropy?.architecture || '').toLowerCase();
    if (os === 'macos') {
      if (rawArch.includes('arm')) arch = 'apple-silicon';
      else if (rawArch.includes('x86') || rawArch.includes('x64') || rawArch.includes('intel')) arch = 'intel';
      else arch = detectMacChipViaWebGL();
    } else if (os === 'ios') {
      arch = 'arm64';
    } else if (rawArch.includes('arm') || /aarch64|arm64/i.test(ua)) {
      arch = 'arm64';
    } else if (rawArch.includes('x86') || rawArch.includes('x64') || /win64|wow64|x86_64|amd64/i.test(ua)) {
      arch = 'x64';
    }

    const browser = await detectBrowser(ua, navigator.userAgentData);
    const distro = os === 'linux'
      ? cleanText(nativeInfo?.distro || detectDistroFromUa(ua), 32)
      : '';

    let model = cleanText(nativeInfo?.model || entropy?.model || '', 48);
    if (!model && os === 'ios') {
      model = /ipad/i.test(ua) || (platformStr.includes('mac') && navigator.maxTouchPoints > 1) ? 'iPad' : 'iPhone';
    } else if (!model && os === 'macos') {
      model = arch === 'apple-silicon' ? 'Apple Silicon Mac' : arch === 'intel' ? 'Intel Mac' : 'Mac';
    }

    let manufacturer = cleanText(nativeInfo?.manufacturer || '', 32);
    if (!manufacturer && (os === 'macos' || os === 'ios')) manufacturer = 'Apple';
    if (!manufacturer && model) manufacturer = inferManufacturerFromModel(model);

    const simpleHw = simplifyHardware(os, manufacturer, model);
    return { os, arch, browser, distro, manufacturer: simpleHw.manufacturer, model: simpleHw.model };
  })();
  return cachedDetectedPromise;
}

export async function buildOutgoingDevicePayload() {
  const detected = await detectRawDevice();
  const prefs = readDevicePrefs();
  if (!prefs.visible) {
    return { visible: false };
  }
  return {
    visible: true,
    os: detected.os,
    arch: detected.arch,
    browser: detected.browser,
    distro: prefs.customDistro || detected.distro,
    manufacturer: prefs.customManufacturer || detected.manufacturer,
    model: prefs.customModel || detected.model,
    showBrowser: prefs.showBrowser,
    showChip: prefs.showChip,
    showHardware: prefs.showHardware,
  };
}

export async function buildPublicDeviceBadge() {
  const payload = await buildOutgoingDevicePayload();
  if (!payload.visible) return null;
  const badge = { os: payload.os };
  if (payload.showChip && payload.arch) badge.arch = payload.arch;
  if (payload.showBrowser && payload.browser) badge.browser = payload.browser;
  if (payload.showChip && payload.os === 'linux' && payload.distro) badge.distro = payload.distro;
  if (payload.showHardware && payload.manufacturer) badge.manufacturer = payload.manufacturer;
  if (payload.showHardware && payload.model) badge.model = payload.model;
  return badge;
}

export function sanitizeIncomingDevice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const os = typeof raw.os === 'string' && Object.hasOwn(OS_META, raw.os) ? raw.os : '';
  if (!os) return null;
  const validArch = new Set(['arm64', 'x64', 'apple-silicon', 'intel']);
  const arch = typeof raw.arch === 'string' && validArch.has(raw.arch) ? raw.arch : '';
  const browser = typeof raw.browser === 'string' && Object.hasOwn(BROWSER_META, raw.browser) ? raw.browser : '';
  const distro = os === 'linux' ? cleanText(raw.distro, 32) : '';
  const manufacturer = cleanText(raw.manufacturer, 32);
  const model = cleanText(raw.model, 48);
  const badge = { os };
  if (arch) badge.arch = arch;
  if (browser) badge.browser = browser;
  if (distro) badge.distro = distro;
  if (manufacturer) badge.manufacturer = manufacturer;
  if (model) badge.model = model;
  return badge;
}

export function deviceDotColor(device) {
  if (!device?.os) return OS_META.unknown.color;
  if (device.os === 'linux' && device.distro) {
    const key = device.distro.toLowerCase();
    for (const [name, color] of Object.entries(DISTRO_COLORS)) {
      if (key.includes(name)) return color;
    }
  }
  if (device.os === 'macos') {
    if (device.arch === 'apple-silicon') return '#6E56CF';
    if (device.arch === 'intel') return '#3B82F6';
  }
  return OS_META[device.os]?.color || OS_META.unknown.color;
}

export function formatArchLabel(os, arch) {
  if (!arch) return '';
  if (os === 'ios') return '';
  if (os === 'macos') {
    if (arch === 'apple-silicon' || arch === 'arm64') return 'Apple Silicon';
    if (arch === 'intel' || arch === 'x64') return 'Intel';
  }
  if (arch === 'arm64') return 'ARM64';
  if (arch === 'x64') return 'x64';
  if (arch === 'apple-silicon') return 'Apple Silicon';
  if (arch === 'intel') return 'Intel';
  return '';
}

export function describeDevice(device) {
  if (!device?.os) return '';
  const osLabel = device.os === 'linux' && device.distro
    ? device.distro
    : (OS_META[device.os]?.label || 'Device');
  const archLabel = formatArchLabel(device.os, device.arch);
  const browserLabel = device.browser ? (BROWSER_META[device.browser]?.label || '') : '';
  const hwParts = [];
  if (device.manufacturer && (!device.model || !device.model.toLowerCase().startsWith(device.manufacturer.toLowerCase()))) {
    hwParts.push(device.manufacturer);
  }
  if (device.model) hwParts.push(device.model);
  const hardware = hwParts.join(' ');
  const parts = [osLabel];
  if (archLabel) parts.push(archLabel);
  if (browserLabel) parts.push(browserLabel);
  if (hardware) parts.push(hardware);
  return parts.join(' · ');
}

function createOsSvg(os) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '12');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('device-badge-svg');

  const add = (tag, attrs) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    svg.append(node);
  };

  if (os === 'windows') {
    add('rect', { x: '1.5', y: '2', width: '5.5', height: '5.5', rx: '0.7', fill: 'currentColor' });
    add('rect', { x: '9', y: '2', width: '5.5', height: '5.5', rx: '0.7', fill: 'currentColor' });
    add('rect', { x: '1.5', y: '9', width: '5.5', height: '5.5', rx: '0.7', fill: 'currentColor' });
    add('rect', { x: '9', y: '9', width: '5.5', height: '5.5', rx: '0.7', fill: 'currentColor' });
  } else if (os === 'macos') {
    add('rect', { x: '2', y: '2.5', width: '12', height: '8.5', rx: '1.8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6' });
    add('path', { d: 'M5.5 13.5h5', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round' });
  } else if (os === 'linux') {
    add('rect', { x: '1.5', y: '2.5', width: '13', height: '11', rx: '2', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' });
    add('path', { d: 'M4.5 6.5l2.2 1.8-2.2 1.8M8.5 10.2h3', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  } else if (os === 'ios') {
    add('rect', { x: '4.2', y: '1.5', width: '7.6', height: '13', rx: '1.8', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' });
    add('circle', { cx: '8', cy: '12', r: '0.8', fill: 'currentColor' });
  } else if (os === 'android') {
    add('path', { d: 'M3.5 9.5a4.5 4.5 0 0 1 9 0v2.5a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 12V9.5Z', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.5' });
    add('path', { d: 'M5.2 4.3L4 2.5M10.8 4.3L12 2.5', stroke: 'currentColor', 'stroke-width': '1.4', 'stroke-linecap': 'round' });
    add('circle', { cx: '6.3', cy: '8.2', r: '0.7', fill: 'currentColor' });
    add('circle', { cx: '9.7', cy: '8.2', r: '0.7', fill: 'currentColor' });
  } else {
    add('circle', { cx: '8', cy: '8', r: '5', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6' });
  }
  return svg;
}

export function createDeviceBadge(rawDevice, { compact = false } = {}) {
  const device = sanitizeIncomingDevice(rawDevice);
  if (!device) return null;

  const badge = document.createElement('span');
  badge.className = compact ? 'device-badge is-compact' : 'device-badge';
  const fullText = describeDevice(device);
  badge.title = fullText;
  badge.setAttribute('aria-label', fullText);
  const color = deviceDotColor(device);
  badge.style.setProperty('--device-dot', color);

  const dot = document.createElement('span');
  dot.className = 'device-badge-dot';
  dot.setAttribute('aria-hidden', 'true');
  badge.append(dot, createOsSvg(device.os));

  const primaryLabel = device.os === 'linux' && device.distro
    ? device.distro
    : (OS_META[device.os]?.label || 'Device');
  const archLabel = formatArchLabel(device.os, device.arch);
  const browserMeta = device.browser ? BROWSER_META[device.browser] : null;

  const text = document.createElement('span');
  text.className = 'device-badge-text';
  if (compact) {
    text.textContent = archLabel ? `${primaryLabel} · ${archLabel}` : primaryLabel;
  } else {
    const parts = [primaryLabel];
    if (archLabel) parts.push(archLabel);
    if (device.manufacturer || device.model) {
      const hw = [device.manufacturer, device.model]
        .filter((v, idx, arr) => v && (idx === 0 || !v.toLowerCase().startsWith((arr[0] || '').toLowerCase())))
        .join(' ');
      if (hw) parts.push(hw);
    }
    text.textContent = parts.join(' · ');
  }
  badge.append(text);

  if (browserMeta) {
    const bWrap = document.createElement('span');
    bWrap.className = 'device-badge-browser';
    bWrap.style.setProperty('--browser-dot', browserMeta.color);
    const bDot = document.createElement('span');
    bDot.className = 'device-badge-bdot';
    bDot.setAttribute('aria-hidden', 'true');
    const bText = document.createElement('span');
    bText.textContent = browserMeta.label;
    bWrap.append(bDot, bText);
    badge.append(bWrap);
  }

  return badge;
}

export async function syncDeviceToServer() {
  const payload = await buildOutgoingDevicePayload();
  try {
    await request('/api/session', {});
    await request('/api/device', { device: payload });
  } catch {
    // Offline or static preview still keeps local preference.
  }
  const publicBadge = await buildPublicDeviceBadge();
  globalThis.dispatchEvent(new CustomEvent('lcpc:device-change', { detail: { device: publicBadge } }));
  return publicBadge;
}

function makeElement(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export async function renderDevicePrivacyForm(container, { onSaved } = {}) {
  if (!container) return;
  const detected = await detectRawDevice();
  const prefs = readDevicePrefs();

  container.replaceChildren();
  const form = makeElement('form', undefined, 'device-privacy-form');

  const previewRow = makeElement('div', undefined, 'device-privacy-preview');
  const previewLabel = makeElement('span', t('Live preview'), 'device-privacy-preview-label');
  const previewSlot = makeElement('span');
  previewRow.append(previewLabel, previewSlot);

  const visibleCheck = document.createElement('input');
  visibleCheck.type = 'checkbox';
  visibleCheck.checked = prefs.visible;
  const visibleRow = makeElement('label', undefined, 'device-privacy-check');
  visibleRow.append(visibleCheck, makeElement('span', t('Show my OS & device indicator (optional — works as guest or signed in)')));

  const browserCheck = document.createElement('input');
  browserCheck.type = 'checkbox';
  browserCheck.checked = prefs.showBrowser;
  const browserRow = makeElement('label', undefined, 'device-privacy-check');
  browserRow.append(browserCheck, makeElement('span', `${t('Show browser / app')} (${BROWSER_META[detected.browser]?.label || 'Browser'})`));

  const chipCheck = document.createElement('input');
  chipCheck.type = 'checkbox';
  chipCheck.checked = prefs.showChip;
  const chipHint = detected.os === 'linux'
    ? (detected.distro || 'Linux distro & arch')
    : (formatArchLabel(detected.os, detected.arch) || 'x64 / ARM64');
  const chipRow = makeElement('label', undefined, 'device-privacy-check');
  chipRow.append(chipCheck, makeElement('span', `${t('Show chip / architecture & Linux distro')} (${chipHint})`));

  const hwCheck = document.createElement('input');
  hwCheck.type = 'checkbox';
  hwCheck.checked = prefs.showHardware;
  const hwDetected = [detected.manufacturer, detected.model].filter(Boolean).join(' ') || t('optional');
  const hwRow = makeElement('label', undefined, 'device-privacy-check');
  hwRow.append(hwCheck, makeElement('span', `${t('Show device manufacturer & model')} (${hwDetected})`));

  const detailsWrap = makeElement('div', undefined, 'device-privacy-fields');

  const distroLabel = makeElement('label', undefined, 'device-privacy-field');
  distroLabel.append(makeElement('span', t('Linux distro (optional override)')));
  const distroSelect = document.createElement('select');
  distroSelect.add(new Option(detected.distro ? `${t('Auto-detected')}: ${detected.distro}` : t('Auto-detect'), ''));
  for (const name of LINUX_DISTRO_OPTIONS) {
    if (!name) continue;
    distroSelect.add(new Option(name, name));
  }
  distroSelect.value = LINUX_DISTRO_OPTIONS.includes(prefs.customDistro) ? prefs.customDistro : '';
  distroLabel.append(distroSelect);
  distroLabel.hidden = detected.os !== 'linux';

  const mfgLabel = makeElement('label', undefined, 'device-privacy-field');
  mfgLabel.append(makeElement('span', t('Manufacturer (optional)')));
  const mfgInput = document.createElement('input');
  mfgInput.type = 'text';
  mfgInput.maxLength = 32;
  mfgInput.placeholder = detected.manufacturer || 'Apple, Lenovo, Samsung, Framework…';
  mfgInput.value = prefs.customManufacturer;
  mfgLabel.append(mfgInput);

  const modelLabel = makeElement('label', undefined, 'device-privacy-field');
  modelLabel.append(makeElement('span', t('Device model (optional)')));
  const modelInput = document.createElement('input');
  modelInput.type = 'text';
  modelInput.maxLength = 48;
  modelInput.placeholder = detected.model || 'MacBook Pro M4, ThinkPad X1, Pixel 9…';
  modelInput.value = prefs.customModel;
  modelLabel.append(modelInput);

  detailsWrap.append(distroLabel, mfgLabel, modelLabel);

  const statusLine = makeElement('p', '', 'device-privacy-status');
  statusLine.setAttribute('role', 'status');

  function currentDraft() {
    return normalizePrefs({
      visible: visibleCheck.checked,
      showBrowser: browserCheck.checked,
      showChip: chipCheck.checked,
      showHardware: hwCheck.checked,
      customDistro: distroSelect.value,
      customManufacturer: mfgInput.value,
      customModel: modelInput.value,
    });
  }

  function updatePreview() {
    const draft = currentDraft();
    const disabled = !draft.visible;
    browserCheck.disabled = disabled;
    chipCheck.disabled = disabled;
    hwCheck.disabled = disabled;
    distroSelect.disabled = disabled || !draft.showChip;
    mfgInput.disabled = disabled || !draft.showHardware;
    modelInput.disabled = disabled || !draft.showHardware;

    previewSlot.replaceChildren();
    if (!draft.visible) {
      previewSlot.append(makeElement('span', t('Hidden from other people'), 'device-badge is-hidden-note'));
      return;
    }
    const sample = { os: detected.os };
    if (draft.showChip && detected.arch) sample.arch = detected.arch;
    if (draft.showBrowser && detected.browser) sample.browser = detected.browser;
    if (draft.showChip && detected.os === 'linux') {
      const distro = draft.customDistro || detected.distro;
      if (distro) sample.distro = distro;
    }
    if (draft.showHardware) {
      const mfg = draft.customManufacturer || detected.manufacturer;
      const mod = draft.customModel || detected.model;
      if (mfg) sample.manufacturer = mfg;
      if (mod) sample.model = mod;
    }
    const node = createDeviceBadge(sample);
    if (node) previewSlot.append(node);
  }

  async function persist() {
    saveDevicePrefs(currentDraft());
    updatePreview();
    statusLine.textContent = t('Saving…');
    const badge = await syncDeviceToServer();
    statusLine.textContent = badge ? t('Device indicator updated.') : t('Device indicator hidden.');
    onSaved?.(badge);
  }

  for (const input of [visibleCheck, browserCheck, chipCheck, hwCheck, distroSelect]) {
    input.addEventListener('change', () => { persist().catch(() => {}); });
  }

  const actions = makeElement('div', undefined, 'tool-actions');
  const saveBtn = makeElement('button', t('Save device settings'), 'primary');
  saveBtn.type = 'submit';
  actions.append(saveBtn);

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    persist().catch(() => {});
  });

  form.append(previewRow, visibleRow, browserRow, chipRow, hwRow, detailsWrap, actions, statusLine);
  container.append(form);
  updatePreview();
}

let headerMounted = false;

export function mountHeaderDeviceIndicator(host) {
  if (!host || headerMounted) return;
  headerMounted = true;

  const button = makeElement('button', undefined, 'header-device-pill');
  button.type = 'button';
  button.title = t('Your OS & device indicator (click to change privacy settings)');

  const dialog = makeElement('dialog', undefined, 'device-privacy-dialog');
  const head = makeElement('div', undefined, 'device-privacy-head');
  head.append(makeElement('h2', t('Device & OS indicator')));
  const closeBtn = makeElement('button', t('Close'), 'tool-button');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => dialog.close());
  head.append(closeBtn);
  const body = makeElement('div', undefined, 'device-privacy-body');
  dialog.append(head, body);
  document.body.append(dialog);

  async function refreshPill(explicitBadge) {
    const badge = explicitBadge === undefined ? await buildPublicDeviceBadge() : explicitBadge;
    button.replaceChildren();
    if (badge) {
      const node = createDeviceBadge(badge, { compact: true });
      if (node) button.append(node);
    } else {
      const hiddenDot = makeElement('span', undefined, 'device-badge-dot is-muted');
      hiddenDot.setAttribute('aria-hidden', 'true');
      button.append(hiddenDot, makeElement('span', t('Device hidden'), 'device-badge-text'));
    }
  }

  button.addEventListener('click', () => {
    renderDevicePrivacyForm(body, {
      onSaved: (badge) => { refreshPill(badge).catch(() => {}); },
    }).then(() => {
      if (!dialog.open) dialog.showModal();
    }).catch(() => {});
  });

  globalThis.addEventListener('lcpc:device-change', (event) => {
    refreshPill(event.detail?.device ?? null).catch(() => {});
  });

  host.prepend(button);
  refreshPill().catch(() => {});
}
