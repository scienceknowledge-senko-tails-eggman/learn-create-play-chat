/* Synchronous pre-paint appearance boot script: prevents theme/layout flash between pages. */
(() => {
  const html = document.documentElement;
  const PRESETS = {
    original: { canvas: '#f5f0e6', surface: '#fdfbf7', accent: '#3f528c', secondary: '#c46d50', rail: '#ede6d8' },
    'synth-dusk': { canvas: '#120b24', surface: '#1d1338', accent: '#ff5ca8', secondary: '#3ce8d8', rail: '#0d071b' },
    'forest-hearth': { canvas: '#131b15', surface: '#1c281f', accent: '#e8a44c', secondary: '#6fb583', rail: '#0e1510' },
    'obsidian-gold': { canvas: '#0b0b0d', surface: '#151518', accent: '#d8b36a', secondary: '#8e95a5', rail: '#08080a' },
    'nordic-aurora': { canvas: '#0d1b2a', surface: '#15283d', accent: '#4ee1c1', secondary: '#7cb8ff', rail: '#091420' },
    'terracotta-night': { canvas: '#1e1316', surface: '#2c1c21', accent: '#e67a52', secondary: '#45b7b8', rail: '#160d10' },
    'bauhaus-pop': { canvas: '#f4f1ea', surface: '#ffffff', accent: '#1d4ed8', secondary: '#d93829', rail: '#ebe5d8' },
    'matcha-zen': { canvas: '#e5ede4', surface: '#f6faf5', accent: '#2b6147', secondary: '#a66838', rail: '#d8e5d7' },
    'pastel-candy': { canvas: '#f3eefa', surface: '#ffffff', accent: '#c73e7a', secondary: '#229b8e', rail: '#e9dff7' },
    'retro-paper': { canvas: '#eae0cc', surface: '#f6efe0', accent: '#1f3a5f', secondary: '#a63429', rail: '#dfd2b8' },
  };
  const ALIASES = {
    'nordic-fjord': 'nordic-aurora',
    'kyoto-matcha': 'forest-hearth',
    'espresso-vinyl': 'terracotta-night',
    'plum-velvet': 'synth-dusk',
    'abyssal-coral': 'obsidian-gold',
    'matcha-paper': 'matcha-zen',
    mediterranean: 'bauhaus-pop',
    'sakura-ink': 'pastel-candy',
    'desert-clay': 'retro-paper',
    'deep-slate': 'nordic-aurora',
    'forest-dusk': 'forest-hearth',
    'warm-cocoa': 'terracotta-night',
    'soft-dusk': 'synth-dusk',
    midnight: 'obsidian-gold',
    'warm-sand': 'retro-paper',
    'misty-sage': 'matcha-zen',
    ocean: 'bauhaus-pop',
    orchard: 'matcha-zen',
    sunset: 'pastel-candy',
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
    const tint = mixHex(palette.surface, palette.accent, 0.14);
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
