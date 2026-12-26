/*
 * What it does: Gives remote users a shortcut to Pip and a way through the wardrobe.
 * Branch: main
 * Connects to: ./pip.js, ./access-tools.js
 */
export function connectRemote(helper) {
  const root = document.documentElement;
  // Android TV identifies itself in the native app. Other TV browsers can opt in with ?tv=1.
  const television = navigator.userAgent.includes('LCPC-TV') || new URLSearchParams(location.search).get('tv') === '1';
  try {
    if (television) sessionStorage.setItem('lcpc:tv', 'on');
    if (new URLSearchParams(location.search).get('tv') === '0') sessionStorage.removeItem('lcpc:tv');
    if (sessionStorage.getItem('lcpc:tv')) root.dataset.television = '';
  } catch { /* One page still works without storage. */ }
  if (television) root.dataset.television = '';
  if (!root.hasAttribute('data-television')) return;
  root.dataset.remoteNavigation = '';
  if (document.activeElement === document.body) helper.focus({ preventScroll: true });
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    const panel = document.querySelector('#pip-panel[open]');
    if (!panel) {
      if (event.key === 'ColorF0Red' || event.key === 'F2') {
        event.preventDefault();
        helper.click();
      }
      return;
    }
    if (event.key === 'GoBack' || event.key === 'BrowserBack') {
      event.preventDefault();
      panel.close();
      return;
    }
    // Leave left and right to text editing. Up and down always reach the next field.
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const items = [...panel.querySelectorAll('button:enabled,a,input,select')];
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    const index = items.indexOf(document.activeElement);
    items[(index + direction + items.length) % items.length].focus();
  }, true);
}
