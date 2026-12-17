/*
 * Create Pillar — Embedded Dashboard & Visualization Tools
 * What it does: Hosts embedded charting, graphing, diagram, and visual board
 * tools (RAWGraphs, Desmos, Mermaid Live, Excalidraw, Vega) inside one page.
 * Branch: pillar/create (merges to main)
 * Connects to: ./dashboards.html, ./fullscreen.js, ./i18n.js
 */

import { fullscreenControl } from './fullscreen.js';
import { t } from './i18n.js';

const dashboardTools = {
  rawgraphs: {
    name: 'RAWGraphs',
    url: 'https://app.rawgraphs.io/',
    note: 'Paste CSV, TSV, or spreadsheet data and build 30+ charts with SVG or PNG export.',
  },
  desmos: {
    name: 'Desmos',
    url: 'https://www.desmos.com/calculator',
    note: 'Plot interactive graphs, equations, sliders, and live data tables.',
  },
  mermaid: {
    name: 'Mermaid Live',
    url: 'https://mermaid.live/',
    note: 'Create flowcharts, Gantt timelines, pie charts, XY charts, and live diagrams from text.',
  },
  excalidraw: {
    name: 'Excalidraw',
    url: 'https://excalidraw.com/',
    note: 'Sketch visual dashboards, mind maps, and layout boards on an infinite canvas.',
  },
  vega: {
    name: 'Vega Editor',
    url: 'https://vega.github.io/editor/',
    note: 'Design interactive multi-chart data dashboards with Vega and Vega-Lite.',
  },
};

const embedSection = document.querySelector('#creative-embed');
const embedMount = document.querySelector('#creative-embed-mount');
const embedTitle = document.querySelector('#dashboard-embed-title');
const embedNote = document.querySelector('#dashboard-embed-note');
const externalLink = document.querySelector('#dashboard-embed-link');
const exitFullscreen = fullscreenControl(embedSection, document.querySelector('#dashboard-embed-expand'));
const toolButtons = [...document.querySelectorAll('[data-dashboard-app]')];

let activeButton = null;

function closeTool(restoreFocus = false) {
  exitFullscreen();
  embedMount.replaceChildren();
  embedSection.hidden = true;
  for (const button of toolButtons) button.setAttribute('aria-pressed', 'false');
  if (restoreFocus) activeButton?.focus();
  activeButton = null;
}

function openTool(button, focusHeading = true) {
  const key = button.dataset.dashboardApp;
  const tool = dashboardTools[key];
  if (!tool) return;

  const frame = document.createElement('iframe');
  frame.title = tool.name;
  frame.src = tool.url;
  frame.loading = 'lazy';
  frame.allow = 'fullscreen; clipboard-read; clipboard-write';
  frame.referrerPolicy = 'no-referrer';
  frame.sandbox = 'allow-scripts allow-same-origin allow-downloads allow-forms allow-modals';

  embedMount.replaceChildren(frame);
  embedTitle.textContent = tool.name;
  embedNote.textContent = t(tool.note);
  externalLink.href = tool.url;
  externalLink.textContent = t('Open {app} in a new tab', { app: tool.name });

  for (const item of toolButtons) item.setAttribute('aria-pressed', String(item === button));
  activeButton = button;
  embedSection.hidden = false;
  // Loading the default tool should leave the picker in view.
  if (focusHeading) {
    embedSection.scrollIntoView({ block: 'nearest' });
    embedTitle.focus();
  }
}

for (const button of toolButtons) {
  button.addEventListener('click', () => openTool(button, true));
}

document.querySelector('#dashboard-embed-close')?.addEventListener('click', () => {
  closeTool(true);
});

const defaultButton = toolButtons.find((button) => button.dataset.dashboardApp === 'rawgraphs') || toolButtons[0];
if (defaultButton) openTool(defaultButton, false);
