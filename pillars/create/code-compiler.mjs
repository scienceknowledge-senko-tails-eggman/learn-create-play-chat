/**
 * What it does: Checks JavaScript and web pages and builds a copy with recording points.
 * Branch: pillar/create
 * Connects to: ./compiler-worker.js, ./code-run.js
 */
import { parse } from 'acorn';
import { fullAncestor } from 'acorn-walk';
import { parseFragment } from 'parse5';
// The parser alone is much smaller than all of css-tree.
import parseStyles from 'css-tree/parser';

const MAX_NAMES = 20;
const MAX_NOTICES = 40;
const LOOPS = new Set(['WhileStatement', 'DoWhileStatement', 'ForStatement', 'ForOfStatement', 'ForInStatement']);
const EXITS = new Set(['ReturnStatement', 'ThrowStatement', 'BreakStatement', 'ContinueStatement']);
const COMPARISONS = new Set(['===', '!==', '==', '!=', '<', '>', '<=', '>=']);
const EQUALITIES = new Set(['===', '!==', '==', '!=']);
const GLOBAL_HOSTS = new Set(['window', 'globalThis', 'self']);

// A callback registered inside a loop runs later in its own function.
function insideLoop(parents, bodyOnly = false) {
  for (let i = parents.length - 2; i >= 0; i--) {
    const parent = parents[i];
    if (parent.params) return false;
    if (LOOPS.has(parent.type)) {
      if (!bodyOnly || parents[i + 1] === parent.body) return true;
    }
  }
  return false;
}

// A generator pauses at each yield, so its caller decides when the loop stops.
const LOOP_EXITS = new Set(['BreakStatement', 'ReturnStatement', 'ThrowStatement', 'YieldExpression']);

function hasLoopExit(body) {
  let found = false;
  fullAncestor(body, (child, state, parents) => {
    if (found || !LOOP_EXITS.has(child.type)) return;
    const holders = parents.slice(0, -1);
    // An exit inside another function does not stop this loop.
    if (holders.some(holder => holder.params)) return;
    // A break without a label only leaves the closest loop or switch.
    const staysInside = child.type === 'BreakStatement' && !child.label
      && holders.some(holder => LOOPS.has(holder.type) || holder.type === 'SwitchStatement');
    if (!staysInside) found = true;
  });
  return found;
}

function fixedMarkup(value) {
  let markup;
  if (value.type === 'Literal') markup = value.value;
  if (value.type === 'TemplateLiteral' && !value.expressions.length) markup = value.quasis[0].value.cooked;
  if (typeof markup !== 'string') return false;
  // Keep warning about embedded scripts and handlers even in a fixed template.
  return !checkPage(markup).notices.length;
}

function isStringExpression(node) {
  return (node?.type === 'Literal' && typeof node.value === 'string') || node?.type === 'TemplateLiteral';
}

function inspectSecurity(node, warn) {
  if (node.type === 'NewExpression' && node.callee?.name === 'Function') {
    warn('Security · Avoid running text as code.');
    return;
  }
  if (node.type === 'CallExpression') {
    const calleeName = node.callee?.name;
    const hostName = node.callee?.object?.name;
    const methodName = node.callee?.property?.name;
    if (['eval', 'Function'].includes(calleeName) || (GLOBAL_HOSTS.has(hostName) && ['eval', 'Function'].includes(methodName))) {
      warn('Security · Avoid running text as code.');
    }
    if ((['setTimeout', 'setInterval'].includes(calleeName) || (GLOBAL_HOSTS.has(hostName) && ['setTimeout', 'setInterval'].includes(methodName)))
      && isStringExpression(node.arguments[0])) {
      warn('Security · Pass a function to timers instead of text.');
    }
    if ((hostName === 'document' && ['write', 'writeln'].includes(methodName)) || methodName === 'insertAdjacentHTML') {
      warn('Security · Avoid inserting raw HTML directly.');
    }
    if (methodName === 'postMessage' && node.arguments[1]?.type === 'Literal' && node.arguments[1].value === '*') {
      warn('Security · Send messages to a specific origin instead of "*".');
    }
    if (GLOBAL_HOSTS.has(hostName) && methodName === 'open') {
      const features = node.arguments[2];
      const safe = features?.type === 'Literal' && typeof features.value === 'string' && features.value.includes('noopener');
      if (!safe) warn('Security · Add noopener when opening a new window.');
    }
  }
  if (node.type === 'AssignmentExpression') {
    const propertyName = node.left.property?.name || node.left.property?.value;
    if (['innerHTML', 'outerHTML'].includes(propertyName) && !fixedMarkup(node.right)) {
      warn('Security · Use textContent for plain text. Check where this HTML came from.');
    }
  }
}

function inspectQuality(node, notices) {
  const pushAt = (line, text) => {
    if (notices.length < MAX_NOTICES) notices.push({ line, text });
  };
  if (node.type === 'BinaryExpression' && COMPARISONS.has(node.operator)) {
    const leftName = node.left.type === 'Identifier' ? node.left.name : null;
    const rightName = node.right.type === 'Identifier' ? node.right.name : null;
    if (EQUALITIES.has(node.operator) && (leftName === 'NaN' || rightName === 'NaN')) {
      pushAt(node.loc.start.line, 'Quality · Use Number.isNaN() instead of comparing directly to NaN.');
    } else if (leftName && leftName === rightName) {
      pushAt(node.loc.start.line, 'Quality · Comparing a variable to itself always gives the same answer.');
    }
  }
  if (['IfStatement', 'WhileStatement', 'DoWhileStatement'].includes(node.type)
    && node.test?.type === 'AssignmentExpression') {
    pushAt(node.loc.start.line, 'Quality · Use === to compare inside a condition instead of =.');
  }
  if (node.type === 'ObjectExpression') {
    const seen = new Set();
    for (const property of node.properties) {
      if (property.type !== 'Property' || property.computed || property.kind !== 'init') continue;
      const key = property.key.type === 'Identifier' ? property.key.name : String(property.key.value);
      if (seen.has(key)) pushAt(property.loc.start.line, 'Quality · Duplicate key in this object.');
      seen.add(key);
    }
  }
  if (node.type === 'SwitchStatement') {
    const seen = new Set();
    for (const branch of node.cases) {
      if (branch.test?.type !== 'Literal') continue;
      const key = typeof branch.test.value + ':' + String(branch.test.value);
      if (seen.has(key)) pushAt(branch.loc.start.line, 'Quality · Duplicate case in this switch statement.');
      seen.add(key);
    }
  }
  if (node.type === 'BlockStatement' || node.type === 'SwitchCase') {
    const statements = node.type === 'BlockStatement' ? node.body : node.consequent;
    for (let i = 0; i < statements.length - 1; i++) {
      if (!EXITS.has(statements[i].type)) continue;
      const following = statements[i + 1];
      if (following.type !== 'FunctionDeclaration' && following.type !== 'EmptyStatement') {
        pushAt(following.loc.start.line, 'Quality · Code after return, throw, break, or continue never runs.');
        break;
      }
    }
  }
}

function inspectPerformance(node, parents, warn) {
  if (LOOPS.has(node.type) && insideLoop(parents)) {
    warn('Performance · Check how many times this inner loop runs.');
  }
  const endlessWhile = node.type === 'WhileStatement' && node.test.type === 'Literal' && Boolean(node.test.value);
  const endlessFor = node.type === 'ForStatement' && !node.test;
  if ((endlessWhile || endlessFor) && !hasLoopExit(node.body)) {
    warn('Performance · This loop has no stop condition.');
  }
  if (insideLoop(parents, true)) {
    const buildsRegex = node.type === 'NewExpression' && node.callee?.name === 'RegExp';
    const readsLayout = node.type === 'CallExpression'
      && (node.callee?.name === 'getComputedStyle' || node.callee?.property?.name === 'getComputedStyle');
    if (buildsRegex || readsLayout) {
      warn('Performance · Move repeated pattern or layout work outside the loop when possible.');
    }
  }
}

function inspectStatement(node, parents, notices) {
  if (notices.length >= MAX_NOTICES) return;
  const warn = text => {
    if (notices.length < MAX_NOTICES) notices.push({ line: node.loc.start.line, text });
  };
  inspectSecurity(node, warn);
  inspectQuality(node, notices);
  inspectPerformance(node, parents, warn);
}

function collectPatternNames(binding, names) {
  if (!binding || names.length >= MAX_NAMES) return;
  if (binding.type === 'Identifier') {
    names.push(binding.name);
  } else if (binding.type === 'AssignmentPattern') {
    collectPatternNames(binding.left, names);
  } else if (binding.type === 'RestElement') {
    collectPatternNames(binding.argument, names);
  } else if (binding.type === 'ArrayPattern') {
    for (const item of binding.elements) collectPatternNames(item, names);
  } else if (binding.type === 'ObjectPattern') {
    for (const property of binding.properties) {
      collectPatternNames(property.type === 'RestElement' ? property.argument : property.value, names);
    }
  }
}

function localNames(block, parent) {
  const names = [];
  for (const parameter of parent?.params || []) collectPatternNames(parameter, names);
  if (parent?.param) collectPatternNames(parent.param, names);
  if (parent?.init?.type === 'VariableDeclaration') {
    for (const declaration of parent.init.declarations) collectPatternNames(declaration.id, names);
  }
  if (parent?.left?.type === 'VariableDeclaration') collectPatternNames(parent.left.declarations[0].id, names);
  const statements = block.type === 'SwitchStatement' ? block.cases.flatMap(branch => branch.consequent) : block.body;
  // A short loop body is one statement, so there is no list to read.
  for (const statement of Array.isArray(statements) ? statements : []) {
    if (names.length >= MAX_NAMES) break;
    if (statement.type !== 'VariableDeclaration') continue;
    for (const declaration of statement.declarations) collectPatternNames(declaration.id, names);
  }
  return names;
}

function functionLabel(parents, blockIndex) {
  const parent = parents[blockIndex - 1];
  if (!parent?.params) return null;
  if (parent.id?.name) return parent.id.name;
  const holder = parents[blockIndex - 2];
  if (holder?.type === 'VariableDeclarator' && holder.id?.type === 'Identifier') return holder.id.name;
  if ((holder?.type === 'MethodDefinition' || holder?.type === 'Property') && !holder.computed && holder.key?.type === 'Identifier') {
    return holder.key.name;
  }
  if (holder?.type === 'AssignmentExpression') {
    if (holder.left?.type === 'Identifier') return holder.left.name;
    if (holder.left?.type === 'MemberExpression' && !holder.left.computed && holder.left.property?.type === 'Identifier') {
      return holder.left.property.name;
    }
  }
  return 'callback';
}

function describeScope(parents, scopes, debug) {
  const names = new Set();
  let label;
  for (let i = parents.length - 1; i >= 0; i--) {
    const block = parents[i];
    // A loop without braces has no block, so its own names count as the closest ones.
    const isShortLoop = i === parents.length - 1 && LOOPS.has(block.type);
    if (!isShortLoop && !['Program', 'BlockStatement', 'SwitchStatement'].includes(block.type)) continue;
    const parent = isShortLoop ? block : parents[i - 1];
    const foundLabel = isShortLoop ? null : functionLabel(parents, i);
    if (foundLabel) label ??= foundLabel;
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

// Finds the short bodies written without braces, as in "if (ready) start(); else wait();".
function shortBodies(node) {
  const bodies = node.type === 'IfStatement' ? [node.consequent, node.alternate] : LOOPS.has(node.type) ? [node.body] : [];
  return bodies.filter(body => body && !['BlockStatement', 'EmptyStatement', 'FunctionDeclaration'].includes(body.type)
    // "else if" already gets a step for the first "if" of the chain.
    && !(body === node.alternate && body.type === 'IfStatement'));
}

// Insert only between complete statements. Never split a string, directive or if/else pair.
function recordingPoints(tree, notices, debug) {
  const points = [];
  const scopes = new Map();
  fullAncestor(tree, (node, state, parents) => {
    inspectStatement(node, parents, notices);
    const isList = ['Program', 'BlockStatement', 'SwitchCase'].includes(node.type);
    const statements = isList ? (node.type === 'SwitchCase' ? node.consequent : node.body) : shortBodies(node);
    if (!statements.length) return;
    const { names, label } = describeScope(parents, scopes, debug);
    for (const statement of statements) {
      if (statement.directive || statement.type === 'EmptyStatement') continue;
      const point = { start: statement.start, line: statement.loc.start.line, names: [...names], label, type: statement.type };
      // A short body needs braces to hold both the recording call and the statement.
      if (!isList) point.end = statement.end;
      points.push(point);
    }
  });
  notices.sort((left, right) => left.line - right.line);
  return points.sort((left, right) => left.start - right.start);
}

function instrument(source, points) {
  let hook = 'lcpcRecordStep';
  while (source.includes(hook)) hook += '_';
  const inserts = points.map(({ start, end, line, label, names }) => {
    const readers = names.map(name => '[' + JSON.stringify(name) + ',()=>' + name + ']');
    const call = hook + '(' + line + ',' + JSON.stringify(label) + ',[' + readers.join(',') + ']);';
    return { place: start, order: 1, text: (end ? '{' : ';') + call };
  });
  // When one statement touches the next, the closing brace comes first.
  for (const { end } of points) if (end) inserts.push({ place: end, order: 0, text: '}' });
  inserts.sort((left, right) => left.place - right.place || left.order - right.order);
  const parts = [];
  let start = 0;
  for (const { place, text } of inserts) {
    parts.push(source.slice(start, place), text);
    start = place;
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

// Browsers ignore spaces and line breaks inside a scheme, so "java script:" can still run.
const HIDDEN_CHARACTERS = /[\u0000-\u0020]+/g;
const LINK_NAMES = ['href', 'src', 'action', 'formaction'];
// These only show or play their data, so data: is safe there.
const MEDIA_TAGS = new Set(['img', 'image', 'audio', 'video', 'source', 'track']);

function hasUnsafeLink(tagName, attributes) {
  const schemes = MEDIA_TAGS.has(tagName) ? ['javascript:', 'vbscript:'] : ['javascript:', 'vbscript:', 'data:'];
  return LINK_NAMES.some(name => {
    const target = (attributes.get(name) || '').replace(HIDDEN_CHARACTERS, '').toLowerCase();
    return schemes.some(scheme => target.startsWith(scheme));
  });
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
  const seenIds = new Set();
  const pending = [parseFragment(source, { sourceCodeLocationInfo: true, onParseError(error) {
    if (notices.length < MAX_NOTICES) notices.push({ line: error.startLine, text: error.code, error: true });
  } })];
  let elements = 0;
  const listing = [];
  while (pending.length && notices.length < MAX_NOTICES) {
    const node = pending.pop();
    // The parts of a <template> are kept apart from its other children.
    if (node.content) pending.push(node.content);
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--) pending.push(node.childNodes[i]);
    if (!node.tagName) continue;
    elements++;
    const line = node.sourceCodeLocation?.startLine || 1;
    if (listing.length < 500) listing.push(line + '  <' + node.tagName + '>');
    const attributes = new Map(node.attrs.map(attribute => [attribute.name.toLowerCase(), attribute.value]));
    if (node.tagName === 'script' || node.attrs.some(attribute => attribute.name.toLowerCase().startsWith('on'))) {
      firstScript ??= line;
    }
    if (attributes.has('id')) {
      const elementId = attributes.get('id');
      if (elementId && seenIds.has(elementId)) {
        notices.push({ line, text: 'Quality · Duplicate id attribute on this page.' });
      }
      if (elementId) seenIds.add(elementId);
    }
    if (attributes.get('target') === '_blank') {
      const tokens = (attributes.get('rel') || '').toLowerCase().split(/\s+/);
      if (!tokens.includes('noopener')) {
        notices.push({ line, text: 'Security · Add rel="noopener" when opening a new tab.' });
      }
    }
    if (hasUnsafeLink(node.tagName, attributes)) {
      notices.push({ line, text: 'Security · Avoid javascript:, vbscript:, or data: links.' });
    }
    if (node.tagName === 'iframe' && !(attributes.get('title') || '').trim()) {
      notices.push({ line, text: 'Quality · Add a title attribute to describe this frame.' });
    }
    if (node.tagName === 'style') {
      for (const child of node.childNodes) {
        if (typeof child.value === 'string') {
          notices.push(...checkStyles(child.value, child.sourceCodeLocation?.startLine || line));
        }
      }
    }
    const style = attributes.get('style');
    if (style) notices.push(...checkStyles(style, line, 'declarationList'));
  }
  if (firstScript && notices.length < MAX_NOTICES) {
    notices.push({ line: firstScript, text: 'Security · Scripts and event handlers are disabled in the preview.' });
  }
  return { notices: notices.slice(0, MAX_NOTICES).sort((left, right) => left.line - right.line), elements, listing: listing.join('\n') };
}
