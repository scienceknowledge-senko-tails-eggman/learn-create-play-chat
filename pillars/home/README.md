# Home Pillar (`pillars/home/`)

**Branch:** `main`
**Live Site:** [https://learn-create-play-chat.vercel.app/](https://learn-create-play-chat.vercel.app/)

The **Home** pillar is its own separate top-level section right before Learn. It holds the welcome hero, community voting & announcements, homepage customization, feedback, account settings, and top-bar native app downloads.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/` (`index.html`) | `index.html`, `world-map.js`, `map-world.js`, `map-paths.js`, `town-square.js`, `town-square.css`, `governance.js`, `governance.css`, `homepage-customizer.js`, `homepage-customizer.css`, `usage-meter.js`, `usage-meter.css`, `clubhouse-scene.js` | Playable island map, then the Town Square (`#town-square`: Votes `#votes`, Ideas, Roadmap, Stewards, Realities, Run your own), then the welcome hero, 4 pillar entry cards, free-plan usage meter, section customizer + party sync, and 3D clubhouse preview |
| `/feedback.html` | `feedback.html`, `feedback.js`, `feedback.css` | Submit feature requests, bug reports, and ideas with privacy choices |
| `/account.html` | `account.html`, `account.js`, `account.css` | Profile sign-in, avatar icon, online visitor identity privacy (`Anonymous`, `Guest`, `GitHub account`), and device badge privacy settings |
| `/downloads.html` | `downloads.html`, `downloads.js`, `downloads.css` | Apps recommends compatible native packages first, including Windows and Linux Electron installers. Browser installation and offline options stay available when no compatible installer exists. Apple TV and watch downloads include device and simulator files. |
| `/offline.html` | `offline.html`, `manifest.webmanifest`, app icons | Offline fallback page and PWA install manifest |

## Connected Backend Modules

- `community/governance.py` — Proposals, voting, confirmation timers, and change history logs
- `community/speed_limits.py` — How often one person can do something (used by the whole site)
- `community/homepage_layouts.py` — Saved homepage section visibility and party sync
- `community/feedback.py` — Public feedback submissions
- `community/identity.py` & `community/people.py` — Sessions, profiles, and people directory
- `api/releases.mjs` — GitHub Releases proxy for native installers

## Other Pillars

- [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
