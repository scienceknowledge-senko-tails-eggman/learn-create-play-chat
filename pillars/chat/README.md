# Chat Pillar (`pillars/chat/`)

**Branch:** `pillar/chat` (merges into `main`)
**Live Site:** [https://learn-create-play-chat.vercel.app/community.html](https://learn-create-play-chat.vercel.app/community.html)

The **Chat** pillar brings real-time hangouts together into **Room Hub**: an open-world 3D clubhouse where you can walk around freely while chatting, talking in voice/video rooms, using private helper rooms, or sending direct messages. It also holds the **Listening Room**, the **YouTube** watch room, and **Cloud Apps** (modern Windows and Android apps you use together).

## Hosting rooms

Sign in and choose **Add public room**. Pick **Here** for built-in text or LiveKit voice. To use another host, first create a server or group there. Pick the room type, then paste a public link you have permission to publish.

- **Discord** accepts server invites and channel links. Channel links require existing server access. Create an invite from the intended channel for new members.
- **Telegram** accepts group usernames and invite links. Voice rooms also accept group call and video chat links.
- Select a listing to check its address. Copy the Room Hub page address to share the listing, or **Copy invite** for direct access. Refresh rooms to pick up new listings.

The site stores public links and room labels. It checks link formats but cannot verify membership, capacity, expiry or live activity. Anyone can read public links. Host permissions and moderation apply. Each provider handles its own messages and calls. Only our two connected rooms copy messages (see below). Use separate channels or groups for simultaneous calls. The existing hide and community deletion controls affect the listing only.

## Connected Discord and Telegram rooms

Our own Discord channel and Telegram group open inside Room Hub. `community/chat_bridge.py` does the copying.

- Everyone can read. People need to sign in to send.
- Messages sent here show up there as `Name (from the website): message`.
- Discord is checked every few seconds while someone has the room open. Telegram delivers messages to us.
- The newest 200 messages are kept. Files show as labels such as `[Photo]`.
- Messages deleted on Discord are removed here while they are among the newest 50. Telegram does not tell bots about deletions.
- Each room also has a call on this site. Discord and Telegram calls stay in their own apps.

Without the four settings below, both rooms stay plain links. Keep the bot keys in Vercel, never in the code.

| Setting | Where it comes from |
| --- | --- |
| `DISCORD_BOT_TOKEN` | Discord Developer Portal → Bot. Turn on **Message Content Intent** too |
| `DISCORD_CHANNEL_ID` | The channel to connect |
| `TELEGRAM_BOT_TOKEN` | `@BotFather`. Also turn off **Group Privacy**, then remove the bot from the group and add it again |
| `TELEGRAM_CHAT_ID` | Put the key in `TELEGRAM_BOT_TOKEN`, then `python3 tools/connect_telegram.py` lists it |

After Telegram's settings are live, run `python3 tools/connect_telegram.py --deliver-to https://learn-create-play-chat.vercel.app` once.

## Pages & Scripts

| Live URL | Files | What it does |
| --- | --- | --- |
| `/community.html` | `community.html`, `community.js`, `community.css`, `commons.js`, `commons.css`, `voice.js`, `voice-capture.js` | Open-world 3D clubhouse merged with shared chat, voice/camera rooms, live captions, direct messages, and private AI helper rooms |
| `/music.html` | `music.html`, `music-room.js`, `music-room.css`, `music-sources.js`, `music.js` | Listening Room for built-in tracks, local audio files, or shared music links, plus header music button |
| `/youtube.html` | `youtube.html`, `youtube.js`, `youtube-player.js`, `youtube.css` | Calm, distraction-free YouTube watch room for lesson videos or shared links |
| `/computer.html` | `computer.html`, `computer.css` (plus `deploy/vercel/computer.js` and `deploy/apps/`) | Cloud Apps: Windows apps on Wine 10 (Notepad++, 7-Zip, SumatraPDF, WinMerge) and Android 12 apps (Firefox, F-Droid, Fossify Notes, Paint and Calculator, Shattered Pixel Dungeon, Antimine, or your own APK) |
| Site-wide Presence | `presence.js` | Tracks online visitors gently across pages, powers the viewport-safe "Who is here now" panel (`Anonymous`, `Guest`, `GitHub account`), and yields to `commons.js` when the 3D world is mounted |

*(Standalone `/commons.html` remains available for older bookmarks.)*

## Connected Backend Modules

- `community/server.py` — Core rooms, messages, sessions, presence, and local static server
- `community/hosted_voice.py` — Hosted voice room signaling and membership
- `community/chat_bridge.py` — Copies messages to and from our Discord channel and Telegram group
- `community/captions.py` — Optional live voice captions
- `api/launch.mjs` — Vercel Sandbox launcher and live network access policy for Cloud Apps

## Back to Main Site & Other Pillars

- [Home (`main`)](../home/README.md) · [Learn (`pillar/learn`)](../learn/README.md) · [Create (`pillar/create`)](../create/README.md) · [Play (`pillar/play`)](../play/README.md) · [Shared Core](../shared/README.md)
