# Home Pillar (`pillars/home/`)

**Branch:** `main`
**Live Site:** [https://life-in-play.vercel.app/](https://life-in-play.vercel.app/)

The **Home** folder holds the first screen (every thing in one list), the Town Square, the Island, homepage customization, feedback, account settings, and app downloads.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/` (`index.html`) | `index.html`, `things.js`, `things.css`, `town-square.js`, `town-square.css`, `governance.js`, `governance.css`, `homepage-customizer.js`, `homepage-customizer.css`, `usage-meter.js`, `usage-meter.css` | World Atlas tile, pairs that go well together, every thing with tag filters (from `pillars/things.json`), then the Town Square (`#town-square`: Votes `#votes`, Ideas, Roadmap, Stewards, Realities, Run your own), free-plan usage meter, and section customizer + party sync |
| `/island.html` | `island.html`, `world-map.js`, `map-world.js`, `map-paths.js`, `clubhouse-scene.js` | Walkable 3D island with stars to collect, and the 3D clubhouse preview |
| `/feedback.html` | `feedback.html`, `feedback.js`, `feedback.css` | Submit feature requests, bug reports, and ideas with privacy choices |
| `/account.html` | `account.html`, `account.js`, `account.css` | Profile sign-in, avatar icon, online visitor identity privacy (`Anonymous`, `Guest`, `GitHub account`), and device badge privacy settings |
| `/downloads.html` | `downloads.html`, `downloads.js`, `downloads.css` | Apps recommends compatible native packages first, including Windows and Linux Electron installers. Browser installation and offline options stay available when no compatible installer exists. Apple TV and watch downloads include device and simulator files. |
| `/offline.html` | `offline.html`, `manifest.webmanifest`, app icons | Offline fallback page and PWA install manifest |

## Connected Backend Modules

- `community/governance.py` — Proposals, voting, confirmation timers, and change history logs
- `community/speed_limits.py` — How often one person can do something (used by the whole site)
- `community/homepage_layouts.py` — Saved homepage section visibility and party sync
- `community/github_requests.py` — Sends votes and feedback to GitHub, also after the project gets a new name there
- `community/feedback.py` — Public feedback submissions
- `community/identity.py` & `community/people.py` — Sessions, profiles, and people directory
- `api/releases.mjs` — GitHub Releases proxy for native installers

## Other Pillars

- [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
