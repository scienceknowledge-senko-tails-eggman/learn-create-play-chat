# One Step

One Step is a learning and collaboration app designed with autistic people and people with ADHD in mind. The library offers picture, video, and activity formats. The app also includes solo and shared quiz sessions, language practice, private and shared study spaces, and community text and voice rooms.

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
