# Run Learn Create Play Chat on Vercel

To run your own copy on free accounts, start with [Run your own copy](run-your-own.md).

Vercel serves the site, bundled games and Godot editor, and the Python API from one address. Turso stores community data. LiveKit carries voice and camera streams. The production site is public at [learn-create-play-chat.vercel.app](https://learn-create-play-chat.vercel.app/). The GitHub repository triggers Vercel builds from `main`.

## Connect GitHub and the services

1. Open the [Vercel dashboard](https://vercel.com/new) and import the existing `scienceknowledge-senko-tails-eggman/learn-create-play-chat` repository. Select **Other**, keep the repository root, and use Node 24. The repository declares the build command, static output, API routes, and Python 3.12 runtime.
2. Create an empty [Turso database](https://turso.tech/pricing) for the Vercel deployment. Set its URL and token in the Vercel project's environment variables. The first API request creates the tables and default rooms. Use a separate database if preview deployments should have community access.
3. Add the LiveKit and GitHub credentials below for the corresponding features. Visitors can use Ollama, LM Studio, or connect a provider with their own API key. Set these values in Vercel's dashboard. Keep credentials out of GitHub and out of browser-side environment variables.
4. Deploy and open `/api/health` on the new address. A ready database returns `{"status":"ready"}`. Verify the hosted features on the Vercel address.

| Vercel environment variable | Enables |
| --- | --- |
| `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` | Shared and private chat, comments, competitive and casual sessions, notebooks, whiteboards, publishing, and attachments |
| `LIVEKIT_URL`, `LIVEKIT_API_KEY`, and `LIVEKIT_API_SECRET` | Voice and camera rooms. Use the `wss://` project URL. Room text chat works with the database alone. |
| `ONE_STEP_GITHUB_ISSUES_TOKEN` | Bug reports and feature requests submitted from the site. Use a credential scoped to Issues write access for this repository. The form submits to GitHub from the site. Visitors use the same form and do not need a GitHub account. |

[Vercel GitHub integration](https://vercel.com/docs/git/vercel-for-github) · [Vercel Hobby plan](https://vercel.com/docs/plans/hobby) · [LiveKit pricing](https://livekit.io/pricing)

## Current production setup

The Vercel project is connected to GitHub and uses Turso Starter. The public routes, database health check, and private-room invitation flow passed on the Vercel address. Voice and camera use the LiveKit Cloud project connected to Vercel. Direct issue submission requires a GitHub Issues credential.

## Connect Ollama

1. Install [Ollama](https://ollama.com/) and download a model, for example with `ollama pull llama3.2`.
2. Set `OLLAMA_ORIGINS` to `https://learn-create-play-chat.vercel.app` in the environment that runs Ollama, then restart Ollama. Keep it on the local device.
3. In the task helper, private helper room, or Media Studio, select **Ollama (this device)**. Enter your installed model name, such as `llama3.2`. The default URL is `http://127.0.0.1:11434/v1/chat/completions`. Allow local network access if your browser asks.

[Ollama origin settings](https://docs.ollama.com/faq#how-can-i-allow-additional-web-origins-to-access-ollama)

## Connect LM Studio

1. On the device you use to open the site, load your Llama model in LM Studio and start its local server. Enable **CORS**, keep server authentication on if you use it, and leave **Serve on Local Network** off.
2. In the task helper, a private helper room, or Media Studio, choose **AI provider → LM Studio (this device)**. Enter the model ID shown in LM Studio and, if you enabled authentication, its API token. The default URL is `http://127.0.0.1:1234/v1/chat/completions`.
3. If the browser asks for local network access, allow it for `learn-create-play-chat.vercel.app`. A browser that blocks access to localhost can still use a personal provider key or a trusted HTTPS OpenAI-compatible endpoint.

The browser connects directly to LM Studio on the device running the browser. Other visitors can use their own LM Studio or their own OpenAI, Gemini, or Claude API key. Keys stay in the open page and are sent only as needed to run a request. With a private helper room, its members can see the saved prompt and reply. Media Studio sends the AI edit instructions, control values, and duration. Rendering the source file is a separate operation.

To provide a shared site model, configure `ONE_STEP_LOCAL_AI_URL`, `ONE_STEP_LOCAL_AI_MODEL`, and `ONE_STEP_LOCAL_AI_API_KEY` in Vercel and redeploy. The URL must be a reachable, authenticated HTTPS chat-completions endpoint. Put access control in front of LM Studio before connecting it to Vercel. Its host must be running when visitors use the model. The **Site model** option appears once the deployment has that configuration.

[LM Studio server settings](https://lmstudio.ai/docs/developer/core/server/settings) · [LM Studio API tokens](https://lmstudio.ai/docs/developer/core/server/authentication)

## What changed for Vercel

- New attachments can total **3 MiB per save**. Multiple saves can add attachments up to the existing 12 MiB per entry and five-file limit. Media Studio accepts files up to **3 MiB** and exports files below **4 MB**. These bounds leave space for encoding and headers in Vercel's request and response limits.
- Voice and camera start off. A speaker can opt in to share captions. While their microphone is on, their browser may use its speech-recognition service. Participants can read shared captions in the room. Availability depends on the speaker's browser. Room text chat is also available.
- Public chat and collaborative pages check for updates every few seconds while visible and pause those requests when hidden. The optional shared site model has a daily request cap. Personal provider quotas still apply.
- Vercel is the public site. GitHub hosts the source and issue tracker. Browser cookies from earlier hosts do not carry over to the Vercel domain.

[Vercel Function limits](https://vercel.com/docs/functions/limitations)

## Check after a production deployment

1. In two browser profiles, test shared chat, private invites without older history, whiteboard edits, and a competitive session with speed scoring turned off.
2. Publish a sample topic and post with an attachment and verify a guest can read and comment. Try a private entry and confirm the guest cannot download it.
3. Join a voice room from both browsers. Check that cameras and microphones start off, then test audio, video, captions, and leaving. Confirm the helper can return a real first step and Media Studio can export a small image, audio file, and video.
4. Submit an authorized test issue and check that the same item appears both on the site and in the public GitHub repository. Verify the Godot editor and other games from the Vercel URL.

## Local development

To build the Vercel assets on Linux x64, run `npm ci` and `npm run build`. Install the pinned Python requirements for local API work. To exercise the Vercel entry point with a local database, set `ONE_STEP_VERCEL_LOCAL_DB` to a development database path and load `app` from `api/index.py` in a WSGI server. The ordinary Python development server in the [hosting guide](hosting.md) also remains available.
