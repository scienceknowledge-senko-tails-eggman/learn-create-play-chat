import { chmod, copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
await build({
  entryPoints: { 'voice-live': 'deploy/vercel/voice.js', 'activity-live': 'deploy/vercel/activity.js' },
  outdir: 'dist',
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  minify: true,
  legalComments: 'linked',
});
if (process.platform === 'linux' && process.arch === 'x64') {
  const destination = 'deploy/vercel/bin/ffprobe';
  await mkdir('deploy/vercel/bin', { recursive: true });
  await copyFile(require.resolve('@ffprobe-installer/linux-x64/ffprobe'), destination);
  await chmod(destination, 0o755);
}
