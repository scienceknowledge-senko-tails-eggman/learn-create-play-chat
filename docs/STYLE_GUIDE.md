# Plain-English Style Guide (Humans & AI Agents)

This guide keeps our code **calm, clear, and easy to skim**. It is a helpful compass, not a strict rulebook—use good judgment.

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

**Exceptions that are totally fine:** standard tiny loop indexes (`i`, `x`, `y`), well-known helpers already used everywhere (`t()` for translations, `byId()` for `document.getElementById`), and CSS/HTML IDs that existing pages or tests depend on.

## 2. File Headers (4 Short Lines)

At the top of every main script or page module, include a tiny summary block so anyone opening the file knows where they are in 3 seconds:

```js
/*
 * Play Pillar — Games Room (Chess, Sudoku, Solitaire)
 * What it does: Runs local and shared tabletop games with calm controls.
 * Branch: pillar/play (merges to main)
 * Connects to: ./games/chess-engine.js, ./games/puzzles.js
 */
```

## 3. Comments That Help (Not Clutter)

- **Write a comment when:** a trick prevents a bug (like avoiding iOS Safari zoom), an order of operations matters, or a URL/header exists for a specific host (like Vercel or WKWebView).
- **Skip comments when:** the function name already says it clearly (no need to write `// save user` above `saveUser()`).

## 4. Keep Functions Small and Flat

- Return early on errors or empty states instead of nesting 4 `if` blocks deep.
- Prefer one clear helper function per job (for example: `loadRooms()`, `renderRoomList()`, `openRoom()`).
- Keep UI labels short and friendly—especially for people with autism or ADHD who prefer direct, low-clutter wording.

## 5. Keeping Pillars Clean

- **Home** (`pillars/home/`): homepage, voting & announcements, navigation, account, feedback, native downloads.
- **Learn** (`pillars/learn/`): lessons, sessions, languages, study space, 3D books, community uploads, religion library.
- **Create** (`pillars/create/`): Media Studio, dashboards, Godot web editor, theme library, AI task helper, terminal.
- **Play** (`pillars/play/`): games, music listening room, YouTube watch room, shared apps.
- **Chat** (`pillars/chat/`): community chat/voice/video rooms, helper rooms, live presence, 3D Commons.
- **Shared** (`pillars/shared/`): only utilities used across multiple pillars.
