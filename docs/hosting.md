# Full-site hosting

The public GitHub Pages edition serves the learning library, games, language practice, and the embedded web tools. Shared chat, posts and comments, live sessions, collaborative notes, media rendering, site-submitted feedback, and the built-in AI helper need a hosted application service. The [Vercel migration](vercel-migration.md) is the current hosting route. It uses a separate database and adds shared text chat, private helper rooms, lesson comments, and the open-model helper to the browser features. GitHub Pages remains the public entry point during testing. The earlier [Cloudflare Workers preview](cloudflare-preview.md) is also available in this repository.

The repository’s Dockerfile prepares the complete platform as a single web service. Visitors open its HTTPS URL and use the site in a browser. The same service handles web pages, application APIs, SQLite, FFmpeg, captions, and the open model. The model runs on the container’s loopback interface. On the Docker deployment, SQLite is stored on a mounted volume at `/data`.

## Alternative Hugging Face deployment

Use this option if your account offers access to the Docker SDK.

1. Create a Docker Space called `learn-create-play-chat` under `scienceknowledge00` on **CPU Basic**. Keep it private during testing.
2. Attach a **private, writable** Hugging Face storage bucket under **Settings → Volumes** with mount path `/snapshots`. Keep SQLite on the container’s local disk. The app saves a consistent, checksummed snapshot to the bucket every 30 seconds if it has changed, and tries again at normal shutdown. Cold starts restore the latest valid snapshot. A sudden stop can lose changes since the last successful snapshot.
3. For GitHub sync, store a fine-grained Hugging Face token with write access to this Space as the GitHub Actions repository secret `HF_TOKEN`. Set the Actions repository variable `HF_DEPLOY_ENABLED` to `true`. The workflow syncs the app from `main`, including the large Godot file via Git LFS. Use **Run workflow** for the first sync.
4. Verify the full HTTPS app, including an AI reply, media rendering, and recovering a test room after a cold start. Free Spaces can sleep when idle. Switch the public visibility and the GitHub Pages redirect only after these checks succeed.

For site-submitted GitHub feedback, add a repository-scoped GitHub Issues write credential as the Space secret `ONE_STEP_GITHUB_ISSUES_TOKEN`. The repository links remain available without that secret.

## Alternative VM deployment

The alternative configuration is an [Oracle Cloud Always Free Ampere A1 VM](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) with **2 OCPUs, 6 GB of RAM, and a 50 GB boot volume**. This configuration fits the published free compute and storage limits. VM availability varies by region, and Oracle may reclaim idle free instances. Oracle may require payment-card verification to open an account. Confirm the console marks the resources **Always Free eligible**.

1. In the Oracle Cloud console, create an Ubuntu 24.04 Arm VM in the account’s home region. Use a public subnet with an internet route and a public IPv4 address. Allow inbound TCP 80 and 443 in the VM’s network rules.
2. In the VM creation form’s initialization script or cloud-init field, paste [the deployment configuration](../deploy/oci-cloud-init.yml). Oracle runs the setup after the VM starts. It pulls the public GitHub repository, builds the app, and checks for updates every 15 minutes. The app’s database survives container updates on the VM disk.
3. Open `https://<VM-public-IPv4>.sslip.io/` from the public IP shown in the Oracle console. Caddy obtains the HTTPS certificate. Wait for `/api/health` to return `{"status":"ready"}`, then verify the AI, private rooms, media rendering, and data persistence before switching the public GitHub entry point.
4. After the full URL is verified, publish the GitHub Pages redirect with `python3 tools/build_pages.py <empty-output-directory> --hosted-url <public-https-address>` on the `gh-pages` branch. Existing GitHub links then send visitors to the full app and preserve deep links. Visitors only need the URL.

For GitHub Issues submission from inside the app, place a repository-scoped Issues write token in the host’s protected environment file as `ONE_STEP_GITHUB_ISSUES_TOKEN`. With the token unset, the app can still link to the public issues tracker. If the repository is renamed, set `ONE_STEP_GITHUB_REPOSITORY` to its new `owner/repository` name.

Before migrating any existing data, take a SQLite backup using SQLite’s backup API and decide which data the public host may serve. Keep the database and its backups out of the repository.

## Developer use

For development only, run `python3 community/server.py --port 3000`. The app includes support for local [Vosk captions](https://alphacephei.com/vosk/) and FFmpeg video and audio rendering. The production container bundles both plus the pinned Qwen2.5 model. `ONE_STEP_LOCAL_AI_URL` and `ONE_STEP_LOCAL_AI_MODEL` can point a deployment to an existing compatible inference server.

## Works and licenses bundled with the app

The [Godot web editor](https://editor.godotengine.org/releases/4.7.2.stable/) ships with its [MIT license](../prototype/games/godot/editor/GODOT-LICENSE.txt), [third-party notices](../prototype/games/godot/editor/GODOT-COPYRIGHT.txt), and [Inter font license](../prototype/games/godot/editor/INTER-LICENSE.txt). Chess uses [chess.js](https://github.com/jhlywa/chess.js) v1.4.0 under its [BSD-2-Clause license](../prototype/games/CHESS-JS-LICENSE.txt). RetroArch, Ruffle, and the creator-authorized itch.io player are loaded from their respective services.
