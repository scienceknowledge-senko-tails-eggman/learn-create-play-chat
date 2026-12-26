# Plain-English Style Guide (Humans & AI Agents)

This guide keeps our code **calm, clear, and easy to skim**. Use good judgment, but one rule is firm:

> **The read-alone test:** someone who opens the file must understand it without asking an AI (or anyone) to explain it. If you explained something in chat, move that explanation into the code: a better name or a one-line comment.

## 1. Naming Things: The "Just Right" Rule

Pick simple English words that say what a thing is without turning into a paragraph.

| Too Short (Hard to read) | Just Right (Clear for everyone) | Too Long (Too noisy) |
| --- | --- | --- |
| `sw` | `themeButton` | `colorThemePresetSelectionSwatchButtonElement` |
| `wpBuilt` | `wallpaperTab` | `constructedWallpaperSelectionTabPanelObject` |
| `el()` | `makeElement()` | `createDomHtmlElementWithOptionalTextAndClass()` |
| `fn` | `sendAction` | `executeAsynchronousSessionActionCallbackFn` |
| `p` | `pingIfActive` | `sendPeriodicUserPresenceHeartbeatIfWindowActive` |
| `r` | `response` or `room` | `parsedServerJsonApiResponsePayloadObject` |
| `closeBtn`, `titleEl` | `closeButton`, `titleElement` | `modalDialogCloseActionButtonElement` |
| `(e) => …` | `(event) => …` | `(pointerDownBrowserEvent) => …` |
| `sort((a, b) => …)` | `sort((left, right) => …)` | `sort((firstItemToCompare, secondItemToCompare) => …)` |
| `rel_path`, `ctx` | `relative_path`, `context` | `relative_file_path_string` |

**Allowed short names:** loop counters (`i`, `j`), coordinates (`x`, `y`, `z`), `id`, well-known helpers (`t()` for translations, `byId()` for `document.getElementById`), and CSS/HTML IDs that pages or tests depend on. The full list is `KNOWN_SHORT_NAMES` in [`tools/check_names.py`](../tools/check_names.py).

**Checked by the tests:** run `python3 tools/check_names.py` to list cryptic names. It flags 1–2 letter names and short forms like `btn`, `el`, `cfg`, `ctx`, `res`, `req`, `idx`, `val`, `msg`, `ua`, even inside longer names (`closeBtn`, `rel_path`). Fix the name instead of growing the allowed list. Files we did not write (like the generated chess engine) are skipped.

## 2. File Headers (4 Short Lines)

At the top of every script (tests may skip it), include a tiny summary block so anyone opening the file knows where they are in 3 seconds:

```js
/*
 * Games — Games page (Chess, Block Battle, Sudoku, Solitaire)
 * What it does: Runs local and shared tabletop games with calm controls.
 * Branch: main
 * Connects to: ./games/chess-engine.js, ./games/puzzles.js
 */
```

**Checked by the tests:** run `python3 tools/check_guides.py`. It lists scripts without a header, and headers or guides that point to files that no longer exist. When you move or rename a file, fix what it lists.

## 3. Comments That Help (Not Clutter)

- **Write a comment when:** a trick prevents a bug (like avoiding iOS Safari zoom), an order of operations matters, or a URL/header exists for a specific host (like Vercel or WKWebView).
- **Skip comments when:** the function name already says it clearly (no need to write `// save user` above `saveUser()`).
- **Always comment:** a regular expression (say what it matches), a number with a hidden meaning (or make it a named constant), and anything that works around a browser or host bug.
- **Plain words in comments too:** avoid jargon. If a technical word is needed, add a few plain words after it, like "WAL (the database's write log)".

## 3b. Riddles to Avoid

- One-liners that do 3 things. Split them into named steps.
- Bare numbers like `86400` or `3145728`. Write `SECONDS_PER_DAY` or `MAX_UPLOAD_BYTES`.
- Positional lists with hidden meaning, like `[kind, a, b, c]`. Name the parts, or add a comment that lists what each one means.

## 4. Keep Functions Small and Flat

- Return early on errors or empty states instead of nesting 4 `if` blocks deep.
- Prefer one clear helper function per job (for example: `loadRooms()`, `renderRoomList()`, `openRoom()`).
- Keep UI labels short and friendly—especially for people with autism or ADHD who prefer direct, low-clutter wording.

## 5. Keeping Folders Clean

- **Home** (`site/home/`): home page, island, voting & announcements, navigation, account, feedback, native downloads.
- **World Atlas** (`site/atlas/`): the trade map, country facts, and stories.
- **Explore** (`site/explore/`): lessons, sessions, languages, study space, 3D books, community uploads, religion library.
- **Workshop** (`site/workshop/`): Workshop page and Studio, Godot web editor, theme library, AI task helper, terminal, Cloud Apps.
- **Games** (`site/games/`): games (each its own thing in `site/things.json`).
- **Rooms** (`site/rooms/`): community chat/voice/video rooms, helper rooms, live presence, 3D Commons, music listening room, YouTube watch room.
- **Shared** (`site/shared/`): only utilities used across two or more folders.

## 6. Visual & Technical Guardrails (Checked Automatically)

`tests/test_site_guardrails.py` runs on every PR to catch visual and technical bugs early:

- **Dark themes stay readable:** use `var(--theme-surface)` and `var(--theme-tint)` instead of hardcoded `#fff` on cards, buttons, and inputs so dark themes never draw light text on white backgrounds.
- **Motion can always be turned off:** pair every `@keyframes` animation with `@media (prefers-reduced-motion: reduce)` and respect `[data-reduced-motion]`.
- **Keep landmarks above custom wallpapers:** top-level sections outside `<main>` must stay above `.site-wallpaper-layer` in `site/shared/custom-look.css`.
- **External embeds match CSP:** whenever you embed an external `<iframe>`, allow its domain in `vercel.json` `frame-src`.
- **Friendly errors & safe storage:** wrap `JSON.parse` on user files and `localStorage` calls in `try/catch` so blocked storage or bad files never crash the page.
