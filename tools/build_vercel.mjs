import { chmod, copyFile, cp, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { build, transform } from 'esbuild';

const require = createRequire(import.meta.url);
await build({
  entryPoints: ['prototype/cli.mjs'],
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
await build({
  entryPoints: {
    'voice-live': 'deploy/vercel/voice.js',
    'activity-live': 'deploy/vercel/activity.js',
    'computer-live': 'deploy/vercel/computer.js',
  },
  outdir: 'dist',
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  plugins: [{
    name: 'site-translations',
    setup(build) {
      build.onResolve({ filter: /^\.\.\/\.\.\/prototype\/i18n\.js$/ }, () => ({ path: '/i18n.js', external: true }));
      build.onResolve({ filter: /^\.\.\/\.\.\/prototype\/(theme|api|music-room|homepage-customizer)\.js$/ }, ({ path }) => ({ path: '/' + path.split('/').at(-1), external: true }));
    },
  }],
  target: ['es2022'],
  minify: true,
  legalComments: 'linked',
});
await mkdir('dist/vendor', { recursive: true });
for (const name of ['three.module.js', 'three.core.js']) {
  await copyFile('node_modules/three/build/' + name, 'dist/vendor/' + name);
}
await copyFile('node_modules/three/LICENSE', 'dist/vendor/three-LICENSE.txt');
await copyFile('node_modules/fflate/esm/browser.js', 'dist/vendor/fflate.mjs');
await copyFile('node_modules/fflate/LICENSE', 'dist/vendor/fflate-LICENSE.txt');
await mkdir('dist/vendor/pdf', { recursive: true });
for (const name of ['pdf.mjs', 'pdf.worker.mjs']) {
  await copyFile('node_modules/pdfjs-dist/build/' + name, 'dist/vendor/pdf/' + name);
}
for (const name of ['cmaps', 'standard_fonts', 'wasm']) {
  await cp('node_modules/pdfjs-dist/' + name, 'dist/vendor/pdf/' + name, { recursive: true });
}
await copyFile('node_modules/pdfjs-dist/LICENSE', 'dist/vendor/pdf/LICENSE.txt');
await copyFile('node_modules/fix-webm-duration/fix-webm-duration.js', 'dist/vendor/fix-webm-duration.js');
await copyFile('node_modules/fix-webm-duration/LICENSE', 'dist/vendor/fix-webm-duration-LICENSE.txt');
await mkdir('dist/media-engine', { recursive: true });
await copyFile(require.resolve('@ffmpeg/core'), 'dist/media-engine/ffmpeg-core.js');
const ffmpegWasmPath = require.resolve('@ffmpeg/core/wasm');

// Minify static browser JS & CSS assets in dist/ to shrink deployments and speed up page loads.
const minifySkip = new Set(['cli.mjs', 'offline-worker.js', 'activity-live.js', 'voice-live.js', 'computer-live.js']);
for await (const file of glob('**/*.{js,mjs,css}', { cwd: 'dist', exclude: ['chunks/**', 'games/godot/editor/**'] })) {
  if (minifySkip.has(file)) continue;
  const fullPath = 'dist/' + file;
  const source = await readFile(fullPath, 'utf8');
  const loader = file.endsWith('.css') ? 'css' : 'js';
  const result = await transform(source, { loader, minify: true, target: 'es2022', legalComments: 'none' });
  await writeFile(fullPath, result.code, 'utf8');
}

if (process.platform === 'linux' && process.arch === 'x64') {
  const destination = 'deploy/vercel/bin/ffprobe';
  await mkdir('deploy/vercel/bin', { recursive: true });
  await copyFile(require.resolve('@ffprobe-installer/linux-x64/ffprobe'), destination);
  await chmod(destination, 0o755);
}

const worker = await readFile('deploy/vercel/offline-worker.js', 'utf8');
const vercelConfig = await readFile('vercel.json', 'utf8');
const pack = ['/media-engine/ffmpeg-core.wasm'];
for await (const file of glob('**/*', { cwd: 'dist', exclude: ['games/godot/**'] })) {
  if (/\.(?:html|js|mjs|css|json|vtt|webp|png|ico|webmanifest|svg|mp4|mp3|ogg|woff2|wasm|bcmap|ttf|pfb)$/.test(file)) pack.push('/' + file);
}
pack.sort((a, b) => a.localeCompare(b, 'en'));
const hash = createHash('sha256').update(worker).update(vercelConfig);
for (const file of pack) {
  const diskPath = file === '/media-engine/ffmpeg-core.wasm' ? ffmpegWasmPath : 'dist' + file;
  hash.update(file).update(await readFile(diskPath));
}
const version = hash.digest('hex').slice(0, 16);
await writeFile('dist/offline-worker.js',
  `const packVersion = ${JSON.stringify(version)};\nconst packFiles = ${JSON.stringify(pack)};\n${worker}`);
