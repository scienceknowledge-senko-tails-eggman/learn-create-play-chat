# One-Step

One Step is a learning space for everyone. It was designed with autistic people and people with ADHD in mind. You can explore a topic at your own pace, keep a private study space, or invite other people to learn and create with you.

## Open One Step

The GitHub Pages edition includes the learning library, religion and scripture, language practice, and the games. Open the [One Step Creative Platform](https://scienceknowledge-senko-tails-eggman.github.io/One-Step/creative-platform/). The project root redirects to that address.

GitHub Pages serves static files. Use the [full app setup](#run-locally) for the Python features, including the open-model helper, live rooms and lessons, collaborative notes, uploads, publishing, comments, and media rendering.

## Games

Open [Games](https://scienceknowledge-senko-tails-eggman.github.io/One-Step/creative-platform/games.html) to play:

- **Chess** supports play against a computer opponent, two players sharing a screen, and remote turns by link. After a move in link mode, send your friend the updated turn link. The link carries the position and move history.
- **Sudoku** generates puzzles with one solution. Play solo, ask the computer to fill a square, or alternate moves with someone on the same device. Share a challenge link to send the same puzzle to a friend.
- **Klondike Solitaire** supports solo play, alternate turns, and a computer that can make a suggested move. Share a challenge link to send the same deal to a friend.

Game links work without a One Step account or AI key. Chess uses [chess.js](https://github.com/jhlywa/chess.js) v1.4.0 under its BSD-2-Clause license. Sudoku uses a solver for hints. Solitaire suggests legal moves.

### Web tools and emulators

Open [Games → Web tools](https://scienceknowledge-senko-tails-eggman.github.io/One-Step/creative-platform/games.html#web-tools).

- **Godot Web Editor** runs in a dedicated One Step page. You can create a project or import a ZIP. First startup downloads about 51 MiB. The service worker supplies cross-origin isolation headers within the Godot route so the editor's WebAssembly threads work on GitHub Pages.
- **RetroArch Web Player** and **Ruffle Flash emulator** open inline on request. Choose a RetroArch core and a game file you have permission to use, or open a local SWF in Ruffle.
- **itch.io** provides a creator widget and a playable embed of PAKU PAKU by ABA Games. The itch.io catalog opens on itch.io.

The bundled [Godot 4.7.2 web editor](https://editor.godotengine.org/releases/4.7.2.stable/) includes the [Godot license](prototype/games/godot/editor/GODOT-LICENSE.txt), [third-party notices](prototype/games/godot/editor/GODOT-COPYRIGHT.txt), and [Inter font license](prototype/games/godot/editor/INTER-LICENSE.txt).

## Learn on your own

- Explore the library through pictures, captioned videos, and interactive activities.
- Browse the Religion library for tradition overviews, selected passages, and links to full texts.
- Practice with a solo quiz or work on reading, listening, speaking, and writing in a language you choose.
- Keep a private notebook for notes and a whiteboard for brainstorming with sticky notes.
- Ask the AI task helper for one manageable first step or one question to help you get started.

## Learn together

- Invite people to a live session for 2, 4, 6, or 8 participants. Choose casual practice or compete on a leaderboard with an optional speed tiebreaker.
- Share a notebook or whiteboard and edit it together live.
- Publish your own learning material in the Community learning library.
- Talk in Community text and voice rooms. Voice rooms offer an optional camera, room chat, and live English captions when the caption model is set up.

## Accessibility and language

Choose from seven app languages, including Arabic with a right-to-left layout. The language you study can differ from the language you use to navigate One Step. You can also adjust text size, contrast, motion, and sound.

## Run locally

Use Python 3.12 or newer. The Community, Sessions, and Study Space APIs run in the same server as the frontend.

```sh
python3 community/server.py --port 3000
```

Open <http://localhost:3000/>. For camera and microphone access from another device, serve the app through HTTPS. Voice rooms start with both devices off.

For automatic English captions, install the local Vosk model before starting or restarting the server. This optional setup downloads the model and installs its Python dependencies under `.community/`.

```sh
python3 community/setup_captions.py
```

## Community learning library

Open **Learn → Community learning library** to write a learning topic, short post, or blog article and combine text with up to five attachments. Supported images, audio, and video can be played or viewed in the entry. Entries start private and are linked to the browser session. Owners can edit, publish, make private, or delete their entries. Uploads can total 12 MB per entry and 128 MB per browser session.

Visitors can search public entries by subject or topic and sort by newest, views, likes, or downloads. Each browser session can add one like and one deletion vote per entry and can withdraw either before deletion. The tenth deletion vote removes the public entry and all its attachments. Other entries with the same subject are unaffected.

Public entries and built-in lessons support comments. Visitors can remove their own comments, and authors can moderate comments on their entries. Making an entry private hides its discussion. Deleting the entry also removes its comments.

## Media Studio

Open **Learn → Media Studio** to edit a photo, sound recording, music track, or video. Use manual controls for crop, rotation, color, trim, volume, fades, and noise reduction where available. For AI-assisted editing, describe the changes and review the proposed settings before applying them. The open model receives the instruction, settings, and duration. FFmpeg processes the file and previews the result.

Download the result as JPEG, MP3, or MP4. To attach it directly, open **Edit media for this entry** from the publishing form. Files can be up to 10 MB, and timed media can be up to five minutes. Install FFmpeg and FFprobe with JPEG, MP3, H.264, and AAC support on a self-hosted server. AI suggestions use the same open model as the task helper.

## AI task helper

The default is Qwen2.5-1.5B-Instruct running on the One Step server. Visitors can use it without an API key. Open **Community → My task helper** or visit `/task.html` for a standalone reply. **Give me one step** is selected by default. The AI gets your current prompt and reply preferences. In Community, room members can read the prompt and reply in the room. Standalone replies stay on the page.

To enable the default helper on a self-hosted instance, install [llama.cpp](https://github.com/ggml-org/llama.cpp/releases) and download the [Qwen2.5-1.5B-Instruct Q4_K_M GGUF](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/91cad51170dc346986eccefdc2dd33a9da36ead9). Keep the model outside `prototype/`, for example in `.community/ai/`. Run this command alongside the Python server:

```sh
llama-server --model .community/ai/qwen2.5-1.5b-instruct-q4_k_m.gguf \
  --alias qwen2.5-1.5b-instruct --host 127.0.0.1 --port 11435 \
  --ctx-size 8192 --parallel 4 --log-disable
```

A server administrator can set `ONE_STEP_LOCAL_AI_URL` and `ONE_STEP_LOCAL_AI_MODEL` to use a different OpenAI-compatible inference server. Keep the inference server on a private interface.

Visitors can select Gemini, OpenAI, Claude, or a custom HTTPS `/chat/completions` endpoint. One Step keeps provider keys in the open page and forwards them with generation requests. The custom endpoint receives requests directly from the browser and needs to allow the app origin through CORS. Hosted providers require developer API access. Eligible Gemini models may offer a free tier. ChatGPT and Claude consumer plans are separate from developer API access.

## Project structure

- `prototype/` contains the frontend, lessons, translations, and media.
- `community/` contains the Python web server and SQLite APIs.
- `tools/build_lesson_media.py` generates the original lesson diagrams and clips. It uses Pillow, FFmpeg, and DejaVu Sans.

The app stores runtime data in `.community/`. Browser sessions are used as identities in this prototype. Use the server above to run the full app, including its collaboration features.

## Public feedback

The Feedback page lists public GitHub Issues, including issues opened directly on GitHub. To accept reports and requests from the site, set a server-side GitHub token with repository access and **Issues: Read and write**. Visitors do not need GitHub accounts to use the site form.

Set these variables in the server environment before running `community/server.py`:

- `ONE_STEP_GITHUB_REPOSITORY`: Public repository in `owner/name` form. Defaults to `scienceknowledge-senko-tails-eggman/one-step`.
- `ONE_STEP_GITHUB_ISSUES_TOKEN`: Repository-scoped credential for creating public issues. Keep it outside the source checkout.

GitHub issue templates provide the direct reporting option. The app displays the public visibility of feedback before submission.

## Activate GitHub Pages

With repository administrator access, open [Settings → Pages](https://github.com/scienceknowledge-senko-tails-eggman/One-Step/settings/pages). Under **Build and deployment**, choose **Deploy from a branch**, select **gh-pages** and **/(root)**, and save. GitHub publishes the site at the project address above. A separate domain name can be connected from the same settings page after its DNS is configured.

## Rebuild GitHub Pages

Run `python3 tools/build_pages.py <empty-directory>` from the source checkout. It builds the public site under `creative-platform/`, adds a root redirect, and leaves out server-dependent features. Publish the generated directory to the root of the `gh-pages` branch. Once Pages is enabled, GitHub publishes updates from that branch.
