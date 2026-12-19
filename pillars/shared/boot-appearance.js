/* Synchronous pre-paint appearance boot script: prevents theme/layout flash between pages. */
(() => {
  const html = document.documentElement;
  const PRESETS = {
    original: { canvas: '#f5f7fb', surface: '#ffffff', accent: '#2855c7', rail: '#ebf0f8' },
    'arcade-night': { canvas: '#0c1022', surface: '#161c38', accent: '#38e8ff', secondary: '#ff4fd8', extra: '#ffd447', rail: '#080b18' },
    'pixel-day': { canvas: '#edf1ff', surface: '#ffffff', accent: '#2448d8', secondary: '#e03549', extra: '#d99b00', rail: '#dfe6ff' },
    'handheld-green': { canvas: '#d7e8c4', surface: '#eef6e2', accent: '#1d5a32', secondary: '#347a44', rail: '#c7ddb0' },
    'crt-synth': { canvas: '#130b20', surface: '#201436', accent: '#ffcb3d', secondary: '#38e4ff', extra: '#ff5eb8', rail: '#0b0614' },
    'black-white': { canvas: '#111214', surface: '#1c1d21', accent: '#f2f3f5', rail: '#0a0b0d' },
    'white-red': { canvas: '#fbf5f5', surface: '#ffffff', accent: '#be2b3a', rail: '#f4e8e9' },
    green: { canvas: '#e8f3ec', surface: '#f7fcf9', accent: '#226d49', rail: '#d8eadf' },
    'yellow-black': { canvas: '#131310', surface: '#201f19', accent: '#ebc348', rail: '#0b0b09' },
    'blue-black': { canvas: '#0e1118', surface: '#181e2b', accent: '#5ba2f7', rail: '#090b10' },
    'yellow-white': { canvas: '#fbf2d0', surface: '#ffffff', accent: '#e6b92e', rail: '#f5e6b3' },
    'black-red': { canvas: '#130e0f', surface: '#21181a', accent: '#e65560', rail: '#0b0809' },
    'pink-white': { canvas: '#fbeff5', surface: '#ffffff', accent: '#bc3173', rail: '#f5dfea' },
    'purple-black': { canvas: '#110e17', surface: '#1e182a', accent: '#a97cf5', rail: '#0a080f' },
  };
  const ALIASES = {
    'purple-white': 'pink-white',
    'black-grey': 'purple-black',
    'yellow-brown': 'yellow-white',
    'pink-purple-white': 'pink-white',
    'blue-purple': 'blue-black',
    'green-yellow': 'black-red',
    red: 'white-red',
    'red-yellow': 'yellow-black',
    'blue-green': 'blue-black',
    'pink-blue': 'pink-white',
    'black-orange-blue': 'purple-black',
    'synth-dusk': 'purple-black',
    'forest-hearth': 'black-red',
    'obsidian-gold': 'black-white',
    'nordic-aurora': 'blue-black',
    'terracotta-night': 'yellow-black',
    'bauhaus-pop': 'original',
    'matcha-zen': 'green',
    'pastel-candy': 'pink-white',
    'retro-paper': 'yellow-white',
    'nordic-fjord': 'blue-black',
    'kyoto-matcha': 'green',
    'espresso-vinyl': 'yellow-black',
    'plum-velvet': 'purple-black',
    'abyssal-coral': 'purple-black',
    'deep-slate': 'blue-black',
    'forest-dusk': 'black-red',
    'warm-cocoa': 'yellow-black',
    'soft-dusk': 'purple-black',
    midnight: 'purple-black',
    'warm-sand': 'yellow-white',
    'misty-sage': 'green',
    ocean: 'original',
    orchard: 'green',
    sunset: 'pink-white',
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
    const channels = parts.map(hexPair => {
      const value = Number.parseInt(hexPair, 16) / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  };
  const contrast = (first, second) => (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
  const inkFor = luminance => (contrast(luminance, 0) >= contrast(luminance, 1) ? '#141418' : '#f7f7fa');
  const mixHex = (base, accent, weight) => {
    const baseParts = base.slice(1).match(/../g);
    const accentParts = accent.slice(1).match(/../g);
    if (!baseParts || !accentParts) return base;
    return '#' + baseParts.map((pair, index) => {
      const mixed = Math.round(Number.parseInt(pair, 16) * (1 - weight) + Number.parseInt(accentParts[index], 16) * weight);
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
    for (const [name, value] of Object.entries(props)) html.style.setProperty(`--theme-${name}`, value);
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

    /* Apply custom wallpaper, skin, motion & corners before first paint */
    let customLook = {};
    try { customLook = JSON.parse(read('lcpc:custom-look') || '{}') || {}; } catch { customLook = {}; }
    const photo = read('lcpc:custom-wallpaper-img') || '';
    const validPhoto = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo);
    const validWallpaper = new Set(['none', 'arcade-grid', 'scanlines', 'dots', 'grid', 'waves', 'stars', 'aurora', 'stripes', 'photo']);
    const validSkin = new Set(['arcade', 'default', 'glass', 'retro', 'paper', 'neon', 'soft', 'comic']);
    const validMotion = new Set(['calm', 'bouncy', 'floating', 'glow', 'off']);
    const validRadius = new Set(['sharp', 'normal', 'round']);

    let wallpaper = validWallpaper.has(customLook.wallpaper) ? customLook.wallpaper : 'none';
    if (wallpaper === 'photo' && !validPhoto) wallpaper = 'none';
    if (wallpaper !== 'none') html.dataset.siteWallpaper = wallpaper;
    const chosenSkin = validSkin.has(customLook.skin) ? customLook.skin : 'arcade';
    if (chosenSkin !== 'default') html.dataset.siteSkin = chosenSkin;
    if (validMotion.has(customLook.motion) && customLook.motion !== 'calm') html.dataset.siteMotion = customLook.motion;
    if (validRadius.has(customLook.radius) && customLook.radius !== 'normal') html.dataset.siteRadius = customLook.radius;

    const blur = Number.isFinite(Number(customLook.blur)) ? Math.min(16, Math.max(0, Number(customLook.blur))) : 4;
    const dim = Number.isFinite(Number(customLook.dim)) ? Math.min(85, Math.max(10, Number(customLook.dim))) : 50;
    html.style.setProperty('--wallpaper-blur', `${blur}px`);
    html.style.setProperty('--wallpaper-dim', String((dim / 100).toFixed(2)));
    if (wallpaper === 'photo' && validPhoto) html.style.setProperty('--wallpaper-image', `url("${photo}")`);
  }
})();
