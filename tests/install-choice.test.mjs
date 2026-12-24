import test from 'node:test';
import assert from 'node:assert/strict';
import { devicePlatform, installChoice } from '../pillars/home/install-choice.js';
import { buildReleaseManifest } from '../api/_releases.mjs';

const names = [
  'LCPC-win-arm64.exe', 'LCPC-linux-x86_64.AppImage', 'LCPC-mac-arm64.dmg',
  'LCPC-android-arm64.apk', 'LCPC-ios-arm64.ipa', 'LCPC-ios-sim-x64.zip',
  'LCPC-tvos-unsigned.ipa', 'LCPC-watchos-unsigned.ipa', 'LCPC-wearos.apk', 'LCPC-linux-x64.flatpak',
];
const manifest = buildReleaseManifest({ assets: names.map(name => ({ name })) });

test('prefer matching native packages including Electron and standalone Wear OS', () => {
  for (const [os, arch, name] of [
    ['windows', 'arm64', names[0]], ['linux', 'x64', names[1]],
    ['macos', 'arm64', names[2]], ['android', 'arm64', names[3]],
    ['wearos', 'unknown', names[8]],
  ]) {
    assert.equal(installChoice(manifest, { os, arch }).name, name);
  }
  assert.equal(installChoice(manifest, { os: 'macos', arch: 'unknown' }), 'chips');
});

test('use browser alternatives for unsigned, missing or mismatched packages', () => {
  assert.equal(installChoice(manifest, { os: 'windows', arch: 'x64' }), 'web');
  assert.equal(installChoice({}, { os: 'linux', arch: 'x64' }), 'web');
  assert.equal(installChoice(manifest, { os: 'ios', arch: 'arm64' }), 'web');
  const signed = { ...manifest, signedIpa: true };
  assert.equal(installChoice(signed, { os: 'ios', arch: 'arm64' }).kind, 'ipa');
  assert.equal(installChoice(signed, { os: 'ios', arch: 'x64' }), 'web');
  assert.equal(installChoice(manifest, { os: 'tvos' }), 'signing');
  assert.equal(installChoice(manifest, { os: 'watchos' }), 'reader');
  assert.equal(installChoice({}, { os: 'wearos' }), 'reader');
});

test('avoid desktop downloads on watches, TVs, tablets and unknown browsers', () => {
  for (const [userAgent, os] of [
    ['Linux Android TV', 'android'], ['Linux Android Wear OS', 'wearos'],
    ['Mac OS X Apple Watch', 'watchos'], ['AppleTV tvOS', 'tvos'],
    ['Linux SMART-TV Tizen', 'web'], ['X11 CrOS x86_64', 'web'],
    ['Microsoft Windows', 'windows'], ['Tizen wearable', 'watches'], ['Unknown', 'web'],
  ]) {
    assert.equal(devicePlatform({ userAgent }), os);
  }
  assert.equal(devicePlatform({ platform: 'MacIntel', maxTouchPoints: 5 }), 'ios');
});
