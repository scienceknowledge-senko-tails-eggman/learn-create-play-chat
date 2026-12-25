/**
 * What it does: Checks JavaScript and web pages and builds a copy with recording points.
 * Branch: pillar/create
 * Connects to: ./compiler-worker.js, ./code-run.js
 */
import { parse } from 'acorn';
import { fullAncestor } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { parse as parseStyles } from 'css-tree';

const MAX_NAMES = 20;
const MAX_NOTICES = 40;
const loops = new Set(['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForOfStatement', 'ForInStatement']);

// A callback registered inside a loop runs later in its own function.
function insideLoop(parents) {
  for (let i = parents.length - 2; i >= 0; i--) {
    const parent = parents[i];
    if (parent.params) return false;
    if (loops.has(parent.type)) return true;
  }
  return false;
}

function fixedMarkup(value) {
  let markup;
  if (value.type === 'Literal') markup = value.value;
  if (value.type === 'TemplateLiteral' && !value.expressions.length) markup = value.quasis[0].value.cooked;
  if (typeof markup !== 'string') return false;
  // Keep warning about embedded scripts and handlers even in a fixed template.
  return !checkPage(markup).notices.length;
}

function inspectStatement(node, parents, notices) {
  if (notices.length >= MAX_NOTICES) return;
  const warn = text => notices.push({ line: node.loc.start.line, text });
  if (node.type === 'CallExpression' && ['eval', 'Function'].includes(node.callee.name)) {
    warn('Security · Avoid running text as code.');
  }
  if (node.type === 'AssignmentExpression' && (node.left.property?.name === 'innerHTML'
    || node.left.property?.value === 'innerHTML') && !fixedMarkup(node.right)) {
    warn('Security · Use textContent for plain text. Check where this HTML came from.');
  }
  if (loops.has(node.type) && insideLoop(parents)) {
    warn('Performance · Check how many times this inner loop runs.');
  }
}

function localNames(block, parent) {
  const names = [];
  function remember(binding) {
    if (binding?.type === 'Identifier' && names.length < MAX_NAMES) names.push(binding.name);
  }
  for (const parameter of parent?.params || []) remember(parameter);
  if (parent?.init?.type === 'VariableDeclaration') {
    for (const declaration of parent.init.declarations) remember(declaration.id);
  }
  if (parent?.left?.type === 'VariableDeclaration') remember(parent.left.declarations[0].id);
  for (const statement of block.body) {
    if (names.length === MAX_NAMES) break;
    if (statement.type !== 'VariableDeclaration') continue;
    for (const declaration of statement.declarations) remember(declaration.id);
  }
  return names;
}

function describeScope(parents, scopes, debug) {
  const names = new Set();
  let label;
  for (let i = parents.length - 1; i >= 0; i--) {
    const block = parents[i];
    if (!['Program', 'BlockStatement'].includes(block.type)) continue;
    const parent = parents[i - 1];
    if (parent?.params) label ??= parent.id?.name || 'callback';
    if (!debug || names.size === MAX_NAMES) {
      if (label) break;
      continue;
    }
    if (!scopes.has(block)) scopes.set(block, localNames(block, parent));
    for (const name of scopes.get(block)) {
      if (names.size === MAX_NAMES) break;
      names.add(name);
    }
  }
  return { names, label: label || 'main' };
}

// Insert only between complete statements. Never split a string, directive or if/else pair.
function recordingPoints(tree, notices, debug) {
  const points = [];
  const scopes = new Map();
  fullAncestor(tree, (node, state, parents) => {
    inspectStatement(node, parents, notices);
    if (!['Program', 'BlockStatement'].includes(node.type)) return;
    const { names, label } = describeScope(parents, scopes, debug);
    for (const statement of node.body) {
      if (statement.directive || statement.type === 'EmptyStatement') continue;
      points.push({ start: statement.start, line: statement.loc.start.line, names: [...names], label, type: statement.type });
    }
  });
  return points.sort((left, right) => left.start - right.start);
}

function instrument(source, points) {
  let hook = 'lcpcRecordStep';
  while (source.includes(hook)) hook += '_';
  const parts = [];
  let start = 0;
  for (const point of points) {
    const readers = point.names.map(name => '[' + JSON.stringify(name) + ',()=>' + name + ']');
    parts.push(source.slice(start, point.start), ';' + hook + '(' + point.line + ',' +
      JSON.stringify(point.label) + ',[' + readers.join(',') + ']);');
    start = point.start;
  }
  parts.push(source.slice(start));
  return { code: parts.join(''), hook };
}

export function compileScript(source, debug = false, sourceType = 'script') {
  const notices = [];
  const tree = parse(source, { ecmaVersion: 'latest', locations: true, sourceType });
  const points = recordingPoints(tree, notices, debug);
  const listing = points.slice(0, 500).map(point => [point.line, point.label, point.type].join('  ')).join('\n');
  const result = { notices, statements: points.length, listing };
  if (debug) Object.assign(result, instrument(source, points));
  return result;
}

export function checkStyles(source, line = 1, context = 'stylesheet') {
  const notices = [];
  parseStyles(source, { context, positions: true, line, onParseError(error) {
    if (notices.length < MAX_NOTICES) notices.push({ line: error.line, text: error.message, error: true });
  } });
  return notices;
}

export function checkPage(source) {
  const notices = [];
  // Keep syntax errors ahead of preview advice, even on pages with many scripts.
  let firstScript;
  const pending = [parseFragment(source, { sourceCodeLocationInfo: true, onParseError(error) {
    if (notices.length < MAX_NOTICES) notices.push({ line: error.startLine, text: error.code, error: true });
  } })];
  let elements = 0;
  const listing = [];
  while (pending.length && notices.length < MAX_NOTICES) {
    const node = pending.pop();
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
    if (!node.tagName) continue;
    elements++;
    const line = node.sourceCodeLocation?.startLine || 1;
    if (listing.length < 500) listing.push(line + '  <' + node.tagName + '>');
    if (node.tagName === 'script' || node.attrs.some(attribute => attribute.name.startsWith('on'))) {
      firstScript ??= line;
    }
    if (node.tagName === 'style') {
      for (const child of node.childNodes) notices.push(...checkStyles(child.value, child.sourceCodeLocation.startLine));
    }
    const style = node.attrs.find(attribute => attribute.name === 'style');
    if (style) notices.push(...checkStyles(style.value, line, 'declarationList'));
  }
  if (firstScript && notices.length < MAX_NOTICES) {
    notices.push({ line: firstScript, text: 'Security · Scripts and event handlers are disabled in the preview.' });
  }
  return { notices: notices.slice(0, MAX_NOTICES).sort((left, right) => left.line - right.line), elements, listing: listing.join('\n') };
}
