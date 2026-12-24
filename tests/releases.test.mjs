import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

import {
  buildAltStoreSource,
  buildIosOtaManifest,
  buildReleaseManifest,
  classifyAsset,
  isAllowedGitHubDownloadUrl,
  isSafeAssetName,
  parseChecksums,
} from '../api/_releases.mjs';

const require = createRequire(import.meta.url);
const {
  compareSemver,
  isSafeUpdateFilename,
  isTrustedDownloadUrl,
  pickAutoInstallAsset,
  pickSiteDownloadAsset,
  resolveMacAppBundlePath,
} = require('../native/desktop/src/updater-helpers.cjs');

const SAMPLE_RELEASE = {
  tag_name: 'v1.0.0',
  name: 'Learn Create Play Chat v1.0.0',
  published_at: '2026-12-14T10:00:00Z',
  body: 'Initial native release.',
  assets: [
    { name: 'LearnCreatePlayChat-windows-x64-setup.exe', size: 80_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-windows-x64-setup.exe' },
    { name: 'LearnCreatePlayChat-windows-arm64-setup.exe', size: 78_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-windows-arm64-setup.exe' },
    { name: 'LearnCreatePlayChat-macos-arm64.dmg', size: 95_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-macos-arm64.dmg' },
    { name: 'LearnCreatePlayChat-macos-arm64.zip', size: 92_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-macos-arm64.zip' },
    { name: 'LearnCreatePlayChat-macos-x64.dmg', size: 98_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-macos-x64.dmg' },
    { name: 'LearnCreatePlayChat-macos-x64.zip', size: 94_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-macos-x64.zip' },
    { name: 'LearnCreatePlayChat-linux-x86_64.AppImage', size: 92_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-x86_64.AppImage' },
    { name: 'LearnCreatePlayChat-linux-arm64.AppImage', size: 90_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-arm64.AppImage' },
    { name: 'LearnCreatePlayChat-linux-x86_64.flatpak', size: 94_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-x86_64.flatpak' },
    { name: 'LearnCreatePlayChat-linux-aarch64.flatpak', size: 91_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-aarch64.flatpak' },
    { name: 'LearnCreatePlayChat-linux-amd64.snap', size: 96_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-amd64.snap' },
    { name: 'LearnCreatePlayChat-linux-arm64.snap', size: 93_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-arm64.snap' },
    { name: 'LearnCreatePlayChat-linux-amd64.deb', size: 70_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-amd64.deb' },
    { name: 'LearnCreatePlayChat-linux-arm64.deb', size: 68_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-arm64.deb' },
    { name: 'LearnCreatePlayChat-linux-x86_64.rpm', size: 72_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-x86_64.rpm' },
    { name: 'LearnCreatePlayChat-linux-aarch64.rpm', size: 69_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-aarch64.rpm' },
    { name: 'LearnCreatePlayChat-linux-x86_64.pkg.tar.zst', size: 71_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-x86_64.pkg.tar.zst' },
    { name: 'LearnCreatePlayChat-linux-aarch64.pkg.tar.zst', size: 67_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-linux-aarch64.pkg.tar.zst' },
    { name: 'LearnCreatePlayChat-android-arm64.apk', size: 6_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-android-arm64.apk' },
    { name: 'LearnCreatePlayChat-android-x64.apk', size: 6_200_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-android-x64.apk' },
    { name: 'LearnCreatePlayChat-ios-arm64.ipa', size: 4_500_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-ios-arm64.ipa' },
    { name: 'LearnCreatePlayChat-ios-simulator-arm64.zip', size: 4_400_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-ios-simulator-arm64.zip' },
    { name: 'LearnCreatePlayChat-ios-simulator-x64.zip', size: 4_450_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/LearnCreatePlayChat-ios-simulator-x64.zip' },
    { name: 'latest.yml', size: 400, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/latest.yml' },
    { name: 'SHA256SUMS.txt', size: 1200, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.0/SHA256SUMS.txt' },
  ],
};

const SHORT_NAME_RELEASE = {
  tag_name: 'v1.0.2',
  name: 'Learn Create Play Chat v1.0.2',
  published_at: '2026-12-14T16:00:00Z',
  body: 'Compact filenames release.',
  assets: [
    { name: 'LCPC-win-x64.exe', size: 80_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-win-x64.exe' },
    { name: 'LCPC-win-arm64.exe', size: 78_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-win-arm64.exe' },
    { name: 'LCPC-mac-arm64.dmg', size: 95_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-mac-arm64.dmg' },
    { name: 'LCPC-mac-arm64.zip', size: 92_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-mac-arm64.zip' },
    { name: 'LCPC-mac-x64.dmg', size: 98_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-mac-x64.dmg' },
    { name: 'LCPC-mac-x64.zip', size: 94_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-mac-x64.zip' },
    { name: 'LCPC-linux-x64.AppImage', size: 92_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.AppImage' },
    { name: 'LCPC-linux-arm64.AppImage', size: 90_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.AppImage' },
    { name: 'LCPC-linux-x64.flatpak', size: 94_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.flatpak' },
    { name: 'LCPC-linux-arm64.flatpak', size: 91_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.flatpak' },
    { name: 'LCPC-linux-x64.snap', size: 96_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.snap' },
    { name: 'LCPC-linux-arm64.snap', size: 93_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.snap' },
    { name: 'LCPC-linux-x64.deb', size: 70_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.deb' },
    { name: 'LCPC-linux-arm64.deb', size: 68_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.deb' },
    { name: 'LCPC-linux-x64.rpm', size: 72_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.rpm' },
    { name: 'LCPC-linux-arm64.rpm', size: 69_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.rpm' },
    { name: 'LCPC-linux-x64.pkg.tar.zst', size: 71_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-x64.pkg.tar.zst' },
    { name: 'LCPC-linux-arm64.pkg.tar.zst', size: 67_000_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-linux-arm64.pkg.tar.zst' },
    { name: 'LCPC-android-arm64.apk', size: 700_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-android-arm64.apk' },
    { name: 'LCPC-android-x64.apk', size: 710_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-android-x64.apk' },
    { name: 'LCPC-ios-arm64.ipa', size: 1_500_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-ios-arm64.ipa' },
    { name: 'LCPC-ios-sim-arm64.zip', size: 1_400_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-ios-sim-arm64.zip' },
    { name: 'LCPC-ios-sim-x64.zip', size: 1_450_000, browser_download_url: 'https://github.com/org/repo/releases/download/v1.0.2/LCPC-ios-sim-x64.zip' },
  ],
};

test('short LCPC-* release filenames classify cleanly for all 5 platforms and architectures', () => {
  const manifest = buildReleaseManifest(SHORT_NAME_RELEASE);
  assert.equal(manifest.version, '1.0.2');
  assert.equal(manifest.platforms.windows.assets.length, 2);
  assert.equal(manifest.platforms.macos.assets.length, 4);
  assert.equal(manifest.platforms.linux.assets.length, 12);
  assert.equal(manifest.platforms.android.assets.length, 2);
  assert.equal(manifest.platforms.ios.assets.length, 3);
  assert.equal(manifest.platforms.macos.assets[0].shortLabel, 'Disk Image (.dmg)');
});

test('release manifest covers all 5 platforms with x64 and arm64 same-origin downloads', () => {
  const sum = 'a'.repeat(64);
  const checksums = parseChecksums(`${sum}  LearnCreatePlayChat-android-arm64.apk\n`);
  const manifest = buildReleaseManifest(SAMPLE_RELEASE, checksums);

  assert.equal(manifest.version, '1.0.0');
  for (const platform of ['windows', 'macos', 'linux', 'android', 'ios']) {
    const assets = manifest.platforms[platform].assets;
    const arches = new Set(assets.map((item) => item.arch));
    assert.ok(arches.has('x64'), `${platform} should include x64`);
    assert.ok(arches.has('arm64'), `${platform} should include arm64`);
    for (const asset of assets) {
      assert.ok(asset.downloadUrl.startsWith('/downloads/file/'), 'download URL must stay same-origin');
      const resolved = new URL(asset.downloadUrl, 'https://learn-create-play-chat.vercel.app');
      assert.equal(resolved.origin, 'https://learn-create-play-chat.vercel.app');
      assert.ok(resolved.pathname.startsWith('/downloads/file/'));
    }
  }

  const androidArm = manifest.platforms.android.assets.find((item) => item.arch === 'arm64');
  assert.equal(androidArm.sha256, sum);
  const linuxKinds = new Set(manifest.platforms.linux.assets.map((item) => item.kind));
  assert.deepEqual(
    [...linuxKinds].sort(),
    ['appimage', 'arch', 'deb', 'flatpak', 'rpm', 'snap'],
  );
  assert.equal(manifest.platforms.linux.assets.length, 12);
  assert.equal(classifyAsset({ name: 'latest.yml', size: 400 }), null);
});

test('AltStore source and iOS OTA manifest point directly to same-origin IPA download', () => {
  const manifest = buildReleaseManifest(SAMPLE_RELEASE);
  const source = buildAltStoreSource(manifest, 'https://learn-create-play-chat.vercel.app');
  assert.equal(source.apps[0].bundleIdentifier, 'app.learncreateplaychat.app');
  assert.equal(
    source.apps[0].versions[0].downloadURL,
    'https://learn-create-play-chat.vercel.app/downloads/file/LearnCreatePlayChat-ios-arm64.ipa',
  );
  assert.equal(manifest.otaManifestUrl, '/downloads/ios-manifest.plist');
  assert.equal(manifest.signedIpa, false);

  const plist = buildIosOtaManifest(manifest, 'https://learn-create-play-chat.vercel.app');
  assert.match(plist, /<string>app\.learncreateplaychat\.app<\/string>/);
  assert.match(plist, /LearnCreatePlayChat-ios-arm64\.ipa/);
  assert.match(plist, /<string>1\.0\.0<\/string>/);
});

test('asset filename and GitHub download URL guards block traversal and SSRF', () => {
  assert.equal(isSafeAssetName('LearnCreatePlayChat-windows-x64-setup.exe'), true);
  assert.equal(isSafeAssetName('../secret.txt'), false);
  assert.equal(isSafeAssetName('dir/file.exe'), false);
  assert.equal(isSafeAssetName(''), false);

  assert.equal(isAllowedGitHubDownloadUrl('https://github.com/a/b/releases/download/v1.0.0/file.exe'), true);
  assert.equal(isAllowedGitHubDownloadUrl('https://objects.githubusercontent.com/some/path'), true);
  assert.equal(isAllowedGitHubDownloadUrl('http://github.com/a/b'), false);
  assert.equal(isAllowedGitHubDownloadUrl('https://example.com/file.exe'), false);
});

test('desktop updater compares semver and picks matching site download', () => {
  assert.equal(compareSemver('1.2.0', '1.1.9'), 1);
  assert.equal(compareSemver('v1.0.0', '1.0.0'), 0);
  assert.equal(compareSemver('1.0.0', '2.0.0'), -1);

  const manifest = buildReleaseManifest(SAMPLE_RELEASE);
  const chosen = pickSiteDownloadAsset(manifest);
  assert.ok(chosen);
  assert.ok(chosen.downloadUrl.startsWith('/downloads/file/'));
  assert.equal(
    pickSiteDownloadAsset(manifest, 'linux', 'arm64', { FLATPAK_ID: 'app.learncreateplaychat.app' }).kind,
    'flatpak',
  );
  assert.equal(
    pickSiteDownloadAsset(manifest, 'linux', 'x64', { SNAP: '/snap/learn-create-play-chat/1' }).kind,
    'snap',
  );
  assert.equal(pickAutoInstallAsset(manifest, 'darwin', 'arm64', {}).kind, 'zip');
  assert.equal(pickAutoInstallAsset(manifest, 'linux', 'arm64', {}, 'rpm').kind, 'rpm');
  assert.equal(pickAutoInstallAsset(manifest, 'linux', 'x64', {}, 'arch').kind, 'arch');
  assert.equal(
    resolveMacAppBundlePath('/Applications/Learn Create Play Chat.app/Contents/MacOS/Learn Create Play Chat'),
    '/Applications/Learn Create Play Chat.app',
  );
  assert.equal(isSafeUpdateFilename('LearnCreatePlayChat-macos-arm64.zip'), true);
  assert.equal(isSafeUpdateFilename('../evil.zip'), false);
  assert.equal(isTrustedDownloadUrl('https://learn-create-play-chat.vercel.app/downloads/file/a.zip', 'https://learn-create-play-chat.vercel.app'), true);
  assert.equal(isTrustedDownloadUrl('https://release-assets.githubusercontent.com/abc', 'https://learn-create-play-chat.vercel.app'), true);
  assert.equal(isTrustedDownloadUrl('https://evil.example/a.zip', 'https://learn-create-play-chat.vercel.app'), false);
});

test('native app manifests stay aligned with native/app-config.json', async () => {
  const config = JSON.parse(await readFile(new URL('../native/app-config.json', import.meta.url), 'utf8'));
  const desktopPkg = JSON.parse(await readFile(new URL('../native/desktop/package.json', import.meta.url), 'utf8'));
  const androidProps = await readFile(new URL('../native/android/version.properties', import.meta.url), 'utf8');
  const iosProject = await readFile(new URL('../native/ios/project.yml', import.meta.url), 'utf8');
  const snapcraft = await readFile(new URL('../native/desktop/snap/snapcraft.yaml', import.meta.url), 'utf8');

  assert.equal(desktopPkg.version, config.version);
  assert.match(androidProps, new RegExp(`versionName=${config.version.replaceAll('.', '\\.')}`));
  assert.match(iosProject, new RegExp(`MARKETING_VERSION:\\s*"${config.version.replaceAll('.', '\\.')}"`));
  assert.match(snapcraft, new RegExp(`version:\\s*'${config.version.replaceAll('.', '\\.')}'`));
});

test('Pip downloads keep watch and TV packages separate from phones and simulators', () => {
  const digest = 'b'.repeat(64);
  const names = [
    'LCPC-watchos-simulator.zip', 'LCPC-watchos-unsigned.ipa',
    'LCPC-tvos-simulator.zip', 'LCPC-tvos-unsigned.ipa', 'LCPC-wearos.apk',
  ];
  const assets = names.map((name) => ({ name, digest: 'sha256:' + digest }));
  const { platforms } = buildReleaseManifest({ assets });
  for (const platform of ['watchos', 'tvos']) {
    const [device, simulator] = platforms[platform].assets;
    assert.equal(device.downloadUrl, '/downloads/file/LCPC-' + platform + '-unsigned.ipa');
    assert.equal(device.sha256, digest);
    assert.equal(simulator.kind, 'simulator');
    assert.equal(simulator.primary, false);
  }
  assert.equal(platforms.wearos.assets[0].arch, 'universal');
  assert.equal(platforms.android.assets.length + platforms.ios.assets.length, 0);
  assert.equal(classifyAsset({ name: 'LCPC-wearos.apk', digest: 'sha256:bad' }).sha256, null);
  assert.equal(classifyAsset({ name: 'LCPC-watchos-unsigned.ipa.exe' }), null);
});
