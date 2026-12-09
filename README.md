# One-Step

One Step is a learning space for everyone. It was designed with autistic people and people with ADHD in mind. You can explore a topic at your own pace, keep a private study space, or invite other people to learn and create with you.

## Learn on your own

- Explore the library through pictures, captioned videos, and interactive activities.
- Browse the Religion library for tradition overviews, selected passages, and links to full texts.
- Practice with a solo quiz or work on reading, listening, speaking, and writing in a language you choose.
- Keep a private notebook for notes and a whiteboard for brainstorming with sticky notes.

## Learn together

- Invite people to a live session for 2, 4, 6, or 8 participants. Choose casual practice or compete on a leaderboard with an optional speed tiebreaker.
- Share a notebook or whiteboard and edit it together live.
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
