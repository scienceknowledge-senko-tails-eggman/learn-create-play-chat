# Learn Pillar (`pillars/learn/`)

**Branch:** `pillar/learn` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/sessions.html](https://learn-create-play-chat.vercel.app/sessions.html)

The **Learn** pillar holds every study and practice experience: interactive lessons (easy, medium, hard), live study sessions, language phrase practice, personal/shared study spaces, 3D books, community uploads, and the world religions library.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| Built-in Lessons (Home & Learn) | `lessons.json`, `library.js`, `library.css`, `lesson-lab.js`, `learning-progress.js`, `discussion.js`, `discussion.css` | Interactive lessons across 3 difficulty levels, 3D labs, progress tracking, and inline discussions |
| `/sessions.html` | `sessions.html`, `sessions.js`, `sessions.css`, `learning-round.js` | Live self-paced and competitive learning rooms with retry-safe quiz answers |
| `/languages.html` | `languages.html`, `languages.js`, `language-practice.json`, `language-tools.css` | Spoken language phrases with audio playback and RTL/LTR support |
| `/study.html` | `study.html`, `study.js`, `study-tools.js`, `study.css`, `learning-workspaces.css` | Personal and shared notebooks plus a collaborative whiteboard |
| `/books.html` | `books.html`, `books.js`, `book-import.js` | 3D book reader and PDF/EPUB/text book importer |
| `/uploads.html` | `uploads.html`, `uploads.js`, `uploads.css` | Community-made learning guides and shared study library |
| `/religion.html` | `religion.html`, `religion.js`, `religions.json`, `religion.css` | Searchable, respectful library of world traditions |

## Connected Backend Modules

- `community/practice.py` — Lessons, quiz rounds, and live learning sessions
- `community/study.py` — Notebooks and whiteboards
- `community/uploads.py` — Community learning uploads
- `community/discussion.py` — Lesson comments and discussion threads
- `community/sync_data.py` — Offline sync for notes, books, and progress

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Chat (`pillar/chat`)](../chat/README.md) · [Shared Core](../shared/README.md)

## Topic lessons

Run `npm ci --ignore-scripts` at the repository root before serving locally or building the static site. The 3D scenes use the installed Three.js modules.

Each topic opens in **3D interactive experience**. Its three steps, reading and quiz follow the chosen difficulty. **Videos** keeps the video sources, transcripts and downloads. The subject grid keeps its thumbnails.

When adding a topic, give it a matching model in `lesson-lab.js`. The 3D section recognizes both old picture and activity progress. New completions use the activity key.
