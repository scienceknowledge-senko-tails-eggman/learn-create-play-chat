# Learn Create Play Chat

**A free community playground for whatever sounds fun to do together.**

Think of it as an online clubhouse. You might come for a game of chess, switch to a whiteboard to sketch an idea, then make something or talk in a voice room, all on the same site. Bring a friend, watch what someone is making when they share their screen, jump in when they invite you, or make something on your own.

I started this hobby project as a space people could fill with whatever they find fun or interesting. A game, a tool, a lesson, or an experiment can belong here just because someone would enjoy trying it with others. The playground can grow in different directions as people bring their own ideas. The site was designed with autistic people and people with ADHD in mind, and everyone is welcome.

## Five Pillars, One Live Site

To keep the codebase calm and easy to navigate for both humans and AI agents, the project is split into **five clear pillars** plus a small **shared core**. Every pillar has its own folder and its own Git branch, and all five connect to the same live website: [learn-create-play-chat.vercel.app](https://learn-create-play-chat.vercel.app/).

| Pillar | Folder | Branch | What lives here | Guide |
| --- | --- | --- | --- | --- |
| **Home** | `pillars/home/` | `main` | Separate Home section (`Home`, `Votes`, `Feedback`, `Account`) + top-bar `Apps` downloads | [Home README](pillars/home/README.md) · [AI guide](pillars/home/AGENTS.md) |
| **Learn** | `pillars/learn/` | `pillar/learn` | `Sessions & Subjects` (14 3D+Video topics + live sessions), `Study & 3D Books`, `Learning Library` (uploads, languages, religion) | [Learn README](pillars/learn/README.md) · [AI guide](pillars/learn/AGENTS.md) |
| **Create** | `pillars/create/` | `pillar/create` | Unified embedded `Media Studio` (Drawing, Images, Video, Sound & Music), embedded `Dashboards`, `Theme Library`, `Terminal & AI` | [Create README](pillars/create/README.md) · [AI guide](pillars/create/AGENTS.md) |
| **Play** | `pillars/play/` | `pillar/play` | `Games` (Chess, Sudoku, Solitaire, RetroArch, Ruffle, itch.io, Godot), `Listening Room`, `YouTube`, `Shared apps` | [Play README](pillars/play/README.md) · [AI guide](pillars/play/AGENTS.md) |
| **Chat** | `pillars/chat/` | `pillar/chat` | Unified `Community & 3D World` (open-world walking + text/voice/video rooms, helper rooms, live presence) | [Chat README](pillars/chat/README.md) · [AI guide](pillars/chat/AGENTS.md) |
| **Shared** | `pillars/shared/` | `main` | Small shared core: API client, themes/Look Studio, top/bottom workspace bars, languages, offline sync | [Shared README](pillars/shared/README.md) |

- **Human & AI Contributor Guide (Single Source of Truth)**: [AGENTS.md](AGENTS.md) (auto-detected by ChatGPT/OpenAI Codex, Claude Code, Gemini/Antigravity, GitHub Copilot, Cursor, Windsurf, Cline/Roo Code, Aider, Continue, Amazon Q, JetBrains Junie, and `llms.txt` readers)
- **Plain-English Code Style Guide**: [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md)
- **Machine-Readable Pillar Map**: [pillars/pillars.json](pillars/pillars.json)
- **Heavy Static CDN Assets**: `prototype/media/`, `prototype/i18n/`, and `prototype/games/godot/editor/` stay in `prototype/` so live jsDelivr links never break.

### Quickstart

```bash
npm ci --ignore-scripts                                    # Install dependencies, including Three.js
npm run build                                              # Build the full site into dist/
node --test tests/*.mjs                                    # Run JavaScript tests
PYTHONPATH=community python3 -m unittest discover -s tests # Run Python & structure tests
```

## Explore the playground

Learn with rotatable 3D models and drag-and-drop challenges. Make a drawing, build a beat, or put together a video without bringing a file. Play on a 3D table or use the keyboard board. Take notes with headings and checklists or draw together on a whiteboard. You can also walk around the 3D Commons before heading into a room with friends.

Choose **Watch a video** in any built-in lesson to see a YouTube video on that topic. **Custom video** opens the original playground clip with its captions and transcript. Under **More tools**, open **YouTube** to watch a lesson video or paste a video or playlist link. [Open YouTube tools](https://learn-create-play-chat.vercel.app/youtube.html)

Open **Listening Room** from **Music** or **More tools**. Play a built-in track or a file from your device, then use **Listen together** to start a private room and share the music. Guests choose when to start listening and set their own volume. The animated overlay follows play and pause and respects **Reduce motion**. [Open Listening Room](https://learn-create-play-chat.vercel.app/music.html)

Choose **Explore in 3D** on the home page to rotate a miniature clubhouse and select a room. **Sections** and **Top bar** open or close independently. **Focus** collapses both to give the current activity more space. Select it again to restore the previous layout. These choices stay with your browser as you move around the site. Choose **Reduce motion** in **Accessibility** to keep transitions still.

Browse as a guest, or sign in with GitHub to keep your profile and private work across browsers. Accounts can choose a logo, decide how they appear online, find other people, and send direct messages. [Redesign feature checklist and account setup](docs/playground-redesign.md)

Open the playground terminal in your browser to browse learning topics, list notebooks, check progress, or ask for an AI suggestion. To use your own terminal, copy one setup command for macOS, Linux, or Windows. It gets the CLI and installs Node.js in your user folder if needed. [Open Terminal](https://learn-create-play-chat.vercel.app/terminal.html) · [Terminal and learning workspace guide](docs/terminal-and-learning.md)

## Work together

Open **Work together** on the page you want to use, create a private room for **2, 4, 6, or 8 people**, and share the invite. The host can share their screen for guests to watch or turn on shared controls where supported so guests can join in. Room members can see one another’s pointers on the page. Microphones start off. Each activity room belongs to its page. When your group switches activities, open **Work together** on the new page and share a fresh invite.

| What you want to do | How you can do it together |
| --- | --- |
| Write a blog article, post, or learning topic | Edit a shared draft together, including its subject, title, and text. The host decides when to copy the draft into the editor and publish. |
| Edit a photo, video, music, or sound effect | Share the preview and adjust the Media Studio controls together. The host selects the source file and handles rendering or export. |
| Play chess, sudoku, or solitaire | Play the host’s board using shared controls. Guests can use a mouse, keyboard, or supported controller. |
| Use the Godot web editor, RetroArch, Ruffle, or itch.io | Share the tool on screen and work or play together while the host handles controls inside the embedded tool. |
| Learn a subject or practice a language | Use shared lesson controls, screen-share a lesson, scripture, or language exercise, or join a self-paced or competitive learning session. |
| Watch YouTube or read 3D books | Open **Work together** and share your tab with the room. For a video, select tab audio in your browser's sharing picker when available. |
| Listen to music | Share a built-in track or a local audio file. For Spotify, SoundCloud, or Apple Music, choose **Share tab audio** when your browser and provider offer it. |
| Take notes and brainstorm | Invite editors to a private notebook or whiteboard. |
| Shared apps | Open a Vercel app and invite people to watch, point or take control together. |
| Hang out and help someone get started | Use shared text and voice rooms, or open a private task helper and share your screen when you choose. |

Screen sharing uses your browser’s picker. Shared controls stay inside the supported features listed above. Guests can watch third-party embeds through screen sharing.

Open **Themes** to choose a preset or design and save your own palette. A host can apply a theme to everyone in a private activity room or live learning session, including people who join later. Each person can switch back to their own theme at any time. High contrast takes priority.

Choose **Save to library** in the theme editor to keep a custom palette under **My themes**. Library saves start private. You can make one invite-only, renew its link, or publish it so anyone can find, preview, and apply it. Your library is tied to your guest profile or account. [Browse the Theme Library](https://learn-create-play-chat.vercel.app/themes.html)

Choose **Save a copy** on a public or invited theme to get a private copy you can edit and share independently.

Open **Offline** in the header while connected and choose **Download for offline use** or **Update offline download**. The download includes built-in activities and the on-device photo, audio, and video renderer. Open existing notebooks, whiteboards, and library items once online to make them available later. Use **Keep file offline** on library attachments you want to edit without a connection.

Save theme edits, notes, and media as usual. In Media Studio, choose **Save edited file to My library** to sync an export privately. Saved edits and built-in lesson completions sync when the app is open again with a connection, using the same guest profile or account. If two people edit the same note, Study Space keeps the offline draft and lets you choose a version. You can review or download unsynced edits from **Offline**. Live rooms, AI services, and browsing shared libraries need a connection.

The offline renderer uses FFmpeg WebAssembly core 0.12.10, distributed under GPL-2.0-or-later. [Renderer source and build scripts](https://github.com/ffmpegwasm/ffmpeg.wasm/tree/c3a763857c5e615ae8674715ad5e4f63ff469e9d)

The site offers seven interface languages and settings for text size, contrast, motion, and sound. The task helper and Media Studio can use Ollama, LM Studio, or a personal AI provider key.

Open **Shared apps** from **More tools**. Choose Linux apps (Text editor, Calculator, Web browser), Windows apps through Wine (Notepad, Internet Explorer), or Android 15 apps through Robolectric (Sketchpad, Wiki reader). Pick a network access policy before launching (**App default**, **Offline**, **Safe allowlist**, or **Public internet** with private subnets blocked), and switch network access live while the session is running. Use **Work together → Share app** to stream the app to invited guests and optionally grant control. The launcher follows your theme. Apps run in isolated Vercel Sandboxes with a 10-minute limit. Closing the app discards its files.

**Run your own APK** is experimental. Choose a trusted standalone APK up to 3 MiB. The site sends it to a temporary Vercel Sandbox, translates single-DEX or multi-DEX bytecode with dex2jar, and opens its launcher activity in Robolectric with optional network access and keyboard/touch forwarding. Apps depending on native Android libraries, Google Play services, device hardware, or WebView rendering may still fail. Use **Share app** to let others watch or control the session.

Open **Live Site Changes & Community Voting** on the home page (visible by default, with Minimize and Hide options) to vote on feature requests, bug reports, and GitHub pull requests submitted with or without AI. Reaching **10 approvals** applies the change automatically and syncs GitHub and the live site with a live percentage progress bar; **10 rejections** declines it—including overriding owner decisions so no single person gatekeeps the site. Submit proposals with privacy controls (`both`, `user only`, `AI only`, or `anonymous`) on the Feedback page.

Open **Native apps** from the home page or **More tools** to download native builds for **Windows, macOS, Linux, Android, and iOS** in both **x64** and **ARM64** directly from the site without opening GitHub. Every native app syncs live with the main site and includes automatic updates backed by GitHub Releases. [Open Native Apps](https://learn-create-play-chat.vercel.app/downloads.html)

This is a free hobby project for personal and community use. There’s no shop, donation page, or paid membership. [Open Learn Create Play Chat](https://learn-create-play-chat.vercel.app/) · [Hosting and setup](docs/vercel-migration.md)

## Contribute however you like

Bring an idea you’d enjoy trying here. You’re welcome to suggest a new activity, share art, build a tool, improve accessibility or translations, or report a bug. Contributions made by hand and contributions made with AI are both welcome. I’d like to see what other people make of this space. [Share feedback on the site](https://learn-create-play-chat.vercel.app/feedback.html) · [Open an issue on GitHub](https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat/issues)

I haven’t chosen a license for my own contributions yet. Bundled third-party code and assets carry their own license notices, including Godot, Inter, and chess.js.

## Contributors

- **OpenAI Codex** contributed implementation, testing, and documentation. [Codex on GitHub](https://github.com/codex)
- **Google Antigravity (Gemini)** contributed Shared Apps network support, sandbox snapshot provisioning, multi-DEX APK support, testing, and documentation. [Antigravity on GitHub](https://github.com/google-antigravity)
- **Anthropic Claude (Claude Code)** contributed the cross-platform audit (browser, desktop, and mobile on every OS), native app fixes for iOS, Android, and desktop, top-bar and downloads page fixes, and testing. [Claude Code](https://claude.com/claude-code)

That’s my story, or maybe just the project’s story so far. See you around.
