'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  app,
  BrowserWindow,
  Menu,
  desktopCapturer,
  ipcMain,
  session,
  shell,
} = require('electron');
const { createUpdater } = require('./updater.cjs');
const { togglePip } = require('./pip.cjs');
const { loadTranslations, offlineWords, t } = require('./translations.cjs');

// Keep existing desktop sessions and settings when the product name changes.
const previousProfile = path.join(app.getPath('appData'), 'Learn Create Play Chat');
if (fs.existsSync(previousProfile)) {
  app.setPath('userData', previousProfile);
  app.setPath('sessionData', previousProfile);
}

function loadConfig() {
  const candidates = [
    path.join(process.resourcesPath || '', 'app-config.json'),
    path.resolve(__dirname, '..', '..', 'app-config.json'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return JSON.parse(fs.readFileSync(candidate, 'utf8'));
      }
    } catch {
      // Try next fallback location.
    }
  }
  return {
    name: 'Life in Play',
    siteUrl: 'https://life-in-play.vercel.app',
    downloadsApiPath: '/downloads/latest',
  };
}

function stripTrailingSlashes(value) {
  let result = String(value || '');
  while (result.endsWith('/')) result = result.slice(0, -1);
  return result;
}

const config = loadConfig();
const SITE_URL = stripTrailingSlashes(
  process.env.LCPC_SITE_URL || config.siteUrl || 'https://life-in-play.vercel.app',
);
const SITE_ORIGIN = new URL(SITE_URL).origin;
const TRUSTED_AUTH_HOSTS = new Set(['github.com', 'api.github.com']);
const ALLOWED_PERMISSIONS = new Set([
  'media',
  'mediaKeySystem',
  'display-capture',
  'notifications',
  'clipboard-sanitized-write',
  'fullscreen',
  'pointerLock',
]);

const PLACEHOLDER_DMI = /^(to be filled|default string|system product|system manufacturer|not specified|unknown|none|invalid|o\.?e\.?m\.?)/i;

function simplifyVendor(raw) {
  const vendor = String(raw || '').replaceAll(/[\x00-\x1f\x7f<>]/g, '').trim();
  if (!vendor || PLACEHOLDER_DMI.test(vendor)) return '';
  if (/asustek|asus/i.test(vendor)) return 'ASUS';
  if (/^dell/i.test(vendor)) return 'Dell';
  if (/hewlett|^hp\b/i.test(vendor)) return 'HP';
  if (/lenovo/i.test(vendor)) return 'Lenovo';
  if (/micro-star|^msi\b/i.test(vendor)) return 'MSI';
  if (/^acer/i.test(vendor)) return 'Acer';
  if (/microsoft/i.test(vendor)) return 'Microsoft';
  if (/gigabyte/i.test(vendor)) return 'Gigabyte';
  if (/framework/i.test(vendor)) return 'Framework';
  if (/system76/i.test(vendor)) return 'System76';
  if (/valve/i.test(vendor)) return 'Valve';
  if (/raspberry\s*pi/i.test(vendor)) return 'Raspberry Pi';
  if (/apple/i.test(vendor)) return 'Apple';
  if (/razer/i.test(vendor)) return 'Razer';
  if (/samsung/i.test(vendor)) return 'Samsung';
  if (/lg\s*elec/i.test(vendor)) return 'LG';
  return vendor.replaceAll(/\b(inc\.?|corp\.?|corporation|ltd\.?|co\.?,?\s*ltd\.?)\b/gi, '').trim().slice(0, 24);
}

function stripParentheticals(text) {
  let out = '';
  let depth = 0;
  for (const letter of text) {
    if (letter === '(') depth += 1;
    else if (letter === ')' && depth > 0) depth -= 1;
    else if (depth === 0) out += letter;
  }
  return out.trim();
}

function simplifyModel(raw, vendor = '') {
  let model = String(raw || '').replaceAll(/[\x00-\x1f\x7f<>]/g, '').trim();
  if (!model || PLACEHOLDER_DMI.test(model)) return '';
  model = stripParentheticals(model);
  if (vendor && model.toLowerCase().startsWith(vendor.toLowerCase())) {
    model = model.slice(vendor.length).trim();
  }
  return model.split(/\s+/).slice(0, 3).join(' ').slice(0, 32);
}

function simplifyLinuxDistro(raw) {
  const distro = String(raw || '').replaceAll(/[\x00-\x1f\x7f<>]/g, '').trim();
  if (!distro) return '';
  const known = [
    [/ubuntu/i, 'Ubuntu'],
    [/fedora/i, 'Fedora'],
    [/arch/i, 'Arch Linux'],
    [/debian/i, 'Debian'],
    [/mint/i, 'Linux Mint'],
    [/manjaro/i, 'Manjaro'],
    [/opensuse|suse/i, 'openSUSE'],
    [/pop!_os|pop_os/i, 'Pop!_OS'],
    [/nixos/i, 'NixOS'],
    [/endeavouros/i, 'EndeavourOS'],
    [/cachyos/i, 'CachyOS'],
    [/bazzite/i, 'Bazzite'],
    [/steamos/i, 'SteamOS'],
    [/kali/i, 'Kali Linux'],
    [/alpine/i, 'Alpine Linux'],
    [/gentoo/i, 'Gentoo'],
  ];
  for (const [pattern, label] of known) {
    if (pattern.test(distro)) return label;
  }
  const parts = distro.split(' ').filter((part) => part && !/^\d/.test(part));
  return parts.join(' ').slice(0, 24);
}

function simplifyMacModel(raw) {
  const model = String(raw || '').trim();
  if (/^MacBookPro/i.test(model)) return 'MacBook Pro';
  if (/^MacBookAir/i.test(model)) return 'MacBook Air';
  if (/^MacBook/i.test(model)) return 'MacBook';
  if (/^Macmini/i.test(model)) return 'Mac mini';
  if (/^MacStudio/i.test(model)) return 'Mac Studio';
  if (/^iMac/i.test(model)) return 'iMac';
  if (/^MacPro/i.test(model)) return 'Mac Pro';
  return 'Mac';
}

function readTrimmedFile(filePath, maxLength = 48) {
  try {
    return fs.readFileSync(filePath, 'utf8').replaceAll(/[\x00-\x1f\x7f<>]/g, '').trim().slice(0, maxLength);
  } catch {
    return '';
  }
}

function detectLinuxDistro() {
  try {
    const text = fs.readFileSync('/etc/os-release', 'utf8');
    const name = /^NAME=(?:"([^"]+)"|([^\n]+))/m.exec(text);
    const pretty = /^PRETTY_NAME=(?:"([^"]+)"|([^\n]+))/m.exec(text);
    return simplifyLinuxDistro(name?.[1] || name?.[2] || pretty?.[1] || pretty?.[2] || '');
  } catch {
    return '';
  }
}

function readWinRegValue(name) {
  try {
    const regExe = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'reg.exe');
    const out = execFileSync(
      regExe,
      ['query', 'HKLM\\HARDWARE\\DESCRIPTION\\System\\BIOS', '/v', name],
      { encoding: 'utf8', timeout: 1500 },
    );
    const match = /REG_SZ\s+([^\r\n]+)/.exec(out);
    return match ? match[1].trim() : '';
  } catch {
    return '';
  }
}

function collectDeviceInfo() {
  const platform = process.platform;
  const arch = process.arch === 'arm64' ? 'arm64' : 'x64';
  if (platform === 'darwin') {
    let rawModel = '';
    try {
      rawModel = execFileSync('/usr/sbin/sysctl', ['-n', 'hw.model'], { encoding: 'utf8', timeout: 1500 }).trim();
    } catch {
      rawModel = '';
    }
    return {
      os: 'macos',
      arch: arch === 'arm64' ? 'apple-silicon' : 'intel',
      manufacturer: 'Apple',
      model: simplifyMacModel(rawModel),
    };
  }
  if (platform === 'linux') {
    const vendor = simplifyVendor(readTrimmedFile('/sys/class/dmi/id/sys_vendor', 48));
    const model = simplifyModel(readTrimmedFile('/sys/class/dmi/id/product_name', 64), vendor);
    return {
      os: 'linux',
      arch,
      distro: detectLinuxDistro(),
      manufacturer: vendor,
      model,
    };
  }
  if (platform === 'win32') {
    const vendor = simplifyVendor(readWinRegValue('SystemManufacturer'));
    const model = simplifyModel(readWinRegValue('SystemProductName'), vendor);
    return {
      os: 'windows',
      arch,
      manufacturer: vendor,
      model: model || (vendor ? '' : 'PC'),
    };
  }
  return { os: 'unknown', arch };
}

process.env.LCPC_APP_VERSION = app.getVersion();
process.env.LCPC_DEVICE_INFO = JSON.stringify(collectDeviceInfo());

let mainWindow = null;
let updater = null;

function isAllowedInAppUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.origin === SITE_ORIGIN) return true;
    if (parsed.protocol === 'https:' && TRUSTED_AUTH_HOSTS.has(parsed.hostname)) {
      return parsed.pathname.startsWith('/login')
        || parsed.pathname.startsWith('/sessions')
        || parsed.pathname.startsWith('/session');
    }
    return false;
  } catch {
    return false;
  }
}

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'mailto:';
  } catch {
    return false;
  }
}

function configureSessionPermissions(appSession) {
  appSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return requestingOrigin === SITE_ORIGIN && ALLOWED_PERMISSIONS.has(permission);
  });

  appSession.setPermissionRequestHandler((webContents, permission, callback) => {
    try {
      const origin = new URL(webContents.getURL()).origin;
      callback(origin === SITE_ORIGIN && ALLOWED_PERMISSIONS.has(permission));
    } catch {
      callback(false);
    }
  });

  if (typeof appSession.setDisplayMediaRequestHandler === 'function') {
    appSession.setDisplayMediaRequestHandler(async (request, callback) => {
      try {
        const origin = new URL(request.frame?.url || '').origin;
        if (origin !== SITE_ORIGIN) {
          callback({});
          return;
        }
        const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
        if (sources.length > 0) {
          // System audio capture ('loopback') only works on Windows; asking for it elsewhere fails the share.
          const stream = { video: sources[0] };
          if (process.platform === 'win32') stream.audio = 'loopback';
          callback(stream);
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    }, { useSystemPicker: true }); // macOS 15+: let the person choose the screen or window to share.
  }
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const template = [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        { role: 'about' },
        {
          label: t('Check for updates'),
          click: () => updater?.checkForUpdates(true),
        },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' },
      ],
    }] : []),
    {
      label: t('File'),
      submenu: [
        {
          label: t('Home'),
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => mainWindow?.loadURL(SITE_URL),
        },
        {
          label: t('Pip on Desktop'),
          click: () => togglePip(mainWindow, SITE_ORIGIN),
        },
        {
          label: t('Downloads and apps'),
          click: () => mainWindow?.loadURL(`${SITE_URL}/downloads.html`),
        },
        { type: 'separator' },
        isMac ? { role: 'close', label: t('Close') } : { role: 'quit', label: t('Quit') },
      ],
    },
    {
      label: t('Edit'),
      submenu: [
        { role: 'undo', label: t('Undo') },
        { role: 'redo', label: t('Redo') },
        { type: 'separator' },
        { role: 'cut', label: t('Cut') },
        { role: 'copy', label: t('Copy') },
        { role: 'paste', label: t('Paste') },
        { role: 'selectAll', label: t('Select all') },
      ],
    },
    {
      label: t('View'),
      submenu: [
        { role: 'reload', label: t('Reload') },
        { role: 'forceReload', label: t('Reload everything') },
        { type: 'separator' },
        {
          label: t('Back'),
          accelerator: isMac ? 'Cmd+[' : 'Alt+Left',
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoBack()) {
              mainWindow.webContents.navigationHistory.goBack();
            }
          },
        },
        {
          label: t('Forward'),
          accelerator: isMac ? 'Cmd+]' : 'Alt+Right',
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoForward()) {
              mainWindow.webContents.navigationHistory.goForward();
            }
          },
        },
        { type: 'separator' },
        { role: 'resetZoom', label: t('Actual size') },
        { role: 'zoomIn', label: t('Zoom in') },
        { role: 'zoomOut', label: t('Zoom out') },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('Full screen') },
      ],
    },
    {
      label: t('Help'),
      submenu: [
        {
          label: t('Check for updates'),
          click: () => updater?.checkForUpdates(true),
        },
        {
          label: t('Open the site in your browser'),
          click: () => shell.openExternal(SITE_URL),
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const appSession = session.fromPartition('persist:lcpc');
  configureSessionPermissions(appSession);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 420,
    minHeight: 560,
    title: config.name || 'Life in Play',
    backgroundColor: '#f8f6fc',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: appSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      backgroundThrottling: true,
      spellcheck: true,
    },
  });

  const baseUserAgent = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(`${baseUserAgent} LearnCreatePlayChatNative/${app.getVersion()}`);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedInAppUrl(url)) {
      mainWindow.loadURL(url).catch(() => {});
      return { action: 'deny' };
    }
    if (isSafeExternalUrl(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-attach-webview', (event) => {
    event.preventDefault();
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _description, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    mainWindow.loadFile(path.join(__dirname, 'offline.html'), { query: offlineWords() }).catch(() => {});
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(SITE_URL).catch(() => {
    mainWindow?.loadFile(path.join(__dirname, 'offline.html'), { query: offlineWords() }).catch(() => {});
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    loadTranslations(app.getPreferredSystemLanguages());
    updater = createUpdater({
      siteUrl: SITE_URL,
      downloadsApiPath: config.downloadsApiPath || '/downloads/latest',
      getWindow: () => mainWindow,
      sendStatus: (payload) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('lcpc:update-status', payload);
        }
      },
    });

    ipcMain.handle('lcpc:check-updates', async () => {
      await updater.checkForUpdates(true);
      return { ok: true };
    });

    ipcMain.handle('lcpc:retry-connection', async () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        await mainWindow.loadURL(SITE_URL);
      }
      return { ok: true };
    });

    buildMenu();
    createWindow();
    updater.start();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('before-quit', () => {
    updater?.stop();
  });
}
