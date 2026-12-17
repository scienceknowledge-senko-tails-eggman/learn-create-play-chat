# Learn Create Play Chat

**A free website where people learn, make things, play games, and talk together.**

[Open the site](https://learn-create-play-chat.vercel.app/) · [Download the apps](https://learn-create-play-chat.vercel.app/downloads.html) · [Share feedback](https://learn-create-play-chat.vercel.app/feedback.html)

## What this is

This is a hobby project. It is free. There is no shop, no ads, and no paid plan.

You can do many things in one place. For example, you can play chess, draw on a whiteboard, make music, or talk in a voice room. You can do these alone or with friends.

I made the site with autistic people and people with ADHD in mind. Everyone is welcome.

## What you can do

### Learn

- **Sessions & Subjects:** 14 topics. Each one has a 3D model you can turn, a short video, and small challenges.
- **Study & 3D Books:** Take notes with headings and checklists. Read books in 3D.
- **Learning Library:** Upload your own files, practise languages, and read about religions.

### Create

- **Media Studio:** Edit drawings, photos, videos, sound, and music.
- **Themes:** Pick colours for the site, or make your own and share them.
- **Dashboards:** Turn data into charts, graphs, and diagrams.
- **Terminal & AI:** Use a terminal in the browser, or install the command-line tool on your computer.

### Play

- **Games:** Chess, Sudoku, Solitaire, RetroArch, Ruffle (Flash), itch.io, and the Godot game editor.
- **Listening Room:** Play music and listen with friends.
- **YouTube:** Watch a lesson video or paste any video link.
- **Shared apps:** Run small Linux, Windows, or Android apps in a safe sandbox for 10 minutes, then share them with friends.

### Chat

- **Community & 3D World:** Walk around a 3D world. Join text, voice, or video rooms. See who is online.
- **Messages:** Find people and send direct messages.

## Do things together

1. Open **Work together** on any page.
2. Make a private room for 2, 4, 6, or 8 people.
3. Send the invite link to your friends.

In a room, you can share your screen. On some pages, friends can also control the activity with you. Microphones start off.

Each page has its own room. If you change to another activity, make a new room on that page.

## Make it comfortable

- **7 languages:** English, Arabic, Spanish, French, Chinese, Hindi, and Portuguese.
- **Accessibility settings:** Change text size, contrast, motion, and sound.
- **Focus:** Hide the side menu and top bar to see less on screen.
- **Reduce motion:** Stops moving animations.
- **Offline:** Download the site to use it without the internet. Your changes sync when you are back online.

## Accounts

You can use the site as a guest. You do not need an account.

If you sign in with GitHub, your profile and private work follow you to other browsers and to the apps.

In the desktop app, GitHub sign-in opens in your normal browser. The app shows you a short code to type there. This means Google sign-in and passkeys on GitHub work too.

## Apps

There are apps for **Windows, macOS, Linux, Android, and iOS**. Each app has an ARM64 version and an x64 version, except iPhone and iPad (ARM64 only). They update on their own.

- **Android:** Open the `.apk` file to install it.
- **iPhone and iPad:** Install the `.ipa` file with AltStore, SideStore, or Sideloadly.

[Download the apps](https://learn-create-play-chat.vercel.app/downloads.html)

## Votes: how changes are approved

Anyone can suggest a change on the [Feedback page](https://learn-create-play-chat.vercel.app/feedback.html). You can say whether you used AI, and you can choose how your name is shown.

Every suggestion and pull request shows up in **Votes** on the home page.

- A change goes live when **the owner approves it** or when **10 people approve it**.
- If **10 people reject it**, it is stopped, even if the owner approved it.
- **Changes made with AI** must pass the same vote before they can be merged.

## Free plan usage

The home page has a live meter. It shows how much of the free GitHub and Vercel plans the site uses. You can turn each card over to see other options for when the free plans are not enough.

## How the code is organised

The code is split into **5 pillars** plus a **shared** core. Each pillar has its own folder and its own Git branch. All of them run on the same website.

| Pillar | Folder | Branch | What it holds | Guides |
| --- | --- | --- | --- | --- |
| **Home** | `pillars/home/` | `main` | Home, Votes, Feedback, Account, app downloads, usage meter | [README](pillars/home/README.md) · [AI guide](pillars/home/AGENTS.md) |
| **Learn** | `pillars/learn/` | `pillar/learn` | Sessions & Subjects, Study & 3D Books, Learning Library | [README](pillars/learn/README.md) · [AI guide](pillars/learn/AGENTS.md) |
| **Create** | `pillars/create/` | `pillar/create` | Media Studio, Dashboards, Themes, Terminal & AI | [README](pillars/create/README.md) · [AI guide](pillars/create/AGENTS.md) |
| **Play** | `pillars/play/` | `pillar/play` | Games, Listening Room, YouTube, Shared apps | [README](pillars/play/README.md) · [AI guide](pillars/play/AGENTS.md) |
| **Chat** | `pillars/chat/` | `pillar/chat` | Community & 3D World, rooms, who is online | [README](pillars/chat/README.md) · [AI guide](pillars/chat/AGENTS.md) |
| **Shared** | `pillars/shared/` | `main` | Code every page uses: themes, menus, languages, offline sync | [README](pillars/shared/README.md) |

Other useful files:

- [AGENTS.md](AGENTS.md): the main guide for people and AI tools working on the code.
- [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md): how to write clear code.
- [pillars/pillars.json](pillars/pillars.json): a map of which pillar owns each file.
- `prototype/media/`, `prototype/i18n/`, and `prototype/games/godot/editor/` hold large files. Do not move them, because live links depend on them.

### Run it on your computer

```bash
npm ci --ignore-scripts                                    # Install what the project needs
npm run build                                              # Build the site into dist/
node --test tests/*.mjs                                    # Run the JavaScript tests
PYTHONPATH=community python3 -m unittest discover -s tests # Run the Python tests
```

The site runs on Vercel, with a Turso database. [Hosting and setup](docs/vercel-migration.md)

## Help make it

You are welcome to add an activity, share art, build a tool, fix a bug, or improve accessibility or translations. You can work by hand or with AI.

1. Make a branch and open a pull request into `main`.
2. Wait for the automatic checks to pass.
3. Wait for approval in Votes.

[Share feedback](https://learn-create-play-chat.vercel.app/feedback.html) · [Open an issue on GitHub](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/issues)

## License

I have not chosen a license for my own work yet. Code and files from other projects keep their own licenses, for example Godot, Inter, and chess.js.

The offline video tool uses FFmpeg WebAssembly core 0.12.10, under GPL-2.0-or-later. [Its source code](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/c3a763857c5e615ae8674715ad5e4f63ff469e9d)

## Contributors

- **OpenAI Codex:** building features, tests, and docs. [Codex on GitHub](https://github.com/codex)
- **Google Antigravity:** network settings for Shared apps, faster sandbox start-up, support for bigger Android apps, tests, and docs. [Antigravity on GitHub](https://github.com/google-antigravity)
- **Anthropic Claude (Claude Code):** checks across browsers, desktop, and phones, fixes for the iOS, Android, and desktop apps, faster and steadier database writes, GitHub sign-in in the desktop app, the usage meter, and tests. [Claude Code](https://claude.com/claude-code)

Thanks for visiting. See you around.
