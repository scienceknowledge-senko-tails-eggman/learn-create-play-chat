# Explore (`site/explore/`)

**Live Site:** [https://life-in-play.vercel.app/sessions.html](https://life-in-play.vercel.app/sessions.html)

This folder has **Explore** (topics and everything people share), **Live quizzes**, **Study & 3D Books**, **Languages & Religion**, and the **AI Guide**.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/sessions.html` | `sessions.html`, `library.js`, `posts.css`, `lessons.json`, `topic-page.js`, `learn-stage.js`, `topic-worlds.js`, `worlds-*.js`, `world-game.js`, `post-*.js`, `book-view.js`, `learning-progress.js`, `discussion.js`, `sessions.js`, `sessions.css`, `learning-round.js` | **Explore**: 14 living 3D topics (story, game on 3 levels, quiz, video, 8 art styles) and shared posts with kind and subject filters. **Live quizzes**: Casual & Competitive sessions |
| `/study.html` | `study.html`, `study.js`, `study-tools.js`, `study.css`, `learning-workspaces.css`, `books.js`, `book-import.js` | **Study & 3D Books**: customizable notebooks (templates, paper, fonts, layouts, 10,000-char limit), whiteboards, and the 3D book reader/importer |
| `/uploads.html` | `uploads.html`, `uploads.js`, `learning-games.js`, `learning-games.css`, `learning-record.js`, `page-parts.js` · Languages: `languages.js`, `language-activities.js`, `phrase-practice.js`, `say-aloud.js`, `language-practice.json` · Religion: `religion.js`, `religion-activities.js`, `religions.json`, `religion.css` | **Languages & Religion**: 7 languages with 9 word sets, small games, letters and culture (`#languages`), and 15 traditions with stories, festivals and stamps (`#religion`) |
| `/ai.html` | `ai.html`, `ai-guide.js`, `ai-guide.css`, `ai-layers.js`, `ai-compare.js`, `ai-settings.js`, `ai-steps.js`, `ai-costs.js`, `ai-facts.js`, `ai-record.js`, `ai-parts.js`, `ai-tools.json`, `ai-lessons.json` | **AI Guide**: 5 layers of AI, a comparison of features and prices, settings in plain words, small steps that remember where you stopped, and what you pay each month |

*(Standalone routes `/books.html`, `/languages.html`, and `/religion.html` also remain available for older bookmarks.)*

## Connected Backend Modules

- `community/practice.py` — Lessons, quiz rounds, live sessions, and host session deletion
- `community/study.py` — Customizable notebooks and whiteboards
- `community/uploads.py` — Shared posts, their files, likes, and filters
- `community/discussion.py` — Lesson comments and discussion threads
- `community/sync_data.py` — Offline sync for notes, books, and progress

## Other Folders

- [Home](../home/README.md) · [World Atlas](../atlas/README.md) · [Workshop](../workshop/README.md) · [Games](../games/README.md) · [Rooms](../rooms/README.md) · [Shared Core](../shared/README.md)
