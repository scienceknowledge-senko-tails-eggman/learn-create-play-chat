# Play Pillar Guide (`pillars/play/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Tabletop games (`games.html`, `games.js`, `games-table.js`, `games/*`).
- Listening Room and header music button (`music.html`, `music-room.js`, `music-sources.js`, `music.js`).
- YouTube watch room (`youtube.html`, `youtube.js`, `youtube-player.js`).
- Shared Apps page (`computer.html`, `computer.css`, `api/launch.mjs`, `deploy/vercel/computer.js`).

## Keep In Mind

1. **Preserve third-party licenses**, especially `pillars/play/games/CHESS-JS-LICENSE.txt`.
2. **Keep keyboard and reduced-motion support working** in games and the music overlay (`prefers-reduced-motion` and `[data-reduced-motion]`).
3. **Never allow private network/SSRF access in Shared Apps**—keep `api/launch.mjs` network policies blocking private subnets when public internet is enabled.
4. **Keep `youtube-player.js` exports stable**, since `pillars/learn/library.js` imports it for inline lesson videos.

## Quick Check

```bash
node --test tests/*.mjs
npm run build
```
