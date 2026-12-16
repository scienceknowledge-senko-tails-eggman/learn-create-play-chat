# Chat Pillar (`pillars/chat/`)

**Branch:** `pillar/chat` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/community.html](https://learn-create-play-chat.vercel.app/community.html)

The **Chat** pillar brings real-time hangouts together into **Community & 3D World**: an open-world 3D clubhouse where you can walk around freely while chatting, talking in voice/video rooms, using private helper rooms, or sending direct messages.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/community.html` | `community.html`, `community.js`, `community.css`, `commons.js`, `commons.css`, `voice.js`, `voice-capture.js` | Open-world 3D clubhouse merged with shared chat, voice/camera rooms, live captions, direct messages, and private AI helper rooms |
| Site-wide Presence | `presence.js` | Tracks online visitors gently across pages, powers the viewport-safe "Who is here now" panel (`Anonymous`, `Guest`, `GitHub account`), and yields to `commons.js` when the 3D world is mounted |

*(Standalone `/commons.html` remains available for older bookmarks.)*

## Connected Backend Modules

- `community/server.py` — Core rooms, messages, sessions, presence, and local static server
- `community/hosted_voice.py` — Hosted voice room signaling and membership
- `community/captions.py` — Optional live voice captions

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Shared Core](../shared/README.md)
