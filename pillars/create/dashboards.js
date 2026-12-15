/*
 * Create Pillar — Visual Dashboards & Charts
 * What it does: Builds interactive SVG charts and data tables from lesson
 * datasets or uploaded files, with offline saving.
 * Branch: pillar/create (merges to main)
 * Connects to: ./lesson-datasets.json, ./offline-sync.js, ./api.js
 */

import { request } from './api.js';
import { t } from './i18n.js';
import { savedWork, keepWork, supportsSync } from './offline-sync.js';
import { saveFile } from './study-tools.js';

const byId = id => document.getElementById(id);
const svgNS = 'http://www.w3.org/2000/svg';
const maxRows = 300;
const maxColumns = 16;
const plain = value => String(value ?? '').slice(0, 250);
const start = () => [['Label','Value'],['',''],['',''],['','']];
let rows = start();
let datasets;
let chart;

function status(message) {
  byId('sheet-status').textContent = t(message);
}
function parseCsv(text, separator) {
  const result = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i+1] === '"') { field += char; i++; }
      else if (quoted || !field) quoted = !quoted;
      else field += char;
    } else if (!quoted && (char === '\n' || char === separator)) {
      if (row.length < maxColumns) row.push(plain(field.replace(/\r$/, '')));
      field = '';
      if (char === '\n') {
        if (result.length >= maxRows) break;
        result.push(row.slice(0,maxColumns));
        row = [];
      }
    } else if (field.length < 251) field += char;
  }
  if (quoted) throw new Error('A quoted CSV field was not closed.');
  if (row.length || field) result.push([...row,plain(field)].slice(0,maxColumns));
  if (!result.length) throw new Error('Choose a spreadsheet with at least one row.');
  return result.slice(0,maxRows);
}

function columns() { return Math.min(maxColumns, Math.max(2,...rows.map(row => row.length))); }
function colName(index) { return String.fromCharCode(65 + index); }
function address(value) {
  const match = /^([A-P])(\d{1,3})$/i.exec(value);
  if (!match) return null;
  return [Number(match[2])-1, match[1].toUpperCase().charCodeAt(0)-65];
}
function cellValues() {
  const current = new Set();
  const cache = new Map();
  function evaluate(row, column) {
    const raw = plain(rows[row]?.[column]);
    if (!raw.startsWith('=')) return raw;
    const id = row + ':' + column;
    if (cache.has(id)) return cache.get(id);
    if (current.has(id) || current.size > 24) return '';
    current.add(id);
    const value = formula(raw.slice(1).trim());
    current.delete(id);
    cache.set(id, value);
    return value;
  }
  function formula(expr) {
    const reference = address(expr);
    if (reference) return evaluate(...reference);
    const match = /^(SUM|AVERAGE|MIN|MAX)\(([A-P]\d{1,3}):([A-P]\d{1,3})\)$/i.exec(expr);
    if (!match) return '';
    const [r1,c1] = address(match[2]);
    const [r2,c2] = address(match[3]);
    if (r2 < r1 || c2 < c1 || (r2-r1+1)*(c2-c1+1) > 300) return '';
    const values = [];
    for (let r=r1; r<=r2; r++) for (let c=c1; c<=c2; c++) {
      const value = evaluate(r,c);
      if (value.trim() && Number.isFinite(Number(value))) values.push(Number(value));
    }
    if (!values.length) return '';
    const op = match[1].toUpperCase();
    if (op === 'MIN') return String(Math.min(...values));
    if (op === 'MAX') return String(Math.max(...values));
    const sum = values.reduce((acc,value) => acc + value,0);
    return Number.isFinite(sum) ? String(op === 'AVERAGE' ? sum / values.length : sum) : '';
  }
  return evaluate;
}

function svg(tag, attributes, text) {
  const node = document.createElementNS(svgNS,tag);
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  if (text !== undefined) node.textContent = text;
  return node;
}
function drawChart() {
  const parent = byId('chart-image');
  const caption = byId('chart-description');
  parent.replaceChildren();
  const label = Number(byId('chart-labels').value);
  const value = Number(byId('chart-values').value);
  const cellValue = cellValues();
  const all = rows.slice(1).map((row,i) => ({
    label:cellValue(i+1,label) || String(i+1),
    raw:cellValue(i+1,value),
  })).filter(item => item.raw.trim() && Number.isFinite(Number(item.raw)));
  const points = all.slice(0,16);
  chart = undefined;
  byId('chart-download').disabled = !points.length;
  if (!points.length) {
    caption.textContent = t('Add numbers to the selected value column to see a chart.');
    return;
  }
  const numbers = points.map(point => Number(point.raw));
  const low = Math.min(0,...numbers);
  const high = Math.max(0,...numbers) || 1;
  const bound = Math.max(Math.abs(low), Math.abs(high));
  const scale = number => 240 - 210 * (number / bound - low / bound) / (high / bound - low / bound);
  const width = 630 / points.length;
  const type = byId('chart-type').value;
  const coords = numbers.map((number,i) => [48 + width * (i + .5),scale(number)]);
  const name = plain(rows[0][value]) || t('Values');
  chart = svg('svg', {xmlns:svgNS,viewBox:'0 0 720 300',role:'img','aria-label':name});
  chart.append(svg('rect',{width:720,height:300,fill:'#faf5ff'}),
    svg('line',{x1:48,x2:680,y1:scale(0),y2:scale(0),stroke:'#63517c','stroke-width':2}));
  if (type === 'line') chart.append(svg('polyline',{points:coords.map(pair=>pair.join(',')).join(' '),fill:'none',stroke:'#6442aa','stroke-width':4}));
  for (const [i,[x,y]] of coords.entries()) {
    const item = type === 'bar' ? svg('rect',{
      x:x-width*.31,y:Math.min(y,scale(0)),width:width*.62,height:Math.max(2,Math.abs(scale(0)-y)),rx:4,fill:'#7450bd',
    }) : svg('circle',{cx:x,cy:y,r:5,fill:'#3c177e'});
    item.append(svg('title',{},points[i].label+' · '+points[i].raw));
    chart.append(item,svg('text',{x,y:271,'text-anchor':'middle','font-size':points.length>8 ? 10 : 13,fill:'#2f2046'},
      points[i].label.slice(0,points.length>8 ? 7 : 15)));
  }
  chart.append(svg('text',{x:10,y:32,fill:'#2f2046','font-size':13},String(high)),
    svg('text',{x:10,y:245,fill:'#2f2046','font-size':13},String(low)));
  parent.append(chart);
  caption.textContent = t('{title} · Showing {shown} of {count} values', {title:name,shown:points.length,count:all.length});
}
function render() {
  const count = columns();
  for (const id of ['chart-labels','chart-values']) {
    const box = byId(id);
    const old = box.value;
    box.replaceChildren(...Array.from({length:count},(_,i)=>new Option(plain(rows[0][i]) || colName(i),i)));
    box.value = old !== '' && Number(old)<count ? old : id === 'chart-labels' ? 0 : 1;
  }
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  const body = table.createTBody();
  for (const [row, cells] of rows.entries()) {
    const line = row ? body.insertRow() : head;
    const number = document.createElement('th');
    number.scope = 'row';
    number.textContent = String(row + 1);
    line.append(number);
    for (let i = 0; i < count; i++) {
      const cell = document.createElement(row ? 'td' : 'th');
      if (!row) cell.scope = 'col';
      const input = document.createElement('input');
      input.value = plain(cells[i]);
      input.maxLength = 250;
      input.setAttribute('aria-label',colName(i)+(row+1));
      input.addEventListener('input', () => {
        cells[i] = input.value;
        if (!row) {
          for (const id of ['chart-labels','chart-values']) byId(id).options[i].text = input.value || colName(i);
        }
        drawChart();
      });
      cell.append(input);
      line.append(cell);
    }
  }
  byId('sheet-grid').replaceChildren(table);
  byId('sheet-add-row').disabled = rows.length >= maxRows;
  byId('sheet-add-column').disabled = count >= maxColumns;
  drawChart();
}
byId('sheet-add-row').addEventListener('click',() => { rows.push(Array(columns()).fill('')); render(); });
byId('sheet-add-column').addEventListener('click',() => { rows[0][columns()] = ''; render(); });
byId('sheet-new').addEventListener('click',() => { rows=start(); render(); });
for (const id of ['chart-type','chart-labels','chart-values']) byId(id).addEventListener('change',drawChart);
byId('sheet-file').addEventListener('change', async () => {
  const file = byId('sheet-file').files[0];
  if (!file) return;
  try {
    if (file.size > 1024 * 1024) throw new Error('Choose a CSV or TSV file up to 1 MiB.');
    rows = parseCsv((await file.text()).replace(/^\uFEFF/,''),file.name.toLowerCase().endsWith('.tsv') ? '\t' : ',');
    render();
    status('Spreadsheet imported.');
  } catch (error) {
    status(error.message);
  }
});
byId('sheet-download').addEventListener('click',() => {
  const cellValue = cellValues();
  const text = rows.map((_,r) => Array.from({length:columns()},(_,c) => {
    const value = cellValue(r,c);
    const safe = /^[=+@-]/.test(value.trimStart()) && !Number.isFinite(Number(value)) ? "'" + value : value;
    return '"' + safe.replace(/"/g,'""') + '"';
  }).join(',')).join('\r\n');
  saveFile(new Blob([text],{ type:'text/csv' }),'dashboard.csv');
});
byId('chart-download').addEventListener('click',() => {
  if (chart) saveFile(new Blob([new XMLSerializer().serializeToString(chart)],{ type:'image/svg+xml' }),'dashboard.svg');
});
byId('sheet-save').hidden = !supportsSync;
byId('sheet-save').addEventListener('click',async () => {
  try {
    await request('/api/session',{});
    await keepWork('dashboard-draft',rows);
    status('Spreadsheet saved on this device.');
  } catch (error) { status(error.message); }
});
const lesson = new URLSearchParams(location.search).get('lesson');
function selectData(id) {
  if (!datasets?.[id]) return;
  rows = datasets[id].map(row => row.map(value => typeof value === 'string' ? t(value) : plain(value)));
  render();
  status('Example data for this lesson.');
}
byId('lesson-data').addEventListener('change',event => selectData(event.target.value));
Promise.all(['./lessons.json','./lesson-datasets.json'].map(path=>fetch(path).then(res=>res.json())))
  .then(([lessons,data]) => {
    datasets = data;
    const picker = byId('lesson-data');
    for (const item of lessons) if (data[item.id]) picker.add(new Option(t(item.subject),item.id));
    if (lesson && data[lesson]) { picker.value=lesson; selectData(lesson); }
  }).catch(() => {});
if (supportsSync && !lesson) {
  request('/api/session',{}).then(() => savedWork('dashboard-draft')).then(saved => {
    if (Array.isArray(saved) && saved.length && rows.length===4 && rows.every((row,i) => row.join()===start()[i].join())) {
      rows=saved;
      render();
    }
  }).catch(() => {});
}
render();
