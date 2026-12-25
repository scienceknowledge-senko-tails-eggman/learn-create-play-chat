/**
 * What it does: Runs Code Studio's syntax, security, quality, and performance checks on web sources.
 * Branch: pillar/create
 * Connects to: pillars/create/code-compiler.mjs, package.json
 */
import { globSync, readFileSync } from 'node:fs';
import { checkPage, checkStyles, compileScript } from '../pillars/create/code-compiler.mjs';

function inspectWeb(path, source) {
  if (path.endsWith('.css')) return checkStyles(source);
  if (path.endsWith('.html')) return checkPage(source).notices;
  return compileScript(source, false, 'module').notices;
}

let checked = 0;
let errors = 0;
const counts = { security: 0, quality: 0, performance: 0, other: 0 };
const started = performance.now();

function recordNotice(path, notice) {
  if (notice.error) {
    errors++;
  } else if (notice.text.startsWith('Security')) {
    counts.security++;
  } else if (notice.text.startsWith('Quality')) {
    counts.quality++;
  } else if (notice.text.startsWith('Performance')) {
    counts.performance++;
  } else {
    counts.other++;
  }
  console.log(path + ':' + (notice.line || 1), notice.text);
}

const webRoots = ['pillars', 'deploy/vercel', 'api', 'tools'];
for (const root of webRoots) {
  for (const path of globSync(root + '/**/*.{js,mjs,css,html}')) {
    checked++;
    try {
      for (const notice of inspectWeb(path, readFileSync(path, 'utf8'))) {
        // The site's own scripts are allowed. Only the student preview disables scripts.
        if (notice.text.includes('disabled in the preview')) continue;
        recordNotice(path, notice);
      }
    } catch (error) {
      errors++;
      console.error(path, error.message);
    }
  }
}

const reviews = counts.security + counts.quality + counts.performance + counts.other;
console.log(
  checked, 'web files in', Math.round(performance.now() - started), 'ms.',
  errors, 'errors.',
  reviews, `review hints (security: ${counts.security}, quality: ${counts.quality}, performance: ${counts.performance}).`,
);
if (errors) process.exitCode = 1;
