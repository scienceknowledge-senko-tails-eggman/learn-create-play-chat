# Shared Core (`pillars/shared/`)

**Branch:** `main` (shared by all 5 pillars)
**Live Site:** [https://life-in-play.vercel.app/](https://life-in-play.vercel.app/)

This folder holds the small set of shared building blocks that every page uses.

## What Lives Here

| Area | Files | What it does |
| --- | --- | --- |
| **Every page's start** | `site.js`, `site.css` | One list of the shared scripts and one list of the shared styles. Add a new site-wide file here. `tools/bundle_site.mjs` packs each page into small files, so pages open faster |
| **The space** | `space-state.js`, `space.js`, `pane.js`, `space.css` | Opens one thing or several side by side, keeps waiting things running, focuses on one thing, and remembers what was open. The link after `#open=` holds what is on screen |
| **Workspace & Navigation** | `workspace.js`, `workspace.css`, `navigation.css`, `layouts.css`, `playground.css`, `experiences.css` | Menu, search and picker, Focus Mode, and page layout modes |
| **Look Studio & Themes** | `theme.js`, `theme.css`, `custom-look.js`, `custom-look.css`, `boot-appearance.js` | Built-in themes in 4 groups (Arcade & retro, Game consoles, Game heroes, Simple colors), custom 3/4/5-color builder, wallpapers, skins, and animations |
| **Game World look** | `game-look.css`, `game-feel.js`, `game-sounds.js`, `game-icons.svg`, `game-title.woff2`, `game-text.woff2` | Area colours, place tiles, buttons, sparks, sound effects, icons, and the two fonts (`FONT-LICENSES.txt`) |
| **Living 3D worlds** | `living-background.js`, `game-worlds.js`, `game-props.js`, `world-kit.js`, `art-engine.js`, `art-styles.js`, `front-views.js` | The moving world behind each area. It rests while hidden or while another 3D view is in use |
| **Graphics & sound settings** | `graphics-settings.js`, `graphics-panel.js` | Picture quality (automatic for each device, or chosen), art style, and sound volume |
| **API & Offline Sync** | `api.js`, `api-response.js`, `offline.js`, `offline-sync.js`, `offline-store.js` | Shared `/api/*` requests, session deduplication, IndexedDB drafts, and reconnect sync |
| **Languages & Accessibility** | `i18n.js`, `language-choice.js`, `accessibility.js`, `accessibility.css` | 7 UI languages that follow the device until someone picks one, RTL/LTR direction, text size, contrast, and reduced motion |
| **Shared Helpers** | `activity-loader.js`, `activity.css`, `device-badge.js`, `device-badge.css`, `file-download.js`, `fullscreen.js`, `media-url.js`, `scene.js` | Work-together invite loader, device badges, downloads, fullscreen, and 3D scene helpers |

## Rule of Thumb

- Put code here **only if 2 or more pillars need it**.
- Keep changes backwards-compatible with every pillar page, because all 5 pillars import from here using flat relative paths (`./api.js`, `./theme.js`, `./workspace.js`).
- After editing anything in `pillars/shared/`, run the full test suite and `npm run build`.

## Pip

Click the stick figure to reply, change colours, choose an outfit or switch the game era. Drag Pip away from a control, turn off Roam to keep him still, or use Focus mode to hide him. Replies use a small set of local phrases. The page control picker only acts when you press the button.

- The shared sprite in `pip-art.js` also appears on the island map. `pip.js` handles movement and loads `pip-panel.js` on demand.
- In the desktop app, choose **File → Pip on Desktop**. Click Pip to return. Pip only controls his own window.
- The Android home screen widget and the iOS **Open Pip** shortcut open the helper. The shortcut can be added through Shortcuts.
- Android TV starts in remote mode. Other TV browsers can use `/?tv=1` and leave with `/?tv=0`. Use the red remote key or F2 to call Pip. Up and down move between fields.
- Watch view works without scripts. The Apple Watch and Apple TV apps use the **PipWatch** and **PipTV** targets in the Apple project. The watch apps (Apple Watch and Wear OS) have native screens for votes, chat, lessons, quizzes, who is here, and sign-in with a code. Apple TV shows the full website through a web view that Apple keeps hidden (`TelevisionSite.swift`), and falls back to the same native screens if that is missing. They offer three outfits. Each device keeps its own choices.
- The apps' own menus, pop-ups and watch screens follow the language of the device. Their words are in `native/translations.json`. Add new words there in all 6 languages; `tests/test_app_translations.py` checks them.
