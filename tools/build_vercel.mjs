import { chmod, copyFile, cp, glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { build } from 'esbuild';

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
      build.onResolve({ filter: /^\.\.\/\.\.\/prototype\/(theme|api|music-room)\.js$/ }, ({ path }) => ({ path: '/' + path.split('/').at(-1), external: true }));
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
await mkdir('dist/computer-assets', { recursive: true });
for (const [source, name] of [
  ['build/libv86.mjs', 'libv86.mjs'],
  ['build/v86.wasm', 'v86.wasm'],
  ['build/v86-fallback.wasm', 'v86-fallback.wasm'],
  ['LICENSE', 'v86-LICENSE.txt'],
]) {
  await copyFile(require.resolve('v86/' + source), 'dist/computer-assets/' + name);
}
await mkdir('dist/media-engine', { recursive: true });
await copyFile(require.resolve('@ffmpeg/core'), 'dist/media-engine/ffmpeg-core.js');
await copyFile(require.resolve('@ffmpeg/core/wasm'), 'dist/media-engine/ffmpeg-core.wasm');

if (process.platform === 'linux' && process.arch === 'x64') {
  const destination = 'deploy/vercel/bin/ffprobe';
  await mkdir('deploy/vercel/bin', { recursive: true });
  await copyFile(require.resolve('@ffprobe-installer/linux-x64/ffprobe'), destination);
  await chmod(destination, 0o755);
}

const worker = await readFile('deploy/vercel/offline-worker.js', 'utf8');
const vercelConfig = await readFile('vercel.json', 'utf8');
const pack = [];
for await (const file of glob('**/*', { cwd: 'dist', exclude: ['games/godot/**'] })) {
  if (/\.(?:html|js|mjs|css|json|vtt|webp|png|ico|webmanifest|svg|mp4|mp3|ogg|woff2|wasm|bcmap|ttf|pfb)$/.test(file)) pack.push('/' + file);
}
pack.sort((a, b) => a.localeCompare(b, 'en'));
const hash = createHash('sha256').update(worker).update(vercelConfig);
for (const file of pack) hash.update(file).update(await readFile('dist' + file));
// These VM images are served by the same-origin rewrite routes.
for (const { source } of JSON.parse(vercelConfig).rewrites) {
  if (source.startsWith('/computer-assets/')) pack.push(source);
}
const version = hash.digest('hex').slice(0, 16);
await writeFile('dist/offline-worker.js',
  `const packVersion = ${JSON.stringify(version)};\nconst packFiles = ${JSON.stringify(pack)};\n${worker}`);
