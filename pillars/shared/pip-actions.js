/*
 * What it does: Lets someone choose an exact page control for Pip or select a word by pointing.
 * Branch: main
 * Connects to: ./pip-panel.js, ./pip.js
 */
import { t } from './i18n.js';

function labelFor(control) {
  return (control.getAttribute('aria-label') || control.innerText || control.title || '').trim();
}

function isVisibleControl(control) {
  if (typeof control.checkVisibility === 'function') {
    return control.checkVisibility({ visibilityProperty: true });
  }
  return getComputedStyle(control).visibility === 'visible';
}

export function addControls(panel) {
  const chooser = document.createElement('select');
  chooser.setAttribute('aria-label', t('Page controls'));
  chooser.add(new Option(t('Choose a button or link'), ''));
  const controls = [];
  const selector = 'button,a[href],summary,[role="button"],[role="tab"],[role="treeitem"]';
  for (const control of document.querySelectorAll(selector)) {
    if (control.id === 'pip-helper' || control.matches(':disabled,[aria-disabled="true"]')
      || control.closest('[inert],[aria-hidden="true"]')) continue;
    const title = labelFor(control);
    if (!title || !control.getClientRects().length) continue;
    const bounds = control.getBoundingClientRect();
    if (bounds.bottom < 0 || bounds.top > innerHeight || bounds.right < 0 || bounds.left > innerWidth) continue;
    if (!isVisibleControl(control)) continue;
    chooser.add(new Option(title, String(controls.length)));
    controls.push(control);
  }
  const press = document.createElement('button');
  press.textContent = t('Press');
  press.disabled = true;
  chooser.onchange = () => { press.disabled = !chooser.value; };
  press.onclick = () => {
    const target = controls[Number(chooser.value)];
    if (!target?.isConnected || !target.getClientRects().length || target.matches(':disabled,[aria-disabled="true"]')) return;
    if (labelFor(target) !== chooser.selectedOptions[0].textContent) return;
    panel.close();
    target.focus({ preventScroll: true });
    target.click();
  };
  const row = document.createElement('div');
  row.className = 'pip-actions';
  row.append(chooser, press);
  panel.append(row);
}

export function selectWord(event) {
  if (event.target.closest('input,textarea,[contenteditable],select,canvas,video,a,button,summary')) return;
  const { clientX, clientY } = event;
  const caret = document.caretPositionFromPoint?.(clientX, clientY);
  const range = caret ? null : document.caretRangeFromPoint?.(clientX, clientY);
  const node = caret?.offsetNode ?? range?.startContainer;
  const offset = caret?.offset ?? range?.startOffset;
  if (node?.nodeType !== Node.TEXT_NODE || !event.target.contains(node)) return;
  const words = new Intl.Segmenter(document.documentElement.lang, { granularity: 'word' });
  const word = words.segment(node.data).containing(offset);
  if (!word?.isWordLike) return;
  const selected = document.createRange();
  selected.setStart(node, word.index);
  selected.setEnd(node, word.index + word.segment.length);
  const selection = getSelection();
  selection.removeAllRanges();
  selection.addRange(selected);
}
