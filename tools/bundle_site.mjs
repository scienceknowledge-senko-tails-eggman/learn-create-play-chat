/**
 * What it does: Packs the many small scripts and styles into a few small files, so pages open faster.
 * Branch: main
 * Connects to: tools/build_vercel.mjs, dist/ (made by tools/build_hosted_assets.py)
 */
import { glob, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, posix, resolve } from 'node:path';
import { build } from 'esbuild';

const OLDEST_BROWSERS = ['chrome90', 'firefox90', 'safari15', 'edge90'];
// Pages and scripts ask for these built names; the source lives in deploy/vercel/.
const LIVE_SCRIPTS = {
  'activity-live.js': 'deploy/vercel/activity.js',
  'computer-live.js': 'deploy/vercel/computer.js',
  'voice-live.js': 'deploy/vercel/voice.js',
};
// Libraries packed into the site, so only the parts we use are downloaded.
const PACKED_LIBRARIES = {
  'vendor/three.module.js': 'node_modules/three/build/three.module.js',
  'vendor/fflate.mjs': 'node_modules/fflate/esm/browser.js',
};

const findSiteFiles = {
  name: 'find-site-files',
  setup(bundler) {
    // Any import that starts with ./ or ../
    bundler.onResolve({ filter: /^\.{1,2}\// }, ({ path, kind }) => {
      if (kind === 'entry-point') return undefined;
      const name = path.replace('./', '');
      const source = LIVE_SCRIPTS[name] || PACKED_LIBRARIES[name];
      if (source) return { path: resolve(source) };
      if (name.startsWith('vendor/')) return { path: '/' + name, external: true };
      // deploy/vercel/ reads pillar files, which the build has already copied to the top of dist/.
      if (path.startsWith('../../pillars/')) return { path: resolve('dist', basename(path)) };
      return undefined;
    });
  },
};

// A module script tag. Groups: before the address, the address, after it.
const MODULE_SCRIPT = /(<script\b(?=[^>]*type="module")[^>]*\bsrc=")([^"]+)("[^>]*><\/script>)/g;

function siteFile(page, address) {
  return posix.join('dist', address.startsWith('/') ? '' : posix.dirname(page), address);
}

/** Every file an output needs straight away, so the page can ask for them all at once. */
function filesNeededBy(output, outputs, found = new Set()) {
  for (const { path, kind, external } of outputs[output].imports) {
    if (external || kind !== 'import-statement' || found.has(path)) continue;
    found.add(path);
    filesNeededBy(path, outputs, found);
  }
  return found;
}

async function bundleScripts() {
  const pages = new Map();
  const entryPoints = new Set();
  for await (const page of glob('**/*.html', { cwd: 'dist', exclude: ['games/godot/editor/**'] })) {
    const html = await readFile('dist/' + page, 'utf8');
    pages.set(page, html);
    for (const [, , address] of html.matchAll(MODULE_SCRIPT)) {
      const file = siteFile(page, address);
      entryPoints.add(LIVE_SCRIPTS[basename(file)] || file);
    }
  }

  const { metafile } = await build({
    absWorkingDir: process.cwd(),
    entryPoints: [...entryPoints],
    outdir: 'dist/chunks',
    // The fingerprint in each name changes with the content, so browsers can keep files forever.
    entryNames: '[name]-[hash]',
    chunkNames: '[name]-[hash]',
    splitting: true,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: OLDEST_BROWSERS,
    minify: true,
    legalComments: 'linked',
    metafile: true,
    // Media, translations and tools are always found from the top of the site.
    define: { 'import.meta.url': 'location.origin' },
    plugins: [findSiteFiles],
  });

  const builtFrom = new Map(Object.entries(metafile.outputs)
    .filter(([, { entryPoint }]) => entryPoint)
    .map(([output, { entryPoint }]) => [entryPoint, output]));

  await Promise.all([...pages].map(async ([page, html]) => {
    const early = new Set();
    const packed = html.replace(MODULE_SCRIPT, (tag, before, address, after) => {
      const file = siteFile(page, address);
      const output = builtFrom.get(LIVE_SCRIPTS[basename(file)] || file);
      filesNeededBy(output, metafile.outputs, early);
      return before + output.replace('dist', '') + after;
    });
    const hints = [...early].map(file => `  <link rel="modulepreload" href="${file.replace('dist', '')}">\n`).join('');
    await writeFile('dist/' + page, packed.replace('</head>', hints + '</head>'));
  }));

  await removePackedSources(metafile);
}

async function bundleSharedStyles() {
  const { metafile } = await build({
    absWorkingDir: process.cwd(),
    entryPoints: ['dist/site.css'],
    outfile: 'dist/site.css',
    allowOverwrite: true,
    bundle: true,
    external: ['*.woff2', '*.webp', '*.svg', '*.png'],
    target: OLDEST_BROWSERS,
    minify: true,
    metafile: true,
  });
  await removePackedSources(metafile);
}

/** The packed files replace these copies in dist/. The real source stays in pillars/. */
async function removePackedSources({ inputs, outputs }) {
  const packed = Object.keys(inputs).filter(file => file.startsWith('dist/') && !outputs[file]);
  await Promise.all(packed.map(file => rm(file)));
}

export async function bundleSite() {
  await Promise.all([bundleScripts(), bundleSharedStyles(), build({
    entryPoints: ['pillars/create/compiler-worker.js'],
    outfile: 'dist/compiler-worker.js',
    bundle: true,
    minify: true,
    target: OLDEST_BROWSERS,
  })]);
}
