'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { app, dialog, shell } = require('electron');
const { autoUpdater } = require('electron-updater');
const {
  archKey,
  compareSemver,
  detectLinuxPackageKind,
  isSafeUpdateFilename,
  isTrustedDownloadUrl,
  pickAutoInstallAsset,
  pickSiteDownloadAsset,
  platformKey,
  resolveMacAppBundlePath,
} = require('./updater-helpers.cjs');

const execFileAsync = promisify(execFile);
const CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

const MAC_BUNDLE_SWAP_SCRIPT = [
  'PID="$1"',
  'TARGET="$2"',
  'SOURCE="$3"',
  'WORKDIR="$4"',
  'COUNT=0',
  'while kill -0 "$PID" 2>/dev/null && [ "$COUNT" -lt 150 ]; do sleep 0.2; COUNT=$((COUNT + 1)); done',
  'BACKUP="${TARGET}.lcpc-backup"',
  'rm -rf "$BACKUP"',
  'if mv "$TARGET" "$BACKUP" && mv "$SOURCE" "$TARGET"; then',
  '  rm -rf "$BACKUP" "$WORKDIR"',
  '  /usr/bin/xattr -dr com.apple.quarantine "$TARGET" 2>/dev/null || true',
  '  /usr/bin/open -n "$TARGET"',
  'else',
  '  [ -d "$BACKUP" ] && [ ! -d "$TARGET" ] && mv "$BACKUP" "$TARGET"',
  '  rm -rf "$WORKDIR"',
  '  exit 1',
  'fi',
].join('\n');

function supportsElectronAutoUpdater() {
  if (!app.isPackaged) return false;
  if (process.platform === 'win32') return true;
  if (process.platform === 'linux') return Boolean(process.env.APPIMAGE);
  return false;
}

async function downloadVerifiedAsset(downloadUrl, asset, siteOrigin, onProgress) {
  if (!isTrustedDownloadUrl(downloadUrl, siteOrigin)) {
    throw new Error('Untrusted update download URL');
  }
  const safeName = isSafeUpdateFilename(asset?.name) ? asset.name : 'LearnCreatePlayChat-update.bin';
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'lcpc-update-'));
  const targetPath = path.join(workDir, safeName);

  const response = await fetch(downloadUrl, {
    headers: { Accept: 'application/octet-stream' },
    redirect: 'follow',
  });
  if (!response.ok || !response.body) {
    throw new Error(`Update download failed (${response.status})`);
  }
  if (!isTrustedDownloadUrl(response.url, siteOrigin)) {
    throw new Error('Update download redirected to an untrusted host');
  }

  const totalBytes = Number(response.headers.get('content-length')) || Number(asset?.size) || 0;
  let downloadedBytes = 0;
  let lastPercent = -1;
  const hash = crypto.createHash('sha256');
  const writer = fs.createWriteStream(targetPath, { mode: 0o700 });
  const reader = response.body.getReader();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      hash.update(chunk);
      downloadedBytes += chunk.length;
      if (!writer.write(chunk)) {
        await new Promise((resolve, reject) => {
          writer.once('drain', resolve);
          writer.once('error', reject);
        });
      }
      if (totalBytes > 0) {
        const percent = Math.min(100, Math.round((downloadedBytes / totalBytes) * 100));
        if (percent !== lastPercent) {
          lastPercent = percent;
          onProgress?.(percent);
        }
      }
    }
    await new Promise((resolve, reject) => {
      writer.on('finish', resolve);
      writer.on('error', reject);
      writer.end();
    });
  } catch (error) {
    writer.destroy();
    await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }

  if (asset?.sha256) {
    const actual = hash.digest('hex').toLowerCase();
    if (actual !== String(asset.sha256).trim().toLowerCase()) {
      await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
      throw new Error('Update SHA-256 verification failed');
    }
  }

  return { workDir, filePath: targetPath };
}

async function installMacUpdate(filePath, workDir) {
  if (!filePath.toLowerCase().endsWith('.zip')) {
    await shell.openPath(filePath);
    return false;
  }

  const currentBundle = resolveMacAppBundlePath(process.execPath);
  if (!currentBundle || !app.isPackaged) {
    await shell.openPath(filePath);
    return false;
  }

  const extractDir = path.join(workDir, 'extracted');
  await fs.promises.mkdir(extractDir, { recursive: true });
  await execFileAsync('/usr/bin/ditto', ['-xk', filePath, extractDir], { timeout: 120_000 });

  const entries = await fs.promises.readdir(extractDir);
  const appEntry = entries.find((name) => name.endsWith('.app'));
  if (!appEntry) {
    throw new Error('Updated macOS app bundle was not found in archive');
  }
  const newBundle = path.join(extractDir, appEntry);

  await execFileAsync('/usr/bin/codesign', ['--verify', '--deep', '--strict', newBundle], { timeout: 30_000 });

  const targetDir = path.dirname(currentBundle);
  let targetBundle = currentBundle;
  try {
    await fs.promises.access(targetDir, fs.constants.W_OK);
  } catch {
    const userAppsDir = path.join(os.homedir(), 'Applications');
    await fs.promises.mkdir(userAppsDir, { recursive: true });
    targetBundle = path.join(userAppsDir, path.basename(currentBundle));
  }

  const child = spawn(
    '/bin/sh',
    ['-c', MAC_BUNDLE_SWAP_SCRIPT, 'lcpc-updater', String(process.pid), targetBundle, newBundle, workDir],
    { detached: true, stdio: 'ignore' },
  );
  child.unref();
  app.quit();
  return true;
}

function resolveLinuxInstallerCommand(kind, filePath) {
  if (kind === 'flatpak') {
    if (process.env.FLATPAK_ID) {
      return { cmd: 'flatpak-spawn', args: ['--host', 'flatpak', 'install', '--user', '-y', '--reinstall', filePath] };
    }
    return { cmd: 'flatpak', args: ['install', '--user', '-y', '--reinstall', filePath] };
  }
  if (kind === 'snap') {
    return { cmd: 'pkexec', args: ['snap', 'install', '--dangerous', filePath] };
  }
  if (kind === 'deb') {
    return { cmd: 'pkexec', args: ['apt-get', 'install', '-y', filePath] };
  }
  if (kind === 'rpm') {
    if (fs.existsSync('/usr/bin/dnf')) return { cmd: 'pkexec', args: ['dnf', 'install', '-y', filePath] };
    if (fs.existsSync('/usr/bin/zypper')) return { cmd: 'pkexec', args: ['zypper', '--non-interactive', 'install', filePath] };
    return { cmd: 'pkexec', args: ['rpm', '-Uvh', filePath] };
  }
  if (kind === 'arch') {
    return { cmd: 'pkexec', args: ['pacman', '-U', '--noconfirm', filePath] };
  }
  return null;
}

async function installLinuxPackage(kind, filePath, workDir) {
  const command = resolveLinuxInstallerCommand(kind, filePath);
  if (!command) {
    await shell.openPath(filePath);
    return false;
  }
  await execFileAsync(command.cmd, command.args, { timeout: 300_000 });
  await fs.promises.rm(workDir, { recursive: true, force: true }).catch(() => {});
  app.relaunch();
  app.exit(0);
  return true;
}

async function installWindowsFallback(filePath) {
  const child = spawn(filePath, ['/S'], { detached: true, stdio: 'ignore' });
  child.unref();
  app.quit();
  return true;
}

function createUpdater({ siteUrl, downloadsApiPath, sendStatus, getWindow }) {
  const siteOrigin = new URL(siteUrl).origin;
  let checking = false;
  let manualCheck = false;
  let timer = null;

  const notify = (state, details = {}) => {
    sendStatus?.({ state, version: app.getVersion(), ...details });
  };

  async function downloadAndInstallFromSite(release, asset, downloadUrl) {
    notify('downloading', { latestVersion: release.version, percent: 0 });
    const { workDir, filePath } = await downloadVerifiedAsset(
      downloadUrl,
      asset,
      siteOrigin,
      (percent) => notify('downloading', { latestVersion: release.version, percent }),
    );
    notify('installing', { latestVersion: release.version });

    if (process.platform === 'darwin') {
      await installMacUpdate(filePath, workDir);
      return;
    }
    if (process.platform === 'win32') {
      await installWindowsFallback(filePath);
      return;
    }
    if (process.platform === 'linux') {
      const linuxKind = asset?.kind || detectLinuxPackageKind(process.env);
      await installLinuxPackage(linuxKind, filePath, workDir);
      return;
    }
    await shell.openPath(filePath);
  }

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

    const asset = pickAutoInstallAsset(release) || pickSiteDownloadAsset(release);
    const downloadUrl = asset?.downloadUrl
      ? new URL(asset.downloadUrl, siteUrl).toString()
      : new URL('/downloads.html', siteUrl).toString();

    notify('available', {
      latestVersion: release.version,
      downloadUrl,
    });

    if (!asset?.downloadUrl || !app.isPackaged) {
      const fallbackResult = await dialog.showMessageBox(getWindow?.() || undefined, {
        type: 'info',
        title: 'Update Available',
        message: `Learn Create Play Chat v${release.version} is available.`,
        detail: `You are running v${app.getVersion()}. Open the main site downloads page for ${platformKey()} (${archKey()}).`,
        buttons: ['Open Downloads', 'Later'],
        defaultId: 0,
        cancelId: 1,
      });
      if (fallbackResult.response === 0) {
        await shell.openExternal(downloadUrl);
      }
      return;
    }

    const result = await dialog.showMessageBox(getWindow?.() || undefined, {
      type: 'info',
      title: 'Update Available',
      message: `Learn Create Play Chat v${release.version} is ready to install.`,
      detail: `You are running v${app.getVersion()}. The app will download, verify SHA-256, install the update, and relaunch automatically.`,
      buttons: ['Install & Restart', 'Later'],
      defaultId: 0,
      cancelId: 1,
    });
    if (result.response !== 0) return;

    try {
      await downloadAndInstallFromSite(release, asset, downloadUrl);
    } catch (installError) {
      notify('error', { message: installError?.message || 'Automatic install failed.' });
      const fallback = await dialog.showMessageBox(getWindow?.() || undefined, {
        type: 'warning',
        title: 'Automatic Install Could Not Complete',
        message: `Could not finish installing v${release.version} automatically.`,
        detail: `${installError?.message || 'Install error.'} You can still open the installer directly.`,
        buttons: ['Download Manually', 'Cancel'],
        defaultId: 0,
        cancelId: 1,
      });
      if (fallback.response === 0) {
        await shell.openExternal(downloadUrl);
      }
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
        message: `Learn Create Play Chat v${info?.version || ''} has been downloaded and verified.`,
        detail: 'Restart now to install silently and relaunch automatically, or it will install when you quit.',
        buttons: ['Install & Restart', 'Later'],
        defaultId: 0,
        cancelId: 1,
      }).then((result) => {
        if (result.response === 0) {
          autoUpdater.quitAndInstall(true, true);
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
      if (supportsElectronAutoUpdater()) {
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
    if (supportsElectronAutoUpdater()) {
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
  pickAutoInstallAsset,
  pickSiteDownloadAsset,
};
