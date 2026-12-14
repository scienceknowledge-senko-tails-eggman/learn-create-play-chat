'use strict';

const { app, dialog, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const {
  archKey,
  compareSemver,
  pickSiteDownloadAsset,
  platformKey,
} = require('./updater-helpers.cjs');

const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

function supportsNativeAutoInstall() {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') return true;
  if (process.platform === 'linux') return Boolean(process.env.APPIMAGE);
  return false;
}

function createUpdater({ siteUrl, downloadsApiPath, sendStatus, getWindow }) {
  let checking = false;
  let manualCheck = false;
  let timer = null;

  const notify = (state, details = {}) => {
    sendStatus?.({ state, version: app.getVersion(), ...details });
  };

  async function checkViaSiteApi(isManual) {
    const endpoint = new URL(downloadsApiPath || '/downloads/latest', siteUrl).toString();
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Release check failed (${response.status})`);
    }
    const release = await response.json();
    if (!release?.version || compareSemver(release.version, app.getVersion()) <= 0) {
      notify('up-to-date', { latestVersion: release?.version || app.getVersion() });
      if (isManual) {
        await dialog.showMessageBox(getWindow?.() || undefined, {
          type: 'info',
          title: 'Learn Create Play Chat',
          message: `You are up to date (v${app.getVersion()}).`,
          detail: 'The app stays synced with the main site automatically.',
        });
      }
      return;
    }

    const asset = pickSiteDownloadAsset(release);
    const downloadUrl = asset?.downloadUrl
      ? new URL(asset.downloadUrl, siteUrl).toString()
      : new URL('/downloads.html', siteUrl).toString();

    notify('available', {
      latestVersion: release.version,
      downloadUrl,
    });

    const result = await dialog.showMessageBox(getWindow?.() || undefined, {
      type: 'info',
      title: 'Update Available',
      message: `Learn Create Play Chat v${release.version} is available.`,
      detail: `You are running v${app.getVersion()}. Download the updated ${platformKey()} (${archKey()}) installer directly from the main site.`,
      buttons: ['Download Update', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (result.response === 0) {
      await shell.openExternal(downloadUrl);
    }
  }

  function setupElectronUpdater() {
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;

    autoUpdater.on('checking-for-update', () => {
      notify('checking');
    });

    autoUpdater.on('update-available', (info) => {
      notify('downloading', { latestVersion: info?.version });
    });

    autoUpdater.on('download-progress', (progress) => {
      notify('downloading', { percent: Math.round(progress?.percent || 0) });
    });

    autoUpdater.on('update-not-available', (info) => {
      notify('up-to-date', { latestVersion: info?.version || app.getVersion() });
      if (manualCheck) {
        manualCheck = false;
        dialog.showMessageBox(getWindow?.() || undefined, {
          type: 'info',
          title: 'Learn Create Play Chat',
          message: `You are up to date (v${app.getVersion()}).`,
          detail: 'Your app stays synced with the main site automatically.',
        }).catch(() => {});
      }
    });

    autoUpdater.on('update-downloaded', (info) => {
      notify('ready', { latestVersion: info?.version });
      manualCheck = false;
      dialog.showMessageBox(getWindow?.() || undefined, {
        type: 'info',
        title: 'Update Ready to Install',
        message: `Learn Create Play Chat v${info?.version || ''} has been downloaded.`,
        detail: 'Restart the app now to finish updating, or it will install automatically when you quit.',
        buttons: ['Restart & Update', 'Later'],
        defaultId: 0,
        cancelId: 1,
      }).then((result) => {
        if (result.response === 0) {
          autoUpdater.quitAndInstall(false, true);
        }
      }).catch(() => {});
    });

    autoUpdater.on('error', async (error) => {
      const wasManual = manualCheck;
      manualCheck = false;
      try {
        await checkViaSiteApi(wasManual);
      } catch {
        notify('error', { message: error?.message || 'Could not check for updates.' });
        if (wasManual) {
          dialog.showMessageBox(getWindow?.() || undefined, {
            type: 'warning',
            title: 'Update Check Failed',
            message: 'Could not check for updates right now.',
            detail: 'Check your internet connection and try again.',
          }).catch(() => {});
        }
      }
    });
  }

  async function checkForUpdates(isManual = false) {
    if (checking) return;
    checking = true;
    manualCheck = isManual;
    notify('checking');
    try {
      if (supportsNativeAutoInstall()) {
        await autoUpdater.checkForUpdates();
      } else {
        await checkViaSiteApi(isManual);
      }
    } catch (error) {
      notify('error', { message: error?.message || 'Update check failed.' });
      if (isManual) {
        await dialog.showMessageBox(getWindow?.() || undefined, {
          type: 'warning',
          title: 'Update Check Failed',
          message: 'Could not check for updates right now.',
          detail: 'Check your internet connection and try again.',
        });
      }
    } finally {
      checking = false;
    }
  }

  function start() {
    if (supportsNativeAutoInstall()) {
      setupElectronUpdater();
    }
    setTimeout(() => {
      checkForUpdates(false).catch(() => {});
    }, 6000);
    timer = setInterval(() => {
      checkForUpdates(false).catch(() => {});
    }, CHECK_INTERVAL_MS);
  }

  function stop() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    start,
    stop,
    checkForUpdates,
  };
}

module.exports = {
  compareSemver,
  createUpdater,
  pickSiteDownloadAsset,
};
