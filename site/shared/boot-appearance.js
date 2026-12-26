/*
 * Shared Core — First colours
 * What it does: Sets the saved theme before the page is drawn, so colours do not flash between pages.
 * It also starts the download of the page's language, so other languages open sooner.
 * Branch: main
 * Connects to: ./theme.js, ./custom-look.js, ./i18n.js, ./space.js
 */
(() => {
  const html = document.documentElement;
  // space.js gives its frames this name. The page then hides its own bars, because the space has them.
  const inSpace = window.parent !== window && window.name.startsWith('life-in-play:');
  if (inSpace) {
    html.setAttribute('data-in-space', '');
    // The native apps add their helper to the outer page only.
    try { if (window.parent.lcpcNative) window.lcpcNative ||= window.parent.lcpcNative; } catch { /* Not inside a native app. */ }
  }
  // Colors only. Keep in step with the presets in theme.js (tests/test_site_guardrails.py checks this).
  const PRESETS = {
    'arcade-night': { canvas: '#0c1022', surface: '#161c38', accent: '#38e8ff', secondary: '#ff4fd8', extra: '#ffd447', rail: '#080b18' },
    'pixel-day': { canvas: '#edf1ff', surface: '#ffffff', accent: '#2448d8', secondary: '#e03549', extra: '#d99b00', rail: '#dfe6ff' },
    'handheld-green': { canvas: '#d7e8c4', surface: '#eef6e2', accent: '#1d5a32', secondary: '#347a44', rail: '#c7ddb0' },
    'crt-synth': { canvas: '#130b20', surface: '#201436', accent: '#ffcb3d', secondary: '#38e4ff', extra: '#ff5eb8', rail: '#0b0614' },
    ps1: { canvas: '#d9d6cf', surface: '#eceae5', accent: '#1f4ea8', secondary: '#d4202c', extra: '#e8a800', rail: '#cac6bd' },
    ps2: { canvas: '#0b0c10', surface: '#17191f', accent: '#3d7bff', secondary: '#8ea6ff', extra: '#b8c0cc', rail: '#050608' },
    ps3: { canvas: '#0a0a0c', surface: '#1a1b1f', accent: '#c9ced6', secondary: '#d6282e', extra: '#5d8fd8', rail: '#040405' },
    ps4: { canvas: '#071225', surface: '#0f1f3a', accent: '#1f8fff', secondary: '#4fc3ff', extra: '#e7eef9', rail: '#040a17' },
    ps5: { canvas: '#eef1f6', surface: '#ffffff', accent: '#0060d0', secondary: '#12141a', extra: '#4a8cff', rail: '#e1e6ee' },
    xbox: { canvas: '#0d120b', surface: '#172015', accent: '#7bd11d', secondary: '#2f7d1c', extra: '#c6e9a0', rail: '#070a06' },
    'xbox-360': { canvas: '#eceff1', surface: '#ffffff', accent: '#367a0f', secondary: '#9aa3ab', extra: '#6fcf2a', rail: '#dde2e6' },
    'xbox-one': { canvas: '#101010', surface: '#1d1d1d', accent: '#1fae1f', secondary: '#9bf00b', extra: '#e8e8e8', rail: '#080808' },
    'xbox-series': { canvas: '#0c0d0c', surface: '#191b19', accent: '#9bf00b', secondary: '#1fae1f', extra: '#e8e8e8', rail: '#060706' },
    gamecube: { canvas: '#1a1538', surface: '#272052', accent: '#a597ff', secondary: '#ff9a1f', extra: '#c9c3ff', rail: '#110d27' },
    wii: { canvas: '#f2f5f7', surface: '#ffffff', accent: '#0a77ab', secondary: '#8a959e', extra: '#34beed', rail: '#e5eaee' },
    'wii-u': { canvas: '#101418', surface: '#1c232a', accent: '#00b4e4', secondary: '#8fd7ea', extra: '#f2f4f6', rail: '#090c0f' },
    switch: { canvas: '#1b1c1f', surface: '#2a2b2f', accent: '#ff4554', secondary: '#00c3e3', extra: '#f5f5f5', rail: '#121315' },
    genesis: { canvas: '#0b0b0d', surface: '#1a1a1e', accent: '#f0313c', secondary: '#f2c418', extra: '#3c6fd8', rail: '#050506' },
    saturn: { canvas: '#1e2126', surface: '#2c3138', accent: '#5b98f0', secondary: '#e9b730', extra: '#e54b4b', rail: '#15171b' },
    dreamcast: { canvas: '#f4f2ef', surface: '#ffffff', accent: '#b8410f', secondary: '#1f62b8', extra: '#f4a31c', rail: '#e9e5df' },
    sonic: { canvas: '#0a1d4d', surface: '#13307a', accent: '#f8c51c', secondary: '#e4262c', extra: '#3fa535', rail: '#061237' },
    mario: { canvas: '#fff4e0', surface: '#ffffff', accent: '#d3201c', secondary: '#1b4fbb', extra: '#fbd000', rail: '#f9e6c4' },
    'master-chief': { canvas: '#14170f', surface: '#252b1c', accent: '#e8a93a', secondary: '#7d8f45', extra: '#4fb3d9', rail: '#0b0d08' },
    samus: { canvas: '#1a0f0c', surface: '#2c1a14', accent: '#ff6a1f', secondary: '#f7c628', extra: '#5ee05a', rail: '#100806' },
    metroid: { canvas: '#0b1410', surface: '#13241b', accent: '#7ce35f', secondary: '#e2343f', extra: '#b9f5a8', rail: '#060c09' },
    original: { canvas: '#f5f7fb', surface: '#ffffff', accent: '#2855c7', rail: '#ebf0f8' },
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

  // Keep in step with chooseLanguage() in language-choice.js and the address in i18n.js
  // (tests/language-choice.test.mjs checks this).
  const LANGUAGES = ['en', 'ar', 'es', 'fr', 'zh', 'hi', 'pt'];
  const deviceLanguages = (navigator.languages || []).map(name => name.toLowerCase().split('-')[0]);
  const language = [new URLSearchParams(location.search).get('lang'), read('one-step:app-language'), ...deviceLanguages]
    .find(name => LANGUAGES.includes(name)) || 'en';
  // The atlas has no theme.js. It takes just the colours and its own word list from here.
  const onlyLook = document.currentScript.hasAttribute('data-only-look');
  if (language !== 'en') {
    const address = new URL('/i18n/' + (html.dataset.words || '') + language + '.json?v=translations-16', location.origin).href;
    const download = fetch(address);
    // i18n.js handles a failed download. This only stops an extra error in the browser console.
    download.catch(() => {});
    window.lcpcEarlyTranslation = { address, download };
  }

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
    html.dataset.scheme = props.scheme;
    for (const [name, value] of Object.entries(props)) html.style.setProperty(`--theme-${name}`, value);
    html.style.backgroundColor = palette.canvas;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', palette.canvas);
  }

  for (const flag of A11Y_FLAGS) {
    if (read(`one-step:accessibility:${flag}`) === 'on') html.setAttribute(`data-${flag}`, '');
  }

  const savedLayout = read('lcpc:site-layout');
  const layout = savedLayout && VALID_LAYOUTS.has(savedLayout) ? savedLayout : 'sanctuary';
  const focusOn = !inSpace && read('lcpc:sensory-focus') === 'on';
  html.dataset.siteLayout = layout;
  html.setAttribute('data-workspace-ready', '');
  if (focusOn) html.setAttribute('data-focus-mode', '');

  const isWide = typeof matchMedia === 'function' && matchMedia('(min-width: 1180px)').matches;
  const docked = layout === 'rail';
  let navPrefs = {};
  try { navPrefs = JSON.parse(read('lcpc:workspace-nav-v3') || '{}') || {}; } catch { navPrefs = {}; }
  const devPrefs = navPrefs[isWide ? 'wide' : 'narrow'] || {};
  const wantSidebar = !focusOn && !inSpace && (typeof devPrefs.sidebar === 'boolean' ? devPrefs.sidebar : (isWide && docked));
  if (wantSidebar) html.setAttribute('data-workspace-sidebar', '');
  if (!focusOn && devPrefs.header === true) html.setAttribute('data-workspace-header', '');

  function showSavedTheme() {
    let savedThemes = null;
    try { savedThemes = JSON.parse(read('lcpc:themes') || 'null'); } catch { savedThemes = null; }
    const resolved = resolvePalette(savedThemes?.personal);
    if (resolved) applyPalette(resolved.id, resolved.palette);
    return Boolean(resolved);
  }

  if (!html.hasAttribute('data-high-contrast')) {
    showSavedTheme();
    if (onlyLook) {
      window.addEventListener('storage', event => {
        if (event.key !== 'lcpc:themes' || showSavedTheme()) return;
        for (const name of ['data-site-theme', 'data-scheme', 'style']) html.removeAttribute(name);
      });
    }

    /* Apply custom wallpaper, skin, motion & corners before first paint */
    let customLook = {};
    try { customLook = JSON.parse(read('lcpc:custom-look') || '{}') || {}; } catch { customLook = {}; }
    // Looks saved before the game worlds existed have no version. Keep in step with custom-look.js.
    if (customLook.version !== 2) {
      if (customLook.wallpaper === 'none') delete customLook.wallpaper;
      if (customLook.skin === 'arcade') delete customLook.skin;
    }
    const photo = read('lcpc:custom-wallpaper-img') || '';
    const validPhoto = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(photo);
    const validWallpaper = new Set(['living', 'none', 'arcade-grid', 'scanlines', 'dots', 'grid', 'waves', 'stars', 'aurora', 'stripes', 'photo']);
    const validSkin = new Set(['world', 'arcade', 'default', 'glass', 'retro', 'paper', 'neon', 'soft', 'comic']);
    const validMotion = new Set(['calm', 'bouncy', 'floating', 'glow', 'off']);
    const validRadius = new Set(['sharp', 'normal', 'round']);

    let wallpaper = validWallpaper.has(customLook.wallpaper) ? customLook.wallpaper : 'living';
    if (wallpaper === 'photo' && !validPhoto) wallpaper = 'none';
    if (wallpaper !== 'none') html.dataset.siteWallpaper = wallpaper;
    const chosenSkin = validSkin.has(customLook.skin) ? customLook.skin : 'world';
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
