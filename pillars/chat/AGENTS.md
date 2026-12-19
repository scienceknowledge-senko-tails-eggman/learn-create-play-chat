# Chat Pillar Guide (`pillars/chat/AGENTS.md`)

Read the root [`AGENTS.md`](../../AGENTS.md) and [`docs/STYLE_GUIDE.md`](../../docs/STYLE_GUIDE.md) for general style rules.

## What You Own Here

- Community rooms UI (`community.html`, `community.js`, `community.css`).
- Voice and audio capture (`voice.js`, `voice-capture.js`, `deploy/vercel/voice.js`, `community/hosted_voice.py`, `community/captions.py`).
- Walkable 3D Commons (`commons.html`, `commons.js`, `commons.css`).
- Site-wide live presence indicator (`presence.js`).
- Listening Room and header music button (`music.html`, `music-room.js`, `music-sources.js`, `music.js`).
- YouTube watch room (`youtube.html`, `youtube.js`, `youtube-player.js`).
- Cloud Apps: modern Windows (Wine 10) and Android 12 apps used together (`computer.html`, `computer.css`, `api/launch.mjs`, `api/_network-policy.mjs`, `deploy/vercel/computer.js`, `deploy/apps/`).

## Keep In Mind

1. **Keep Community startup fast on mobile and macOS.** Use the single-trip `{ includeRooms: true }` session bootstrap, cached room rendering, and automatic retry—never block room loading on presence pings.
2. **Microphones and cameras always start OFF** until the user explicitly turns them on.
3. **Keep `presence.js` lightweight**—it loads on every page, so avoid heavy imports or unnecessary polling when the tab is hidden.
4. **Test WKWebView / mobile origins** if touching `community/server.py` request validation (native iOS/macOS apps may send `Origin: null`).
5. **Never allow private network/SSRF access in Cloud Apps**—keep `api/launch.mjs` network policies blocking private subnets when public internet is enabled.
6. **Only list modern, maintained apps in Cloud Apps.** Do not add old apps just to fill the page. New apps go into the Vercel snapshot (see `deploy/apps/README.md`).
7. **Keep `youtube-player.js` exports stable**, since `pillars/learn/library.js` imports it for inline lesson videos.

## Quick Check

```bash
PYTHONPATH=community python3 -m unittest discover -s tests
npm run build
```
