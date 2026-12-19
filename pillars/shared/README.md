# Shared Core (`pillars/shared/`)

**Branch:** `main` (shared by all 5 pillars)
**Live Site:** [https://learn-create-play-chat.vercel.app/](https://learn-create-play-chat.vercel.app/)

This folder holds the small set of shared building blocks used across **Home, Learn, Create, Play, and Chat**.

## What Lives Here

| Area | Files | What it does |
| --- | --- | --- |
| **Workspace & Navigation** | `workspace.js`, `workspace.css`, `navigation.css`, `layouts.css`, `playground.css`, `experiences.css` | Top bar, sidebar, quick-jump search, Focus Mode, and page layout modes |
| **Look Studio & Themes** | `theme.js`, `theme.css`, `custom-look.js`, `custom-look.css`, `boot-appearance.js` | Built-in themes in 4 groups (Arcade & retro, Game consoles, Game heroes, Simple colors), custom 3/4/5-color builder, wallpapers, skins, and animations |
| **API & Offline Sync** | `api.js`, `api-response.js`, `offline.js`, `offline-sync.js`, `offline-store.js` | Shared `/api/*` requests, session deduplication, IndexedDB drafts, and reconnect sync |
| **Languages & Accessibility** | `i18n.js`, `accessibility.js`, `accessibility.css` | 7 UI languages, RTL/LTR direction, text size, contrast, and reduced motion |
| **Shared Helpers** | `activity-loader.js`, `activity.css`, `device-badge.js`, `device-badge.css`, `file-download.js`, `fullscreen.js`, `media-url.js`, `scene.js` | Work-together invite loader, device badges, downloads, fullscreen, and 3D scene helpers |

## Rule of Thumb

- Put code here **only if 2 or more pillars need it**.
- Keep changes backwards-compatible with every pillar page, because all 5 pillars import from here using flat relative paths (`./api.js`, `./theme.js`, `./workspace.js`).
- After editing anything in `pillars/shared/`, run the full test suite and `npm run build`.
