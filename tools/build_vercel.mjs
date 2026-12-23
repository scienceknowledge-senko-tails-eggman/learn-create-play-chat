/*
 * Tools — Final build step
 * What it does: Packs the scripts in dist/, makes every file small, and writes the offline file list.
 * Branch: main
 * Connects to: ./bundle_site.mjs, ./build_hosted_assets.py, vercel.json
 */
import { glob, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { build, transform } from 'esbuild';
import { bundleSite } from './bundle_site.mjs';

await build({
  entryPoints: ['pillars/create/cli.mjs'],
  outfile: 'dist/cli.mjs',
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node20',
});
const installers = ['install-cli.sh', 'install-cli.ps1'];
const installerChecksums = await Promise.all(installers.map(async name =>
  [name, createHash('sha256').update(await readFile('dist/' + name)).digest('hex')]));
await writeFile('dist/terminal-install.json', JSON.stringify(Object.fromEntries(installerChecksums)));
await bundleSite();

// Minify static browser JS, CSS, and JSON assets in parallel batches to speed up Vercel and CI builds.
const BUILD_BATCH_SIZE = 16;

async function runInBatches(items, batchSize, worker) {
  for (let offset = 0; offset < items.length; offset += batchSize) {
    await Promise.all(items.slice(offset, offset + batchSize).map(worker));
  }
}

const minifySkip = new Set(['cli.mjs', 'site.css']);
const codeFiles = [];
for await (const file of glob('**/*.{js,mjs,css}', { cwd: 'dist', exclude: ['chunks/**', 'games/godot/editor/**'] })) {
  if (!minifySkip.has(file)) codeFiles.push(file);
}
await runInBatches(codeFiles, BUILD_BATCH_SIZE, async file => {
  const fullPath = 'dist/' + file;
  const source = await readFile(fullPath, 'utf8');
  const loader = file.endsWith('.css') ? 'css' : 'js';
  const result = await transform(source, {
    loader,
    minify: true,
    target: ['chrome90', 'firefox90', 'safari15', 'edge90'],
    legalComments: 'none',
  });
  await writeFile(fullPath, result.code, 'utf8');
});

const jsonFiles = [];
for await (const file of glob('*.{json,webmanifest}', { cwd: 'dist' })) {
  jsonFiles.push(file);
}
await runInBatches(jsonFiles, BUILD_BATCH_SIZE, async file => {
  const fullPath = 'dist/' + file;
  const parsed = JSON.parse(await readFile(fullPath, 'utf8'));
  await writeFile(fullPath, JSON.stringify(parsed), 'utf8');
});

// Build the offline ServiceWorker manifest across both dist/ and GitHub/CDN-offloaded assets
// (all served same-origin with HTTP 200 via vercel.json Edge rewrites).
const worker = await readFile('deploy/vercel/offline-worker.js', 'utf8');
const vercelConfig = await readFile('vercel.json', 'utf8');
const packDiskMap = new Map([
  ['/vendor/fix-webm-duration.js', 'node_modules/fix-webm-duration/fix-webm-duration.js'],
  ['/vendor/pdf/pdf.mjs', 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'],
  ['/vendor/pdf/pdf.worker.mjs', 'node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs'],
]);

const ASSET_EXT_RE = /\.(?:html|js|mjs|css|json|vtt|webp|png|ico|webmanifest|svg|mp4|mp3|ogg|woff2|wasm|bcmap|ttf|pfb)$/;
for await (const file of glob('**/*', { cwd: 'dist', exclude: ['games/godot/**'] })) {
  if (ASSET_EXT_RE.test(file)) packDiskMap.set('/' + file, 'dist/' + file);
}
for await (const file of glob('**/*', { cwd: 'prototype/media' })) {
  if (ASSET_EXT_RE.test(file)) packDiskMap.set('/media/' + file, 'prototype/media/' + file);
}
for await (const file of glob('**/*', { cwd: 'prototype/i18n' })) {
  if (ASSET_EXT_RE.test(file)) packDiskMap.set('/i18n/' + file, 'prototype/i18n/' + file);
}
for (const dir of ['cmaps', 'standard_fonts', 'wasm']) {
  for await (const file of glob('**/*', { cwd: 'node_modules/pdfjs-dist/' + dir })) {
    if (ASSET_EXT_RE.test(file)) {
      packDiskMap.set(`/vendor/pdf/${dir}/${file}`, `node_modules/pdfjs-dist/${dir}/${file}`);
    }
  }
}

const pack = [...packDiskMap.keys()].sort((left, right) => left.localeCompare(right, 'en'));
const revisions = {};
async function fileRevision(path) {
  return createHash('sha256').update(await readFile(packDiskMap.get(path))).digest('hex').slice(0, 24);
}
const assetPaths = pack.filter(path => !path.endsWith('.html'));
await runInBatches(assetPaths, BUILD_BATCH_SIZE, async path => {
  revisions[path] = await fileRevision(path);
});
// Adds a version to stylesheet and picture links, so browsers fetch a file again when it changes.
// Menu icons are links like "./game-icons.svg#chess": the version goes before the "#".
function addVersions(page) {
  return page.replace(/(href|src)="((?:[.][/]|[.][.][/][.][.][/])([^"?#]+[.](?:css|png|webp|svg|ico)))(#[^"]*)?"/g,
    (original, attribute, link, file, part = '') => {
      const revision = revisions['/' + file];
      return revision ? `${attribute}="${link}?v=${revision}${part}"` : original;
    });
}
const htmlPaths = pack.filter(path => path.endsWith('.html'));
await runInBatches(htmlPaths, BUILD_BATCH_SIZE, async path => {
  const file = packDiskMap.get(path);
  await writeFile(file, addVersions(await readFile(file, 'utf8')));
  revisions[path] = await fileRevision(path);
});
// The Godot page is not saved for offline use, but it has the same menus.
const godotPage = 'dist/games/godot/index.html';
await writeFile(godotPage, addVersions(await readFile(godotPage, 'utf8')));
const hash = createHash('sha256').update(worker).update(vercelConfig);
for (const file of pack) {
  hash.update(file).update(revisions[file]);
}
const version = hash.digest('hex').slice(0, 16);
await writeFile('dist/offline-worker.js',
  `const packVersion = ${JSON.stringify(version)};\nconst packFiles = ${JSON.stringify(pack)};\nconst revisions = ${JSON.stringify(revisions)};\n${worker}`);
