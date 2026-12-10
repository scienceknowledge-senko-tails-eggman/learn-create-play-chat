import { chmod, copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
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
      build.onResolve({ filter: /^\.\.\/\.\.\/prototype\/theme\.js$/ }, () => ({ path: '/theme.js', external: true }));
    },
  }],
  target: ['es2022'],
  minify: true,
  legalComments: 'linked',
});
await mkdir('dist/computer-assets', { recursive: true });
for (const [source, name] of [
  ['build/libv86.mjs', 'libv86.mjs'],
  ['build/v86.wasm', 'v86.wasm'],
  ['build/v86-fallback.wasm', 'v86-fallback.wasm'],
  ['LICENSE', 'v86-LICENSE.txt'],
]) {
  await copyFile(require.resolve('v86/' + source), 'dist/computer-assets/' + name);
}
if (process.platform === 'linux' && process.arch === 'x64') {
  const destination = 'deploy/vercel/bin/ffprobe';
  await mkdir('deploy/vercel/bin', { recursive: true });
  await copyFile(require.resolve('@ffprobe-installer/linux-x64/ffprobe'), destination);
  await chmod(destination, 0o755);
}
