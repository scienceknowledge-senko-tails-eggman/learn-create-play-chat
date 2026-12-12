# Use the terminal and learning workspaces

## Terminal access

Open **Terminal** under **More tools** and use the command prompt or the shortcut buttons. The browser terminal uses your current playground session and works without any downloads. Sign in with GitHub there to access the same notebooks and progress across devices. [Open Terminal](https://learn-create-play-chat.vercel.app/terminal.html)

To use your own terminal, choose **Copy setup command** for your system. Paste it into Terminal on macOS or Linux, or PowerShell on Windows. The setup script gets the CLI and starts an interactive prompt. If you already have Node.js 20 or newer, setup uses it. On supported 64-bit Intel and ARM systems, setup can download a verified Node.js runtime into your user folder. You can also download the setup script from the page to review it.

On first use, setup opens the GitHub device page when your system has a browser available and shows the code to enter. Approve the playground to finish signing in. Setup reuses your terminal session the next time you run it. If you already have a playground account, link GitHub on the Account page before your first terminal sign-in so you can use the same saved work. The GitHub OAuth app needs Device Flow enabled. [Account](https://learn-create-play-chat.vercel.app/account.html) · [GitHub device authorization](https://github.com/login/device)

```sh
help
whoami
library robotics
notebooks
progress
ask Help me plan my first study session
logout
exit
```

`logout` revokes the session from your personal terminal. `exit` closes its prompt and keeps you signed in. For automation, the CLI can still run individual commands with `node lcpc.mjs <command>` if you already use Node.js. [Download the standalone CLI](https://learn-create-play-chat.vercel.app/cli.mjs)

Library browsing, notebook lists, and progress work without AI. `ask` can use the site's helper if its AI model is configured. In your own terminal, set `LCPC_AI_URL` to the full chat completions URL for your OpenAI-compatible model and `LCPC_AI_MODEL` to its model ID. For example, a local Ollama server typically uses `http://127.0.0.1:11434/v1/chat/completions`. When your provider requires a key, set `LCPC_AI_KEY`. With a custom endpoint, the CLI sends your question directly to that endpoint.

The Account page shows your most recently active interface. The browser terminal counts as website activity. Commands you run from your own terminal count as CLI activity. Choose **Show when online** and **Share whether I am using the website or CLI when I appear online** to share the indicator. The indicator expires after a short period of inactivity.

## Music and learning

- Open **Music** from the site header to paste track, album, or playlist links from SoundCloud, Spotify, or Apple Music. You can also import a text or M3U file containing links. Your list is saved in this browser. Providers handle playback through their embedded players and determine which tracks and lengths are available.
- Open **3D books** from **More tools**. Write a new book or import PDF, DOCX, PPTX, EPUB, Markdown, plain text, or an exported book. PDF import renders the original pages. Office and EPUB imports turn document text into readable pages. Page buttons and arrow keys turn the pages, and the flip respects the site's Reduce motion setting.
- **Dashboards** offers an editable spreadsheet, CSV and TSV imports, cell references, SUM, AVERAGE, MIN and MAX formulas, and bar and line charts. Download calculated values as CSV or download a chart as SVG. Built-in lessons link to an example dataset and a book version.
- Lesson videos use the same animated 3D models as the lessons, with captions and transcripts. User-imported documents and spreadsheets stay in the browser unless you choose to export them.
