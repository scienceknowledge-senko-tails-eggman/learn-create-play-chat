/*
 * Tests — Flat site copy
 * What it does: Puts every site script in one temporary folder, like the built site, so tests can import them.
 * Branch: main
 * Connects to: topic-models.test.mjs, studio-and-posts.test.mjs, tools/build_hosted_assets.py
 */
import { copyFile, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Text and pictures are not checked here, so drawing calls simply do nothing.
const drawing = new Proxy({}, {
  get: (store, name) => {
    if (name in store) return store[name];
    if (name === 'measureText') return () => ({ width: 10 });
    if (String(name).startsWith('create')) return () => ({ addColorStop() {} });
    return () => ({ data: new Uint8ClampedArray(4) });
  },
  set: (store, name, value) => { store[name] = value; return true; },
});

export function pretendBrowser() {
  globalThis.document = {
    createElement: () => ({ getContext: () => drawing, width: 1, height: 1 }),
    documentElement: { dataset: {}, hasAttribute: () => false },
    addEventListener() {},
  };
  globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
}

/* Returns a function that imports a site script by its short name. */
export async function flatSite(context) {
  const root = await mkdtemp(join(tmpdir(), 'flat-site-'));
  context.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'vendor'));
  await writeFile(join(root, 'package.json'), '{"type":"module"}');
  for (const folder of ['shared', 'home', 'atlas', 'explore', 'workshop', 'rooms']) {
    for (const name of await readdir('site/' + folder)) if (name.endsWith('.js')) await copyFile(`site/${folder}/${name}`, join(root, name));
  }
  // Translations need a page, so tests read the English text.
  await writeFile(join(root, 'i18n.js'), "export const t = (text) => text; export const appLanguage = 'en'; export const direction = () => 'ltr'; export const localizeStatic = () => {};");
  for (const name of ['three.core.js', 'three.module.js']) await copyFile('node_modules/three/build/' + name, join(root, 'vendor', name));
  return (name, copy = '') => import(pathToFileURL(join(root, name)).href + copy);
}
