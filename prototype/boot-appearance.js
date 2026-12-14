/* Synchronous pre-paint appearance boot script: prevents theme/layout flash between pages. */
(() => {
  const html = document.documentElement;
  const PRESETS = {
    original: { canvas: '#f5f0e6', surface: '#fdfbf7', accent: '#3f528c', secondary: '#c46d50', rail: '#ede6d8' },
    'nordic-fjord': { canvas: '#1b2330', surface: '#242f40', accent: '#6ec6ca', secondary: '#e5b869', rail: '#151c27' },
    'kyoto-matcha': { canvas: '#151d17', surface: '#1f2a22', accent: '#93c47d', secondary: '#e08e6d', rail: '#101712' },
    'espresso-vinyl': { canvas: '#1f1814', surface: '#2b221c', accent: '#e5a95e', secondary: '#d2765a', rail: '#17110e' },
    'plum-velvet': { canvas: '#1e1526', surface: '#2b1f36', accent: '#e091b5', secondary: '#e8c98f', rail: '#160f1d' },
    'abyssal-coral': { canvas: '#0e1a2b', surface: '#16263d', accent: '#f08a6c', secondary: '#6fd4c1', rail: '#0a1320' },
    'matcha-paper': { canvas: '#e7efe8', surface: '#f6faf6', accent: '#2b614e', secondary: '#b87d3b', rail: '#dce7de' },
    mediterranean: { canvas: '#f4efe4', surface: '#ffffff', accent: '#1e5b94', secondary: '#d4882a', rail: '#e9e2d2' },
    'sakura-ink': { canvas: '#f8eff1', surface: '#fff9fa', accent: '#8c3b5e', secondary: '#4b7a65', rail: '#f0e1e5' },
    'desert-clay': { canvas: '#f2e5d5', surface: '#fbf5ec', accent: '#a84a2d', secondary: '#2c7a7b', rail: '#e8d7c2' },
  };
  const ALIASES = {
    'deep-slate': 'nordic-fjord',
    'forest-dusk': 'kyoto-matcha',
    'warm-cocoa': 'espresso-vinyl',
    'soft-dusk': 'plum-velvet',
    midnight: 'abyssal-coral',
    'warm-sand': 'desert-clay',
    'misty-sage': 'matcha-paper',
    ocean: 'mediterranean',
    orchard: 'matcha-paper',
    sunset: 'sakura-ink',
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
  const inkFor = lum => (contrast(lum, 0) >= contrast(lum, 1) ? '#17151f' : '#f6f5f9');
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
    const tint = mixHex(palette.surface, palette.accent, 0.13);
    const secondary = palette.secondary || mixHex(palette.accent, surfaceInk, 0.25);
    const rail = palette.rail || mixHex(palette.canvas, palette.surface, 0.35);
    const props = {
      canvas: palette.canvas,
      surface: palette.surface,
      accent: palette.accent,
      secondary,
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
  const docked = layout === 'rail' || layout === 'bento';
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
