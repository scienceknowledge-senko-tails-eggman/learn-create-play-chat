# Learn Pillar (`pillars/learn/`)

**Branch:** `pillar/learn` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/sessions.html](https://learn-create-play-chat.vercel.app/sessions.html)

The **Learn** pillar is organized into **three focused hubs**: **Sessions & Subjects**, **Study & 3D Books**, and **Learning Library**.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/sessions.html` | `sessions.html`, `sessions.js`, `sessions.css`, `learning-round.js`, `lessons.json`, `library.js`, `library.css`, `lesson-lab.js`, `learning-progress.js`, `discussion.js` | **Sessions & Subjects**: all 14 playable 60fps 3D game labs & videos (scaling visually and mechanically across Easy, Medium, and Hard) plus Casual & Competitive live sessions with host delete |
| `/study.html` | `study.html`, `study.js`, `study-tools.js`, `study.css`, `learning-workspaces.css`, `books.js`, `book-import.js` | **Study & 3D Books**: customizable notebooks (templates, paper, fonts, layouts, 10,000-char limit), whiteboards, and the 3D book reader/importer |
| `/uploads.html` | `uploads.html`, `uploads.js`, `uploads.css`, `languages.js`, `language-practice.json`, `religion.js`, `religions.json`, `religion.css` | **Learning Library**: community uploads merged with 7-language spoken practice (`#languages`) and the searchable religion library (`#religion`) |

*(Standalone routes `/books.html`, `/languages.html`, and `/religion.html` also remain available for older bookmarks.)*

## Connected Backend Modules

- `community/practice.py` — Lessons, quiz rounds, live sessions, and host session deletion
- `community/study.py` — Customizable notebooks and whiteboards
- `community/uploads.py` — Community learning uploads
- `community/discussion.py` — Lesson comments and discussion threads
- `community/sync_data.py` — Offline sync for notes, books, and progress

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)
