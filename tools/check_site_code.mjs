/**
 * What it does: Runs Code Studio's syntax and review checks on the site's web sources.
 * Branch: pillar/create
 * Connects to: pillars/create/code-compiler.mjs, package.json
 */
import { globSync, readFileSync } from 'node:fs';
import { checkPage, checkStyles, compileScript } from '../pillars/create/code-compiler.mjs';

function inspect(path, source) {
  if (path.endsWith('.css')) return checkStyles(source);
  if (path.endsWith('.html')) return checkPage(source).notices;
  return compileScript(source, false, 'module').notices;
}

let checked = 0;
let errors = 0;
let reviews = 0;
const started = performance.now();
const roots = ['pillars', 'deploy/vercel', 'api', 'tools'];
for (const root of roots) {
  for (const path of globSync(root + '/**/*.{js,mjs,css,html}')) {
    checked++;
    try {
      for (const notice of inspect(path, readFileSync(path, 'utf8'))) {
        // The site's own scripts are allowed. Only the student preview disables scripts.
        if (notice.text.includes('disabled in the preview')) continue;
        if (notice.error) errors++;
        else reviews++;
        console.log(path + ':' + notice.line, notice.text);
      }
    } catch (error) {
      errors++;
      console.error(path, error.message);
    }
  }
}
console.log(checked, 'files in', Math.round(performance.now() - started), 'ms.', errors, 'errors.', reviews, 'review hints.');
if (errors) process.exitCode = 1;
