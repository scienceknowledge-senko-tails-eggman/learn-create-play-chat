# Full-site hosting

The public GitHub Pages edition serves the learning library, games, language practice, and the embedded web tools. Shared chat, posts and comments, live sessions, collaborative notes, media rendering, site-submitted feedback, and the built-in AI helper require the full-site service. A persistent Linux container host has yet to be connected.

The repository’s Dockerfile prepares the complete platform as a single web service. Visitors open its HTTPS URL and use the site in a browser. The same service handles web pages, application APIs, SQLite, FFmpeg, captions, and the open model. The model runs on the container’s loopback interface. For the hosted build, SQLite is stored on a mounted volume at `/data`.

## Hosting owner setup

1. Connect this GitHub repository to an account on [Render](https://render.com/) using the included Blueprint, or deploy the Dockerfile to another Linux x86-64 container host. A persistent volume and sufficient memory for the model are required. The Blueprint selects a billed Render instance and a 10 GB disk. Review hosting costs in the provider’s dashboard before creating it.
2. Add an Issues write token as the host secret `ONE_STEP_GITHUB_ISSUES_TOKEN` to enable site-submitted feedback. The default feedback repository is the current GitHub repository. If it is renamed, set `ONE_STEP_GITHUB_REPOSITORY` to its new `owner/repository` name. The token stays on the server.
3. Wait for `/api/health` on the hosted service to return `{"status":"ready"}`. Check an AI reply, a private room, a guest invite, an upload and comment, a media export, and persistence after a restart before switching the public address.
4. Build the GitHub Pages redirect to the verified hosted address with `python3 tools/build_pages.py <empty-output-directory> --hosted-url <public-https-address>`. Publish the output to the root of `gh-pages`. The GitHub entry points then lead visitors to the single full-site address and preserve deep links for the existing Games, Learn, Community, and other entry pages.

Before migrating any existing data, take a SQLite backup using SQLite’s backup API and decide which data the public host may serve. Keep the database and its backups out of the repository.

## Developer use

For development only, run `python3 community/server.py --port 3000`. The app includes support for local [Vosk captions](https://alphacephei.com/vosk/) and FFmpeg video and audio rendering. The production container bundles both plus the pinned Qwen2.5 model. `ONE_STEP_LOCAL_AI_URL` and `ONE_STEP_LOCAL_AI_MODEL` can point a deployment to an existing compatible inference server.

## Works and licenses bundled with the app

The [Godot web editor](https://editor.godotengine.org/releases/4.7.2.stable/) ships with its [MIT license](../prototype/games/godot/editor/GODOT-LICENSE.txt), [third-party notices](../prototype/games/godot/editor/GODOT-COPYRIGHT.txt), and [Inter font license](../prototype/games/godot/editor/INTER-LICENSE.txt). Chess uses [chess.js](https://github.com/jhlywa/chess.js) v1.4.0 under its [BSD-2-Clause license](../prototype/games/CHESS-JS-LICENSE.txt). RetroArch, Ruffle, and the creator-authorized itch.io player are loaded from their respective services.
