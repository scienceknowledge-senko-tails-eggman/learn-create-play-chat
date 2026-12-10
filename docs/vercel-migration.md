# Run Learn Create Play Chat on Vercel

Vercel serves the site, bundled games and Godot editor, and the Python API from one address. Turso stores community data. LiveKit carries voice and camera streams. The production site is public at [learn-create-play-chat.vercel.app](https://learn-create-play-chat.vercel.app/). The GitHub repository triggers Vercel builds from `main`.

## Connect GitHub and the services

1. Open the [Vercel dashboard](https://vercel.com/new) and import the existing `scienceknowledge-senko-tails-eggman/learn-create-play-chat` repository. Select **Other**, keep the repository root, and use Node 24. The repository declares the build command, static output, API routes, and Python 3.12 runtime.
2. Create an empty [Turso database](https://turso.tech/pricing) for the Vercel deployment. Set its URL and token in the Vercel project's environment variables. The first API request creates the tables and default rooms. Use a separate database if preview deployments should have community access.
3. Add the LiveKit and GitHub credentials below for the corresponding features. The AI helper can use a Groq key or the Vercel project’s built-in OIDC authentication. Set these values in Vercel's dashboard. Keep credentials out of GitHub and out of browser-side environment variables.
4. Deploy and open `/api/health` on the new address. A ready database returns `{"status":"ready"}`. Verify the hosted features before switching the public GitHub Pages address.

| Vercel environment variable | Enables |
| --- | --- |
| `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` | Shared and private chat, comments, competitive and casual sessions, notebooks, whiteboards, publishing, and attachments |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` | Voice and camera rooms. Use the `wss://` project URL. Room text chat works with the database alone. |
| `GROQ_API_KEY` or optional `AI_GATEWAY_API_KEY` and `AI_GATEWAY_MODEL` | The default hosted open-model helper and AI Media Studio suggestions. With a Groq key, the app uses `openai/gpt-oss-20b`. Otherwise it uses the Vercel AI Gateway, where the account must qualify for inference. Its default is `meta/llama-3.1-8b`. Without a Gateway API key, the app uses the project’s Vercel OIDC identity. Personal API providers remain available in the task helper. |
| `ONE_STEP_GITHUB_ISSUES_TOKEN` | Bug reports and feature requests submitted from the site. Use a credential scoped to Issues write access for this repository. GitHub issue links work without the credential. |

[Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) · [Vercel Hobby plan](https://vercel.com/docs/plans/hobby) · [Vercel AI Gateway pricing](https://vercel.com/docs/ai-gateway/pricing) · [LiveKit pricing](https://livekit.io/pricing)

## Current production setup

The Vercel project is connected to GitHub and uses Turso Starter. The public routes, database health check, and private-room invitation flow passed on the Vercel address. Voice and camera require LiveKit Cloud configuration. Direct issue submission requires a GitHub Issues credential.

The AI Gateway asked for a payment card before allowing inference. A key from [Groq](https://console.groq.com/keys) can enable the open model without using Vercel AI Gateway. Add the key to the Vercel production environment and redeploy.

## What changed for Vercel

- New attachments can total **3 MiB per save**. Multiple saves can add attachments up to the existing 12 MiB per entry and five-file limit. Media Studio accepts files up to **3 MiB** and exports files below **4 MB**. These bounds leave space for encoding and headers in Vercel's request and response limits.
- Voice and camera start off. A speaker can opt in to share captions. While their microphone is on, their browser may use its speech-recognition service. Participants can read shared captions in the room. Availability depends on the speaker's browser. Room text chat is also available.
- Public chat and collaborative pages check for updates every few seconds while visible and pause those requests when hidden. Hosted AI has a daily cap so a burst of requests cannot use the whole deployment allowance. Provider quotas still apply.
- The GitHub Pages site continues to serve visitors during testing. The new database starts empty. Existing private messages, uploads, and guest cookies do not transfer automatically. Keep any backups private and agree on what data to move before importing it.

[Vercel Function limits](https://vercel.com/docs/functions/limitations)

## Check before switching the public URL

1. In two browser profiles, test shared chat, private invites without older history, whiteboard edits, and a competitive session with speed scoring turned off.
2. Publish a sample topic and post with an attachment and verify a guest can read and comment. Try a private entry and confirm the guest cannot download it.
3. Join a voice room from both browsers. Check that cameras and microphones start off, then test audio, video, captions, and leaving. Confirm the helper can return a real first step and Media Studio can export a small image, audio file, and video.
4. Submit an authorized test issue and check that the same item appears both on the site and in the public GitHub repository. Verify the Godot editor and other games from the Vercel URL.
5. After these checks pass, use the verified Vercel URL as the destination for the public GitHub Pages redirect.

## Local development

To build the Vercel assets on Linux x64, run `npm ci` and `npm run build`. Install the pinned Python requirements for local API work. To exercise the Vercel entry point with a local database, set `ONE_STEP_VERCEL_LOCAL_DB` to a development database path and load `app` from `api/index.py` in a WSGI server. The ordinary Python development server in the [hosting guide](hosting.md) also remains available.
