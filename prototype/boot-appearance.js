/* Synchronous pre-paint appearance boot script: prevents theme/layout flash between pages. */
(() => {
  const html = document.documentElement;
  const PRESETS = {
    original: { canvas: '#f6f8fc', surface: '#ffffff', accent: '#2653c7', secondary: '#2653c7', extra: '#1f6e48', rail: '#edf1f8' },
    'black-white': { canvas: '#101012', surface: '#1b1b1f', accent: '#f4f4f6', secondary: '#a8a8b3', extra: '#d4d4dc', rail: '#08080a' },
    red: { canvas: '#2b0912', surface: '#45111f', accent: '#e8565e', secondary: '#f5a6ac', extra: '#c72c41', rail: '#1e060c' },
    green: { canvas: '#e4f2e8', surface: '#f4fbf6', accent: '#1f6e48', secondary: '#489f71', extra: '#145235', rail: '#d5eadb' },
    'red-yellow': { canvas: '#2c130d', surface: '#421d14', accent: '#f0c24b', secondary: '#e25b4a', extra: '#f7d97e', rail: '#1f0d09' },
    'blue-purple': { canvas: '#10162e', surface: '#1b2447', accent: '#64a9ff', secondary: '#b78bfa', extra: '#8ec5ff', rail: '#0b0f22' },
    'yellow-brown': { canvas: '#f9ecc4', surface: '#fffdf5', accent: '#6b4121', secondary: '#c88726', extra: '#8f5b2e', rail: '#f2dfaa' },
    'blue-green': { canvas: '#0b1c24', surface: '#132e3a', accent: '#3ed19a', secondary: '#64b6e8', extra: '#2ea884', rail: '#07141a' },
    'pink-blue': { canvas: '#f8e5ee', surface: '#ffffff', accent: '#bf3270', secondary: '#2974cc', extra: '#228b72', rail: '#f2d4e3' },
    'black-orange-blue': { canvas: '#13151b', surface: '#1e222c', accent: '#f08c3a', secondary: '#5ba6f5', extra: '#e8c568', rail: '#0d0e13' },
  };
  const ALIASES = {
    'synth-dusk': 'blue-purple',
    'forest-hearth': 'blue-green',
    'obsidian-gold': 'black-white',
    'nordic-aurora': 'blue-green',
    'terracotta-night': 'red-yellow',
    'bauhaus-pop': 'original',
    'matcha-zen': 'green',
    'pastel-candy': 'pink-blue',
    'retro-paper': 'yellow-brown',
    'nordic-fjord': 'blue-green',
    'kyoto-matcha': 'green',
    'espresso-vinyl': 'red-yellow',
    'plum-velvet': 'blue-purple',
    'abyssal-coral': 'black-orange-blue',
    'deep-slate': 'black-white',
    'forest-dusk': 'blue-green',
    'warm-cocoa': 'red-yellow',
    'soft-dusk': 'blue-purple',
    midnight: 'blue-purple',
    'warm-sand': 'yellow-brown',
    'misty-sage': 'green',
    ocean: 'original',
    orchard: 'green',
    sunset: 'pink-blue',
  };
  const VALID_LAYOUTS = new Set(['sanctuary', 'bento', 'dock', 'editorial', 'rail']);
  const A11Y_FLAGS = [
    'high-contrast', 'reduced-motion', 'large-text',
    'reading-spacing', 'readable-font', 'strong-focus',
  ];

  const read = key => {
    try { return localStorage.getItem(key); } catch { return null; }
  };
  const hexLuminance = hex => {
    const parts = hex.slice(1).match(/../g);
    if (!parts) return 0.5;
    const c = parts.map(v => {
      const n = Number.parseInt(v, 16) / 255;
      return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
    });
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  };
  const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const inkFor = lum => (contrast(lum, 0) >= contrast(lum, 1) ? '#141418' : '#f7f7fa');
  const mixHex = (base, accent, weight) => {
    const b = base.slice(1).match(/../g);
    const a = accent.slice(1).match(/../g);
    if (!b || !a) return base;
    return '#' + b.map((ch, idx) => {
      const mixed = Math.round(Number.parseInt(ch, 16) * (1 - weight) + Number.parseInt(a[idx], 16) * weight);
      return mixed.toString(16).padStart(2, '0');
    }).join('');
  };
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

  function resolvePalette(personal) {
    const rawId = personal && typeof personal.id === 'string' ? personal.id : 'original';
    if (rawId === 'custom' && isHex(personal.canvas) && isHex(personal.surface) && isHex(personal.accent)) {
      return { id: 'custom', palette: personal };
    }
    const id = Object.hasOwn(ALIASES, rawId) ? ALIASES[rawId] : rawId;
    if (id !== 'original' && Object.hasOwn(PRESETS, id)) {
      return { id, palette: PRESETS[id] };
    }
    return null;
  }

  function applyPalette(id, palette) {
    const canvasL = hexLuminance(palette.canvas);
    const surfaceL = hexLuminance(palette.surface);
    const accentL = hexLuminance(palette.accent);
    const surfaceInk = inkFor(surfaceL);
    const tint = mixHex(palette.surface, palette.accent, 0.14);
    const secondary = palette.secondary || mixHex(palette.accent, surfaceInk, 0.25);
    const extra = palette.extra || secondary;
    const rail = palette.rail || mixHex(palette.canvas, palette.surface, 0.35);
    const props = {
      canvas: palette.canvas,
      surface: palette.surface,
      accent: palette.accent,
      secondary,
      extra,
      rail,
      'canvas-ink': inkFor(canvasL),
      'surface-ink': surfaceInk,
      'accent-ink': inkFor(accentL),
      'canvas-link': contrast(canvasL, accentL) >= 4.5 ? palette.accent : inkFor(canvasL),
      'surface-link': contrast(surfaceL, accentL) >= 4.5 ? palette.accent : surfaceInk,
      tint: contrast(hexLuminance(tint), hexLuminance(surfaceInk)) >= 4.5 ? tint : palette.surface,
      bg: tint,
      scheme: contrast(canvasL, 0) < contrast(canvasL, 1) ? 'dark' : 'light',
    };
    html.dataset.siteTheme = id;
    for (const [k, v] of Object.entries(props)) html.style.setProperty(`--theme-${k}`, v);
    html.style.backgroundColor = palette.canvas;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.canvas);
  }

  for (const flag of A11Y_FLAGS) {
    if (read(`one-step:accessibility:${flag}`) === 'on') html.setAttribute(`data-${flag}`, '');
  }

  const savedLayout = read('lcpc:site-layout');
  const layout = savedLayout && VALID_LAYOUTS.has(savedLayout) ? savedLayout : 'sanctuary';
  const focusOn = read('lcpc:sensory-focus') === 'on';
  html.dataset.siteLayout = layout;
  html.setAttribute('data-workspace-ready', '');
  if (focusOn) html.setAttribute('data-focus-mode', '');

  const isWide = typeof matchMedia === 'function' && matchMedia('(min-width: 1180px)').matches;
  const docked = layout === 'rail';
  let navPrefs = {};
  try { navPrefs = JSON.parse(read('lcpc:workspace-nav-v3') || '{}') || {}; } catch { navPrefs = {}; }
  const devPrefs = navPrefs[isWide ? 'wide' : 'narrow'] || {};
  const wantSidebar = !focusOn && (typeof devPrefs.sidebar === 'boolean' ? devPrefs.sidebar : (isWide && docked));
  if (wantSidebar) html.setAttribute('data-workspace-sidebar', '');
  if (!focusOn && devPrefs.header === true) html.setAttribute('data-workspace-header', '');

  if (!html.hasAttribute('data-high-contrast')) {
    let savedThemes = null;
    try { savedThemes = JSON.parse(read('lcpc:themes') || 'null'); } catch { savedThemes = null; }
    const resolved = resolvePalette(savedThemes?.personal);
    if (resolved) applyPalette(resolved.id, resolved.palette);
  }
})();
