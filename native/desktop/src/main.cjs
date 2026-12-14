'use strict';

const fs = require('node:fs');
const path = require('node:path');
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
    name: 'Learn Create Play Chat',
    siteUrl: 'https://learn-create-play-chat.vercel.app',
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
  process.env.LCPC_SITE_URL || config.siteUrl || 'https://learn-create-play-chat.vercel.app',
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

process.env.LCPC_APP_VERSION = app.getVersion();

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
          callback({ video: sources[0], audio: 'loopback' });
        } else {
          callback({});
        }
      } catch {
        callback({});
      }
    });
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
          label: 'Check for Updates…',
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
      label: 'File',
      submenu: [
        {
          label: 'Home',
          accelerator: 'CmdOrCtrl+Shift+H',
          click: () => mainWindow?.loadURL(SITE_URL),
        },
        {
          label: 'Downloads & Native Apps',
          click: () => mainWindow?.loadURL(`${SITE_URL}/downloads.html`),
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { type: 'separator' },
        {
          label: 'Back',
          accelerator: isMac ? 'Cmd+[' : 'Alt+Left',
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoBack()) {
              mainWindow.webContents.navigationHistory.goBack();
            }
          },
        },
        {
          label: 'Forward',
          accelerator: isMac ? 'Cmd+]' : 'Alt+Right',
          click: () => {
            if (mainWindow?.webContents.navigationHistory.canGoForward()) {
              mainWindow.webContents.navigationHistory.goForward();
            }
          },
        },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'Check for Updates…',
          click: () => updater?.checkForUpdates(true),
        },
        {
          label: 'Open Main Site in Browser',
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
    title: config.name || 'Learn Create Play Chat',
    backgroundColor: '#f8f6fc',
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      session: appSession,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  const baseUa = mainWindow.webContents.getUserAgent();
  mainWindow.webContents.setUserAgent(`${baseUa} LearnCreatePlayChatNative/${app.getVersion()}`);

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

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isAllowedInAppUrl(url)) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) {
        shell.openExternal(url).catch(() => {});
      }
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, _desc, _url, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    mainWindow.loadFile(path.join(__dirname, 'offline.html')).catch(() => {});
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.loadURL(SITE_URL).catch(() => {
    mainWindow?.loadFile(path.join(__dirname, 'offline.html')).catch(() => {});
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
