#!/usr/bin/env node
/*
 * Native apps — One version number
 * What it does: Writes the version from app-config.json into every app project, so all of them match.
 * Branch: main
 * Connects to: native/app-config.json, .github/workflows/release-apps.yml
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const configPath = resolve(root, 'app-config.json');
const config = JSON.parse(await readFile(configPath, 'utf8'));

const cliVersion = process.argv[2]?.replace(/^v/i, '');
const cliBuild = process.argv[3] ? Number.parseInt(process.argv[3], 10) : null;

if (cliVersion) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(cliVersion)) {
    throw new Error(`Invalid semantic version: ${cliVersion}`);
  }
  config.version = cliVersion;
}
if (Number.isInteger(cliBuild) && cliBuild > 0) {
  config.buildNumber = cliBuild;
}

await writeFile(configPath, JSON.stringify(config, null, 2) + '\n', 'utf8');

const desktopPkgPath = resolve(root, 'desktop/package.json');
const desktopPkg = JSON.parse(await readFile(desktopPkgPath, 'utf8'));
desktopPkg.version = config.version;
await writeFile(desktopPkgPath, JSON.stringify(desktopPkg, null, 2) + '\n', 'utf8');

const androidPropsPath = resolve(root, 'android/version.properties');
await writeFile(
  androidPropsPath,
  `versionName=${config.version}\nversionCode=${config.buildNumber}\n`,
  'utf8',
);

const iosProjectPath = resolve(root, 'ios/project.yml');
const iosProject = (await readFile(iosProjectPath, 'utf8'))
  .replace(/MARKETING_VERSION:\s*"[^"]*"/, `MARKETING_VERSION: "${config.version}"`)
  .replace(/CURRENT_PROJECT_VERSION:\s*"[^"]*"/, `CURRENT_PROJECT_VERSION: "${config.buildNumber}"`);
await writeFile(iosProjectPath, iosProject, 'utf8');

const iosPbxprojPath = resolve(root, 'ios/LearnCreatePlayChat.xcodeproj/project.pbxproj');
const iosPbxproj = (await readFile(iosPbxprojPath, 'utf8'))
  .replaceAll(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${config.version};`)
  .replaceAll(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${config.buildNumber};`);
await writeFile(iosPbxprojPath, iosPbxproj, 'utf8');

const snapcraftPath = resolve(root, 'desktop/snap/snapcraft.yaml');
const snapcraft = (await readFile(snapcraftPath, 'utf8'))
  .replace(/^version:\s*'[^']*'/m, `version: '${config.version}'`);
await writeFile(snapcraftPath, snapcraft, 'utf8');

console.log(`Synced native apps to v${config.version} (build ${config.buildNumber})`);
