"""Package the browser features supported by the Cloudflare preview."""
import re
import shutil

from build_pages import AVAILABLE, REPOSITORY, ROOT, STATIC_FILES, info_page, redirect_page


SOURCE = ROOT / "prototype"
DESTINATION = ROOT / "worker" / "dist"
PAGES_URL = "https://scienceknowledge-senko-tails-eggman.github.io/learn-create-play-chat/"
DEFERRED = ("sessions", "study", "media", "uploads")
DEFERRED_LINK = re.compile(r'<a\b[^>]*href="\./(?:' + "|".join(DEFERRED) + r')\.html[^"]*"[^>]*>.*?</a>', re.DOTALL)
WORKER_FILES = (
    "app.js", "styles.css", "community.css", "community.js", "helper-ai.css",
    "helper-ai.js", "voice.js", "voice-capture.js",
)
DOCS_URL = f"{REPOSITORY}/blob/main/docs/cloudflare-preview.md"


def render(name):
    page = (SOURCE / name).read_text(encoding="utf-8")
    page = DEFERRED_LINK.sub("", page)
    page = page.replace('<html lang="en">', '<html lang="en" data-worker>')
    if name == "community.html":
        page = page.replace('aria-labelledby="voice-heading">', 'aria-labelledby="voice-heading" hidden>')
        page = page.replace("Talk together, join a voice room, or open your individual task helper.",
                            "Chat in a shared room or open your private task helper.")
    elif name == "task.html":
        page = page.replace("Describe the task in your own words.",
                            "Describe the task in your own words. Cloudflare AI receives your prompt.")
    elif name == "index.html":
        page = page.replace('<div id="library">', f"""<aside class="pages-notice" aria-label="Hosting preview">
      <p>This hosting preview uses separate guest profiles and conversations.</p>
      <a href="{DOCS_URL}">See what is included</a>
    </aside>
    <div id="library">""", 1)
        page = page.replace("</head>", '  <link rel="stylesheet" href="./pages.css">\n</head>')
    return page


def build():
    if DESTINATION.exists():
        shutil.rmtree(DESTINATION)
    DESTINATION.mkdir()
    for name in (*AVAILABLE, "community.html", "task.html"):
        (DESTINATION / name).write_text(render(name), encoding="utf-8")
    for name in (*STATIC_FILES, *WORKER_FILES):
        shutil.copy2(SOURCE / name, DESTINATION / name)
    for directory in ("i18n", "media", "games"):
        shutil.copytree(SOURCE / directory, DESTINATION / directory, ignore=shutil.ignore_patterns("godot"))

    godot = DESTINATION / "games" / "godot"
    godot.mkdir()
    (godot / "index.html").write_text(redirect_page(PAGES_URL + "games/godot/"), encoding="utf-8")
    (DESTINATION / "feedback.html").write_text(info_page(
        "Feedback", "Report a bug, suggest a feature, or read public feedback on GitHub.",
        f"{REPOSITORY}/issues", "Open GitHub Issues",
    ), encoding="utf-8")
    (DESTINATION / "pages.css").write_text("""
.pages-notice { padding: 12px; margin-block: 18px; border: 1px solid var(--line); border-radius: 10px; }
.pages-notice p { margin: 0 0 5px; }
.pages-info { padding-block: 30px; }
""", encoding="utf-8")


if __name__ == "__main__":
    build()
