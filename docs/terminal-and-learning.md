# Use the terminal and learning workspaces

## Terminal access

Download the CLI from the Account page and open the download folder in your terminal. You need Node.js 20 or later. The GitHub OAuth app must have Device Flow enabled. If you have an existing playground account, link GitHub on the Account page first so you can use the same saved work. [Account and CLI download](https://learn-create-play-chat.vercel.app/account.html)

```sh
node lcpc.mjs login
node lcpc.mjs whoami
node lcpc.mjs library robotics
node lcpc.mjs notebooks
node lcpc.mjs progress
node lcpc.mjs logout
```

The login command shows a short code. Go to GitHub's device page and approve the app. The CLI stores a playground session on your device. Logout revokes that session. [GitHub device authorization](https://github.com/login/device)

Library browsing, notebook lists, and progress work without AI. Use `node lcpc.mjs ask "Help me plan my first study session"` to call the site's helper if its AI model is configured. For your own OpenAI-compatible model, set `LCPC_AI_URL` to the full chat completions URL and `LCPC_AI_MODEL` to the model ID. For example, a local Ollama server typically uses `http://127.0.0.1:11434/v1/chat/completions`. When your provider requires a key, set `LCPC_AI_KEY` in your terminal. With a custom endpoint, the CLI sends your question directly to that endpoint.

The Account page shows your most recently active interface. Sharing it with other people is optional. Choose **Show when online** and **Share whether I am using the website or CLI when I appear online** to share the indicator. Recent CLI commands count as activity and the indicator expires after a short period of inactivity.

## Music and learning

- Open **Music** from the site header to paste track, album, or playlist links from SoundCloud, Spotify, or Apple Music. You can also import a text or M3U file containing links. Your list is saved in this browser. Providers handle playback through their embedded players and determine which tracks and lengths are available.
- Open **3D books** from **More tools**. Write a new book or import PDF, DOCX, PPTX, EPUB, Markdown, plain text, or an exported book. PDF import renders the original pages. Office and EPUB imports turn document text into readable pages. Page buttons and arrow keys turn the pages, and the flip respects the site's Reduce motion setting.
- **Dashboards** offers an editable spreadsheet, CSV and TSV imports, cell references, SUM, AVERAGE, MIN and MAX formulas, and bar and line charts. Download calculated values as CSV or download a chart as SVG. Built-in lessons link to an example dataset and a book version.
- Lesson videos use the same animated 3D models as the lessons, with captions and transcripts. User-imported documents and spreadsheets stay in the browser unless you choose to export them.
