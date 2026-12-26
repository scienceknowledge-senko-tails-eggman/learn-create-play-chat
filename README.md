# Life in Play

**A free website and apps to explore the [World Atlas](https://life-in-play.vercel.app/atlas.html), learn, make things, play and talk: one thing at a time or several side by side.**

In 7 languages, made with autistic people and people with ADHD in mind, and run by its community.

*Recharge here. Take it into real life.*

[Open the site](https://life-in-play.vercel.app/) · [Open the Town Square](https://life-in-play.vercel.app/#town-square) · [Download the apps](https://life-in-play.vercel.app/downloads.html) · [Run your own copy](docs/run-your-own.md)

[![Latest release](https://img.shields.io/github/v/release/scienceknowledge-senko-tails-eggman/Life-in-Play)](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/releases/latest) [![Regression tests](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/actions/workflows/tests.yml/badge.svg)](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/actions/workflows/tests.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

## What this is

- **Free:** there is no shop, no ads, and no paid plan. You do not need an account.
- **Many things in one place:** for example, play chess, draw on a whiteboard, make music, or talk in a voice room, alone or with friends.
- **On your devices:** use it in a browser, or get the app for your computer, phone, TV or watch.
- **For everyone:** it was made with autistic people and people with ADHD in mind, and everyone is welcome.

## Run by its community

This site belongs to the people who use it, not to one person. It started from a few first ideas. What it becomes next is up to everyone: keep those ideas, change them, or replace them completely.

- **Everyone decides.** Every change, by a person or an AI, goes to a vote in the **Town Square**.
- **The community comes first.** The person who started the project is only a **backup**, so the site does not get stuck while few people use it:
  - They can give a **backup approval** to a change, but only while nobody in the community has rejected it. One rejection cancels it, and the community vote decides. 10 rejections can still undo a change after it goes live.
  - They can **pause** a change for safety, such as a leaked password or harmful code. They have to give a public reason, and the votes still decide once the pause ends.
- **Volunteers help, not managers.** **Stewards** are community members who answer reports, check accessibility and security, review changes, and welcome new people. Anyone can become one. Moderation and security stewards need approval first, from the owner or 10 community members.
- **Anyone can run their own copy.** The code is free. You can put your own version online on free accounts, change anything, and add it to the **Realities** list.

## The Town Square

The Town Square is on the home page, right below the list of things. You can also open it next to something else. It has six tabs:

| Tab | What you can do |
| --- | --- |
| **Votes** | Vote on every proposed change and pull request. Newer changes have a short, easy text in your language, and **Show the original** opens the technical one. Read the reasons and talk about each change under **Discuss this change**. See the full public history. |
| **Ideas** | Share an idea and support other people's ideas. An idea with **5 supporters** becomes a vote by itself. |
| **Roadmap** | See **Now** (approved, being applied), **Next** (open votes), **Later** (top ideas), and **Done** (live). It is built only from votes and ideas. |
| **Stewards** | See who volunteers for what, or sign up yourself: moderation, accessibility, security, reviews, or welcome. Approve people who want to moderate or help with security. You can stop any time. |
| **Realities** | Visit other versions of this site that community members run. Each one can look and work completely differently. |
| **Run your own** | Copy the code, put your own version online, and see how this site is built and deployed. |

Reading is open to everyone. To vote, post, or volunteer, sign in with GitHub on the Account page. One GitHub account gives one vote, so nobody can vote many times.

### How a vote works

- **10 approvals** apply a change. **10 rejections** stop it.
- **Owner backup:** while nobody has rejected a change, the project's owner can approve it as a backup. Any rejection cancels the backup.
- **The 7-day rule:** while the community is small, a change that has been open for 7 days, with at least **3 voters**, goes the way most of them voted. A tie keeps waiting.
- **When a change is edited:** approvals and the 7 days start again on the same pull request, because people approved an older version. Rejections stay. The history keeps every vote.
- When a vote reaches a result, a **5-minute timer** starts. You can still change or confirm your vote. Then the result is final.
- An approved pull request merges and goes live by itself. A rejected one is closed. If the community rejects a change that is already live, it is undone.
- **Changes made with AI** follow exactly the same vote.

### Who may do what

| Action | Who |
| --- | --- |
| Read votes, ideas, and comments | Everyone |
| Comment, share ideas, become a steward | Anyone signed in with GitHub |
| Vote, approve a steward, vote to remove a public room | Anyone whose GitHub account is at least **30 days old** |
| Edit a pull request | Only the person who opened it, and people with write access to the project on GitHub. There is no edit button on the site. |
| Put a vote on hold for 24 hours | **Moderation** and **security** stewards, after the owner or 10 people approved them |
| Pause a change for safety, or give a backup approval | The owner |

Stewards have one vote, like everyone else.

### Protection against trolls and bots

- **Too many edits:** when a pull request is edited 3 times in one day and people lose their approvals each time, approving it **rests for 24 hours**. Every new edit makes the rest start again. Other changes are not affected, and rejecting always works.
- **Fast clicking:** you can change your vote on one change 4 times in 10 minutes and 12 times a day. After that your last vote stays.
- **Strange votes:** an approved steward can put a vote on hold with a public reason. No vote is lost, voting continues, and the hold ends by itself. A steward can hold the same vote only once a week.
- **Flooding the site:** every button and form has a speed limit for each person, like 5 new public rooms an hour. Normal use, whole classes, and saved offline work stay far below the limits.
- **Cloud Apps:** each person can have one app open at a time, because there are only two places.

Anyone can suggest a change on the [Feedback page](https://life-in-play.vercel.app/feedback.html) or in **Ideas**. You can say whether you used AI, and you choose how your name is shown.

## Other versions: Realities

A **reality** is another copy of the site, run by someone in the community on their own free GitHub and Vercel accounts. It can keep this site's ideas or become something completely different. Each reality has its own address, its own votes, and its own Town Square, and runs at the same time as this one. You can switch between them from the **Realities** tab.

Because each copy runs on its creator's own free plans, adding more realities does not use up this site's free limits.

To add one: [run your own copy](docs/run-your-own.md), then open a pull request that adds it to [`community/realities.json`](community/realities.json). The community votes on it like any other change.

## Find your way around

The home page asks **What do you want to do?** and shows everything in one list. There are no sections to learn.

- **World Atlas** and **AI Guide** are the big tiles at the top.
- **Good together** opens two things at once, like Chess and YouTube.
- **All things** is the full list. Filter it with **Calm**, **Quick**, **With people**, **Make things**, or **Real world**.
- **Continue** brings back what you had open last time.
- The **Town Square** comes right after the list.

### One thing or many things

- **One thing** shows a single thing, big and calm. The others wait, and nothing is lost.
- **Side by side** shows two things at once, or three on a wide screen. Drag the line between them to change their size.
- Everything you open keeps running. Music plays on while you play chess. You can have up to 8 things open.
- Copy the address to share the same pair with a friend.

### The bar at the top

- **Home:** the list of things. What you opened stays open.
- **Your open things:** press one to go to it, or **×** to close it.
- **Open something** (or press ⌘K / Ctrl+K): search for any page or tool, and choose whether to open it side by side.
- **Tools:** the full menu, colours and themes, focus mode, Work together, sound, picture quality, language, who is online, offline download, apps, and accessibility settings.

The starting look is **Game World**: a moving 3D world behind the pages, big colourful buttons, and sound effects. **Appearance** changes colours, wallpaper, skin, motion, and layout, and has themes for game consoles and characters. **Graphics & sound** has the picture quality (automatic, or six levels), 8 art styles, and the sound volume.

You can choose **Edit main page** to change what the home page shows. The **Island** is a small 3D world to walk around, with stars to collect and a clubhouse to look into.

## What you can do

### See and learn

- **World Atlas:** A world map with short stories about how money, digital identity, and AI change daily life. Compare two countries. **AI and prices** compares three buyers and one seller. Its future budgets are made-up examples, not predictions. In 7 languages.
- **Explore:** One place for everything to see, read, play, and hear. It has 14 topics, each a living 3D world with a short story, a game on 3 levels, a quick quiz, and a video. It also shows what people share: games, animations, videos, pictures, music, 3D books, whiteboards, articles, and posts. Choose one kind, several, or all of them, and filter by subject. Switch any 3D world between 8 art styles: realistic, cartoon, retro, pixel art, oil painting, pencil sketch, neon, and dream.
- **Live quizzes:** Start a quiz with friends. Choose **Casual** (your own pace) or **Competitive** (with a live scoreboard).
- **Study & 3D Books:** Make private notebooks and whiteboards. Invite a friend to edit with you. Turn a document into a 3D book you can flip through.
- **AI Guide:** What each AI does and costs, in plain words. It sorts them into 5 layers, explains the settings with a kitchen, and has tiny steps to start. It remembers where you stopped, only on your device
- **Languages & Religion:** Read, listen, speak, and write everyday phrases in 7 languages, and explore the religion library.

### Make things

- **Workshop:** One editor for everything you share. Make a game, a 3D book, a whiteboard, an animation, a video, a picture, music, an article, or a whole topic, and mix them in one post. The built-in **Studio** edits photos, video, and sound in layers on a timeline, with 3D worlds and objects, drawing, text, a music maker, voice recording, and the same 8 art styles. Describe a scene in words to get a start. Remix any topic or shared post, or edit one post together with friends.
- **Theme Library:** Find colour themes other people made, or save and share your own.
- **Code, Terminal & AI:** The **Code Studio** lets beginners write and run Python, JavaScript, or web pages, draw with code, paint and add emojis on the code page, and earn XP with game-like effects and sounds (all optional). A friendly coach and the AI suggest clear names. Code **live with friends** with coloured cursors and a shared terminal. Use the terminal in the browser or on your own computer, and the **AI task helper** gives you one small step when you feel stuck.

- **Cloud Apps:** Open an Ubuntu desktop with Windows and Android windows beside Code, Terminal & AI. You can also open individual Windows apps (Notepad++, 7-Zip, SumatraPDF, WinMerge on Wine 10) or Android 12 apps (Firefox, F-Droid, Notes, Paint, Calculator, Shattered Pixel Dungeon, Antimine) for up to 45 minutes at a time, alone or together. You choose how much internet the app can use. You can also install your own Android app (`.apk`, up to 200 MB). Sign in and choose My files to keep Documents on Linux and Windows and files in Android internal storage. Temporary sessions discard files on close.

### Games

Each game is its own thing in the list:

- **Chess:** against the computer, with a friend on the same device, or by sharing a link. Chess also has a 3D board.
- **Block Battle:** play alone (with an always slow choice), with a friend on the same device, or online with up to 8 people. For online play, choose **Play online with friends**, then **Open a room**, and send the invite link.
- **Color Clash:** a 3D card game of matching colors and numbers. Play against the computer, with a friend on the same device, or online with up to 8 people.
- **Sudoku** and **Solitaire.**
- **Retro consoles:** RetroArch, for homebrew and your own game files.
- **Flash games:** Ruffle plays old Flash games.
- **itch.io games:** play free browser games.
- **Roblox:** paste a Roblox game link to play it or share it with friends. It opens in Roblox. You can also get **Roblox Studio** (Windows and Mac) and beginner lessons to make your own game.
- **Godot:** make your own game in the Godot game editor.

### Be with people

- **Listening Room:** Play built-in music, your own audio file, or a music link. Choose **Listen together** to share it with friends. Each person sets their own volume.
- **YouTube:** Watch lesson videos, or paste a video or playlist link.
- **3D World:** Walk around with the keyboard or buttons. Pick a look: Real 3D, Retro Arcade, Pixel Voxel, or Twilight Cozy. Collect 8 stars.
- **Rooms:** Text rooms (General, Learning together, Daily life) and voice rooms (Study room, Coffee chat). Voice rooms can use a camera and show live captions.
- **Helper rooms:** A private room where an AI can help you.
- **Messages:** Find people and send direct messages.

## Do things together

There are two ways:

1. **Work together:** Press **Tools**, then **Work together**. It opens the Work together panel in the Room Hub. Pick a group size (2, 4, 6, or 8 people), choose **Create private room**, and send the invite link.
2. **On the page:** Some pages have their own button: **Read together** (Study and 3D Books), **Listen together** (Listening Room), and **Watch together** (YouTube).

In a room, you can share your screen and turn on your microphone. Microphones start off. The host can let guests edit or play too. The host can also share their colour theme with everyone in the room.

## Make it comfortable

- **7 languages:** English, Arabic, Spanish, French, Chinese, Hindi, and Portuguese.
- **Accessibility:** Change text size, contrast, motion, and sound.
- **Look:** Change colours, wallpaper, and layout. Make your own colour theme with 3, 4, or 5 colours.
- **Offline:** Download the site to use it without the internet. Your changes sync when you are back online. Live rooms and AI need the internet.

## Accounts and privacy

You can use the site as a guest. You do not need an account.

If you sign in with GitHub, your name, private work, and conversations follow you to other browsers and to the apps.

In the desktop app, GitHub sign-in opens in your normal browser. The app shows you a short code to type there. This means Google sign-in and passkeys on GitHub work too.

On the **Account** page, you choose:

- How you show in the "here now" list: **Anonymous**, **Guest**, or your **GitHub account**.
- Whether others see a small icon for your device, system, and browser.
- Whether people can find your profile and send you messages.

## Apps

There are apps for **computers** (Windows, macOS, Linux), **phones and tablets** (Android, iPhone, iPad), **TVs** (Android TV, Apple TV) and **watches** (Wear OS, Apple Watch).

- The download page picks the right file for your device.
- Computers, phones, tablets, and Android TV tell you about a new version or install it on their own. For watches and Apple TV, download the new version yourself.
- The Windows and Linux apps use Electron. The others are native.
- The Windows, macOS, Linux, and Android apps come for ARM64 and x64.

How to install:

- **Windows:** Open the `.exe` file.
- **macOS:** Open the `.dmg` file and drag the app into Applications. The Mac app is a small native Swift app (about 1 MB) that works on Apple silicon and Intel Macs. If macOS blocks it the first time, open **System Settings → Privacy & Security** and click **Open Anyway**.
- **Linux:** Use the AppImage, or the Flatpak, Snap, `.deb`, `.rpm`, or Arch package.
- **Android phones, tablets and Android TV:** Open the `.apk` file.
- **iPhone and iPad:** Install with SideStore, AltStore, TrollStore, or Sideloadly.
- **Apple TV:** Shows the full website. Sign the `.ipa` file yourself before you install it.
- **Watches:** Votes, chat, lessons, quizzes, and who is here. Use the Wear OS `.apk`, or sign the Apple Watch `.ipa` file yourself. Another watch with a browser can open the [watch view](https://life-in-play.vercel.app/watch.html).

[Download the apps](https://life-in-play.vercel.app/downloads.html)

## Free plan usage

The home page has a live meter. It shows how much of the free GitHub and Vercel plans the site uses. You can turn each card over to see other options for when the free plans are not enough.

Everyone can also see [every deployment](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/deployments) and [every automatic check and build](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/actions). A Vercel dashboard belongs to one account and holds secret keys, so it cannot be shared safely. To get your own dashboard, [run your own copy](docs/run-your-own.md).

## How the code is organised

People see one list of things ([site/things.json](site/things.json)). Behind it, the code is split into **6 folders** named after what people see, plus a **shared** core. All of them run on the same website.

| Name | Folder | What it holds | Guides |
| --- | --- | --- | --- |
| **Home** | `site/home/` | Home page, Town Square (Votes, Ideas, Roadmap, Stewards, Realities), Island, Feedback, Account, app downloads, usage meter | [README](site/home/README.md) · [AI guide](site/home/AGENTS.md) |
| **World Atlas** | `site/atlas/` | A world map with stories about money, digital identity, and AI, plus country facts, in 7 languages | [README](site/atlas/README.md) · [AI guide](site/atlas/AGENTS.md) |
| **Explore** | `site/explore/` | Explore (topics and shared posts), live quizzes, Study & 3D Books, Languages & Religion, AI Guide | [README](site/explore/README.md) · [AI guide](site/explore/AGENTS.md) |
| **Workshop** | `site/workshop/` | Workshop (games, books, boards, Studio), Themes, Code, Terminal & AI, Cloud Apps | [README](site/workshop/README.md) · [AI guide](site/workshop/AGENTS.md) |
| **Games** | `site/games/` | Games: Chess, Block Battle, Color Clash, Sudoku, Solitaire, retro consoles, Flash, itch.io, Godot | [README](site/games/README.md) · [AI guide](site/games/AGENTS.md) |
| **Rooms** | `site/rooms/` | Community & 3D World, rooms, who is online, Listening Room, YouTube | [README](site/rooms/README.md) · [AI guide](site/rooms/AGENTS.md) |
| **Shared** | `site/shared/` | Code every page uses: the space (side by side and focus), themes, menu, languages, offline sync | [README](site/shared/README.md) · [AI guide](site/shared/AGENTS.md) |

Other useful files:

- [AGENTS.md](AGENTS.md): the main guide for people and AI tools working on the code.
- [docs/STYLE_GUIDE.md](docs/STYLE_GUIDE.md): how to write clear code.
- [site/folders.json](site/folders.json): a map of which folder owns each file.
- `prototype/media/`, `prototype/i18n/`, and `prototype/games/godot/editor/` hold large files. Do not move them, because live links depend on them.

### Run it on your computer

```bash
npm ci --ignore-scripts                                    # Install what the project needs
npm run build                                              # Build the site into dist/
node --test tests/*.mjs                                    # Run the JavaScript tests
PYTHONPATH=community python3 -m unittest discover -s tests # Run the Python tests
```

The site is written in JavaScript and Python, and Three.js draws the 3D worlds. It runs on Vercel, with a Turso database. [Run your own copy](docs/run-your-own.md) · [Hosting and setup](docs/vercel-migration.md)

## Help make it

You are welcome to add an activity, share art, build a tool, fix a bug, or improve accessibility or translations. You can work by hand or with AI. You can also change the site's direction completely, if the community agrees.

1. Make a branch and open a pull request into `main`.
2. Wait for the automatic checks to pass.
3. Ask the community to vote in the Town Square.

The [contributing guide](CONTRIBUTING.md) has the full steps.

[Share feedback](https://life-in-play.vercel.app/feedback.html) · [Open an issue on GitHub](https://github.com/scienceknowledge-senko-tails-eggman/Life-in-Play/issues/new/choose)

## Community and safety

- [Code of Conduct](CODE_OF_CONDUCT.md): be kind and patient, how to report a problem, and how stewards and the community handle it.
- [Contributing guide](CONTRIBUTING.md): how to suggest, build, and get a change approved by the community.
- [Security policy](SECURITY.md): report security problems privately, not in a public issue.
- [Accessibility statement](ACCESSIBILITY.md): what the site does to help, known limits, and how to report a barrier.
- [Run your own copy](docs/run-your-own.md): fork, deploy on free plans, and join the Realities list.

## License

This project is shared under the [MIT License](LICENSE), so anyone may copy, change, and run it. Code and files from other projects keep their own licenses, for example Godot (MIT), Inter (SIL Open Font License), and chess.js (BSD-2-Clause). [Bundled works and licenses](docs/hosting.md#works-and-licenses-bundled-with-the-app)

## Contributors

- **The community:** everyone who votes, shares ideas, volunteers as a steward, or runs a reality. You decide what this site becomes.
- **OpenAI Codex:** building features, tests, and docs. [Codex on GitHub](https://github.com/codex)
- **Google Antigravity:** network settings for Cloud Apps (then called Shared apps), faster sandbox start-up, support for bigger Android apps, tests, and docs. [Antigravity on GitHub](https://github.com/google-antigravity)
- **Anthropic Claude (Claude Code):** checks across browsers, desktop, and phones, fixes for the iOS, Android, and desktop apps, faster and steadier database writes, GitHub sign-in in the desktop app, the usage meter, and tests. [Claude Code](https://claude.com/claude-code)

Thanks for visiting. See you in the Town Square.
