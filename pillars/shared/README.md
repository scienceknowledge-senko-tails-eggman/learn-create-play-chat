# Shared Core (`pillars/shared/`)

**Branch:** `main` (shared by all 5 pillars)
**Live Site:** [https://learn-create-play-chat.vercel.app/](https://learn-create-play-chat.vercel.app/)

This folder holds the small set of shared building blocks used across **Home, Learn, Create, Play, and Chat**.

## What Lives Here

| Area | Files | What it does |
| --- | --- | --- |
| **Every page's start** | `site.js`, `site.css` | One list of the shared scripts and one list of the shared styles. Add a new site-wide file here. `tools/bundle_site.mjs` packs each page into small files, so pages open faster |
| **Workspace & Navigation** | `workspace.js`, `workspace.css`, `navigation.css`, `layouts.css`, `playground.css`, `experiences.css` | Top bar, sidebar, quick-jump search, Focus Mode, and page layout modes |
| **Look Studio & Themes** | `theme.js`, `theme.css`, `custom-look.js`, `custom-look.css`, `boot-appearance.js` | Built-in themes in 4 groups (Arcade & retro, Game consoles, Game heroes, Simple colors), custom 3/4/5-color builder, wallpapers, skins, and animations |
| **Game World look** | `game-look.css`, `game-feel.js`, `game-sounds.js`, `game-icons.svg`, `game-title.woff2`, `game-text.woff2` | Area colours, place tiles, buttons, sparks, sound effects, icons, and the two fonts (`FONT-LICENSES.txt`) |
| **Living 3D worlds** | `living-background.js`, `game-worlds.js`, `game-props.js`, `world-kit.js`, `art-engine.js`, `art-styles.js`, `front-views.js` | The moving world behind each area. It rests while hidden or while another 3D view is in use |
| **Graphics & sound settings** | `graphics-settings.js`, `graphics-panel.js` | Picture quality (automatic for each device, or chosen), art style, and sound volume |
| **API & Offline Sync** | `api.js`, `api-response.js`, `offline.js`, `offline-sync.js`, `offline-store.js` | Shared `/api/*` requests, session deduplication, IndexedDB drafts, and reconnect sync |
| **Languages & Accessibility** | `i18n.js`, `accessibility.js`, `accessibility.css` | 7 UI languages, RTL/LTR direction, text size, contrast, and reduced motion |
| **Shared Helpers** | `activity-loader.js`, `activity.css`, `device-badge.js`, `device-badge.css`, `file-download.js`, `fullscreen.js`, `media-url.js`, `scene.js` | Work-together invite loader, device badges, downloads, fullscreen, and 3D scene helpers |

## Rule of Thumb

- Put code here **only if 2 or more pillars need it**.
- Keep changes backwards-compatible with every pillar page, because all 5 pillars import from here using flat relative paths (`./api.js`, `./theme.js`, `./workspace.js`).
- After editing anything in `pillars/shared/`, run the full test suite and `npm run build`.
