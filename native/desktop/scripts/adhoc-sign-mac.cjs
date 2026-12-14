'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

// Keep only the locales supported by Learn Create Play Chat (strips ~45 unused Chromium locale packs).
const KEEP_LOCALES = new Set([
  'en', 'en-us', 'en-gb', 'en_gb', 'base',
  'ar', 'es', 'es-419', 'fr', 'hi',
  'pt', 'pt-br', 'pt-pt', 'pt_br', 'pt_pt',
  'zh', 'zh-cn', 'zh-tw', 'zh_cn', 'zh_tw', 'zh-hans', 'zh-hant',
]);

function pruneLocalesDir(localesDir) {
  if (!fs.existsSync(localesDir)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(localesDir)) {
    if (!entry.endsWith('.pak')) continue;
    const key = entry.slice(0, -4).toLowerCase();
    if (!KEEP_LOCALES.has(key)) {
      fs.rmSync(path.join(localesDir, entry), { force: true });
      removed += 1;
    }
  }
  return removed;
}

function pruneMacLproj(resourcesDir) {
  if (!fs.existsSync(resourcesDir)) return 0;
  let removed = 0;
  for (const entry of fs.readdirSync(resourcesDir)) {
    if (!entry.endsWith('.lproj')) continue;
    const key = entry.slice(0, -6).toLowerCase();
    if (!KEEP_LOCALES.has(key)) {
      fs.rmSync(path.join(resourcesDir, entry), { recursive: true, force: true });
      removed += 1;
    }
  }
  return removed;
}

module.exports = async function optimizeAndSign(context) {
  const { electronPlatformName, appOutDir, packager } = context;

  // Strip 11 MB LICENSES.chromium.html and unused Chromium locale packs across all desktop platforms.
  const chromiumLicenses = path.join(appOutDir, 'LICENSES.chromium.html');
  if (fs.existsSync(chromiumLicenses)) {
    fs.rmSync(chromiumLicenses, { force: true });
  }

  if (electronPlatformName === 'darwin') {
    const appName = `${packager.appInfo.productFilename}.app`;
    const appPath = path.join(appOutDir, appName);
    const frameworkResources = path.join(
      appPath,
      'Contents',
      'Frameworks',
      'Electron Framework.framework',
      'Versions',
      'A',
      'Resources',
    );
    const removedApp = pruneMacLproj(path.join(appPath, 'Contents', 'Resources'));
    const removedFw = pruneMacLproj(frameworkResources);
    console.log(`Pruned ${removedApp + removedFw} unused macOS locale bundles.`);

    const identifier = packager.config.appId || 'app.learncreateplaychat.app';
    console.log(`Ad-hoc signing macOS bundle: ${appPath} (${identifier})`);
    execFileSync('/usr/bin/xattr', ['-cr', appPath], { stdio: 'inherit' });
    execFileSync(
      '/usr/bin/codesign',
      ['--force', '--deep', '--sign', '-', '--identifier', identifier, appPath],
      { stdio: 'inherit' },
    );
    execFileSync(
      '/usr/bin/codesign',
      ['--verify', '--deep', '--strict', '--verbose=2', appPath],
      { stdio: 'inherit' },
    );
    return;
  }

  const removedPaks = pruneLocalesDir(path.join(appOutDir, 'locales'));
  console.log(`Pruned ${removedPaks} unused Chromium locale packs in ${appOutDir}.`);
};
