'use strict';

const { execFileSync } = require('node:child_process');
const path = require('node:path');

module.exports = async function adhocSignMac(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const appName = `${context.packager.appInfo.productFilename}.app`;
  const appPath = path.join(context.appOutDir, appName);
  const identifier = context.packager.config.appId || 'app.learncreateplaychat.app';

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
};
