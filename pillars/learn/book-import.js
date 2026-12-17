/*
 * Learn Pillar — 3D Books importer
 * What it does: Turns text and documents into book pages, with size limits.
 * Branch: pillar/learn (merges to main)
 * Connects to: ./books.js
 */
const maxPages = 150;
const maxText = 60000;

export function pageText(value) {
  return String(value ?? '').trim().slice(0, maxText);
}

export function splitPages(value) {
  const pages = pageText(value).split(/^---\s*$/m).flatMap(part => {
    const chunks = [];
    while (part.length > 2400) {
      const split = part.lastIndexOf('\n', 2400);
      const end = split >= 600 ? split : 2400;
      chunks.push(part.slice(0, end).trim());
      part = part.slice(end);
    }
    chunks.push(part.trim());
    return chunks;
  }).filter(Boolean);
  return pages.slice(0, maxPages).map(body => ({ body }));
}
function xml(bytes) {
  return new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
}
function descendants(root, tag) {
  return [...root.getElementsByTagNameNS('*', tag)];
}
function textBlocks(doc, tag) {
  return descendants(doc, tag).map(node => {
    const bits = descendants(node, 't');
    return bits.length ? bits.map(bit => bit.textContent).join('') : node.textContent;
  }).filter(Boolean).join('\n\n');
}
function localPath(base, relative) {
  return decodeURIComponent(new URL(relative, 'https://book.invalid/' + base).pathname.slice(1));
}
async function openOffice(file, ext) {
  const { unzipSync } = await import('./vendor/fflate.mjs');
  let total = 0;
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      if (!/\.(?:xml|xhtml?|opf)$/i.test(entry.name) || entry.originalSize > 3 * 1024 * 1024) return false;
      total += entry.originalSize;
      return total <= 16 * 1024 * 1024;
    },
  });
  if (ext === 'docx' && entries['word/document.xml']) {
    return splitPages(textBlocks(xml(entries['word/document.xml']), 'p'));
  }
  if (ext === 'pptx') {
    return Object.keys(entries).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
      .sort((left,right) => left.localeCompare(right, 'en', { numeric:true })).slice(0,maxPages)
      .map(path => ({ body:pageText(textBlocks(xml(entries[path]), 'p')) }));
  }
  if (ext === 'epub' && entries['META-INF/container.xml']) {
    const opf = descendants(xml(entries['META-INF/container.xml']), 'rootfile')[0]?.getAttribute('full-path');
    if (!entries[opf]) return [];
    const doc = xml(entries[opf]);
    const items = new Map(descendants(doc,'item').map(item => [item.getAttribute('id'), item.getAttribute('href')]));
    return descendants(doc, 'itemref').flatMap(ref => {
      const href = items.get(ref.getAttribute('idref'));
      if (!href) return [];
      const chapter = entries[localPath(opf,href)];
      if (!chapter) return [];
      const parsed = xml(chapter);
      const text = [...parsed.querySelectorAll('h1,h2,h3,h4,p,li')].map(node => node.textContent).join('\n\n');
      return splitPages(text || descendants(parsed, 'body')[0]?.textContent || '');
    }).slice(0,maxPages);
  }
  return [];
}

export async function importBook(file) {
  if (!file || file.size > 35 * 1024 * 1024) throw new Error('Choose a document up to 35 MiB.');
  const ext = file.name.split('.').at(-1).toLowerCase();
  const title = file.name.slice(0, -(ext.length + 1)).slice(0, 140);
  if (ext === 'pdf') return { kind:'pdf', file, title };
  if (ext === 'json') {
    let saved;
    try {
      saved = JSON.parse(await file.text());
    } catch {
      throw new Error('Choose a book exported from this reader.');
    }
    if (!saved || saved.kind !== 'pages' || typeof saved.title !== 'string' || !Array.isArray(saved.pages)) {
      throw new Error('Choose a book exported from this reader.');
    }
    const pages = saved.pages.slice(0,maxPages).map(page => ({ body:pageText(page?.body) }));
    if (!pages.length) throw new Error('This document has no readable pages.');
    return { kind:'pages', title:saved.title.slice(0,140), pages };
  }
  const pages = ['txt','md'].includes(ext) ? splitPages(await file.text()) : await openOffice(file, ext);
  if (!pages.length) throw new Error('This document has no readable pages.');
  return { kind:'pages', title, pages };
}
