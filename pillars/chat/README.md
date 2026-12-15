# Chat Pillar (`pillars/chat/`)

**Branch:** `pillar/chat` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/community.html](https://learn-create-play-chat.vercel.app/community.html)

The **Chat** pillar powers real-time hangouts across the site: Community text, voice, and video rooms, private helper rooms, direct messages, live online presence, and the walkable 3D Commons.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/community.html` | `community.html`, `community.js`, `community.css`, `voice.js`, `voice-capture.js` | Shared chat rooms, voice/camera rooms, live captions, direct messages, and private AI helper rooms |
| `/commons.html` | `commons.html`, `commons.js`, `commons.css` | Walkable 3D Commons showing online avatars and device badges |
| Site-wide Presence | `presence.js` | Tracks active visitors gently across pages and updates the online counter |

## Connected Backend Modules

- `community/server.py` — Core rooms, messages, sessions, presence, and local static server
- `community/hosted_voice.py` — Hosted voice room signaling and membership
- `community/captions.py` — Optional live voice captions

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Shared Core](../shared/README.md)
