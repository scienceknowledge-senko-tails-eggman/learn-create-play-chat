/**
 * What it does: Runs Code Studio's syntax, security, quality, and performance checks on web and Python sources.
 * Branch: pillar/create
 * Connects to: pillars/create/code-compiler.mjs, pillars/create/python-worker.js, package.json
 */
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { checkPage, checkStyles, compileScript } from '../pillars/create/code-compiler.mjs';

function inspectWeb(path, source) {
  if (path.endsWith('.css')) return checkStyles(source);
  if (path.endsWith('.html')) return checkPage(source).notices;
  return compileScript(source, false, 'module').notices;
}

function extractPythonHelpers(workerSource) {
  const startMark = 'python.runPython(`';
  const inspectStart = workerSource.indexOf('async function inspectPython');
  const codeStart = workerSource.indexOf(startMark, inspectStart) + startMark.length;
  const codeEnd = workerSource.indexOf('`);', codeStart);
  return workerSource.slice(codeStart, codeEnd);
}

function inspectPythonFiles(paths) {
  if (!paths.length) return [];
  const workerSource = readFileSync('pillars/create/python-worker.js', 'utf8');
  const helperBlock = extractPythonHelpers(workerSource);
  const script = `
import json, pathlib, sys
helpers = sys.stdin.read()
results = []
for path in sys.argv[1:]:
    namespace = {"_source": pathlib.Path(path).read_text(encoding="utf-8")}
    exec(helpers, namespace)
    report = json.loads(namespace["_check"]())
    for notice in report.get("notices", []):
        results.append({"path": path, **notice})
print(json.dumps(results))
`;
  const output = execFileSync('python3', ['-c', script, ...paths], { input: helperBlock, encoding: 'utf8' });
  return JSON.parse(output);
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

const pythonFiles = ['community', 'tools'].flatMap(root => globSync(root + '/**/*.py')).sort();
checked += pythonFiles.length;
for (const notice of inspectPythonFiles(pythonFiles)) {
  recordNotice(notice.path, notice);
}

const reviews = counts.security + counts.quality + counts.performance + counts.other;
console.log(
  checked, 'files in', Math.round(performance.now() - started), 'ms.',
  errors, 'errors.',
  reviews, `review hints (security: ${counts.security}, quality: ${counts.quality}, performance: ${counts.performance}).`,
);
if (errors) process.exitCode = 1;
