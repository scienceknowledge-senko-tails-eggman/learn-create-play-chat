# Home Pillar (`pillars/home/`)

**Branch:** `main`
**Live Site:** [https://learn-create-play-chat.vercel.app/](https://learn-create-play-chat.vercel.app/)

The **Home** pillar is the front door to the whole playground. It brings together community voting & announcements, calm navigation to the four other pillars (**Learn, Create, Play, Chat**), homepage customization, feedback, account settings, and native app downloads.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/` (`index.html`) | `index.html`, `governance.js`, `governance.css`, `homepage-customizer.js`, `homepage-customizer.css`, `clubhouse-scene.js` | Main homepage, Live Site Changes & Voting banner, section show/hide + party sync, and 3D clubhouse preview |
| `/feedback.html` | `feedback.html`, `feedback.js`, `feedback.css` | Submit feature requests, bug reports, and ideas with privacy choices |
| `/account.html` | `account.html`, `account.js`, `account.css` | Profile sign-in, avatar icon, and device badge privacy settings |
| `/downloads.html` | `downloads.html`, `downloads.js`, `downloads.css` | Native app downloads for Windows, macOS, Linux, Android, and iOS with OS & CPU filters |
| `/offline.html` | `offline.html`, `manifest.webmanifest`, app icons | Offline fallback page and PWA install manifest |

## Connected Backend Modules

- `community/governance.py` — Proposals, voting, confirmation timers, and change history logs
- `community/homepage_layouts.py` — Saved homepage section visibility and party sync
- `community/feedback.py` — Public feedback submissions
- `community/identity.py` & `community/people.py` — Sessions, profiles, and people directory
- `api/releases.mjs` — GitHub Releases proxy for native installers

## Other Pillars

- [Learn (`pillar/learn`)](../learn/README.md)
- [Create (`pillar/create`)](../create/README.md)
- [Play (`pillar/play`)](../play/README.md)
- [Chat (`pillar/chat`)](../chat/README.md)
- [Shared Core](../shared/README.md)
