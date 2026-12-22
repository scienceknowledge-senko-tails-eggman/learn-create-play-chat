/**
 * What it does: Checks that packing the site joins scripts and styles, and that pages point at the packed files.
 * Branch: main
 * Connects to: tools/bundle_site.mjs
 */
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { bundleSite } from '../tools/bundle_site.mjs';

test('pages load packed scripts, and pages that share a script share one copy', async (context) => {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'bundle-site-')));
  const before = process.cwd();
  context.after(() => {
    process.chdir(before);
    rmSync(folder, { recursive: true });
  });
  process.chdir(folder);
  mkdirSync('dist/games', { recursive: true });
  const page = (script) => `<html><head><script src="./plain.js"></script><script src="${script}" type="module"></script></head></html>`;
  const files = {
    'index.html': page('./home.js'),
    'games/index.html': page('../play.js'),
    'plain.js': 'globalThis.plain = true;',
    'home.js': "import { greet } from './shared.js'; greet('home');",
    'play.js': "import { greet } from './shared.js'; greet('play');",
    'shared.js': "export const greet = (name) => console.log('a shared greeting', name, new URL('./media/', import.meta.url));",
    'site.css': "@import './first.css'; @import './second.css';",
    'first.css': '.first { color: red; }',
    'second.css': '.second { color: blue; }',
  };
  for (const [name, content] of Object.entries(files)) writeFileSync(join('dist', name), content);

  await bundleSite();

  const packed = readdirSync('dist/chunks').map((name) => readFileSync(join('dist/chunks', name), 'utf8'));
  assert.equal(packed.filter((code) => code.includes('a shared greeting')).length, 1);
  assert.ok(packed.every((code) => !code.includes('import.meta')), 'addresses start at the top of the site');
  for (const name of ['index.html', 'games/index.html']) {
    const html = readFileSync(join('dist', name), 'utf8');
    assert.match(html, /src="\/chunks\/(?:home|play)-\w+\.js"/);
    assert.match(html, /rel="modulepreload" href="\/chunks\//);
    assert.match(html, /src="\.\/plain\.js"/, 'ordinary scripts stay as they are');
  }
  assert.match(readFileSync('dist/site.css', 'utf8'), /\.first.*\.second/s);
  assert.deepEqual(readdirSync('dist').sort(), ['chunks', 'games', 'index.html', 'plain.js', 'site.css']);
});
