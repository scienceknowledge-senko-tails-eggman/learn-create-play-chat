"""Build the public GitHub Pages edition from the Learn Create Play Chat source."""
import argparse
from html import escape
from pathlib import Path
import json
import shutil
from urllib.parse import urlsplit

from pillar_paths import CDN_ASSETS, copy_games_tree, find_source_file


ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "https://github.com/scienceknowledge-senko-tails-eggman/learn-create-play-chat"
SLUG = "learn-create-play-chat"
PREVIOUS_SLUG = "creative-platform"
AVAILABLE = ("index.html", "games.html", "languages.html", "religion.html")
SERVER_PAGES = {
    "community": "Community", "sessions": "Live sessions", "study": "Study Space",
    "media": "Media Studio", "uploads": "Community learning library", "task": "AI task helper",
    "account": "Account", "commons": "3D Commons", "downloads": "Native apps", "youtube": "YouTube",
}
STATIC_FILES = (
    "accessibility.css", "accessibility.js", "api.js", "api-response.js", "discussion.css", "discussion.js",
    "downloads.css", "downloads.js", "file-download.js", "fullscreen.js", "full-view.js", "games.css", "games.js",
    "games-table.js", "governance.css", "governance.js", "homepage-customizer.css", "homepage-customizer.js",
    "i18n.js", "language-practice.json", "language-tools.css", "languages.js", "learning-progress.js",
    "lesson-lab.js", "lessons.json", "library.css", "library.js", "media-url.js", "motion.js", "offline-store.js",
    "offline-sync.js", "religion.css", "religion.js", "religions.json", "scene.js", "scroll-panel.js",
    "town-square.css", "town-square.js", "usage-meter.css", "usage-meter.js", "youtube-player.js", "youtube.css",
)
SITE_URL = json.loads((ROOT / "pillars/pillars.json").read_text(encoding="utf-8"))["siteUrl"]
README = f"{REPOSITORY}/blob/main/docs/hosting.md"
NOTICE = """<aside class="pages-notice" aria-label="GitHub Pages">
      <p><a href="./games.html">Games</a>, <a href="./languages.html">language practice</a> and <a href="./religion.html">religion</a> are available here. Other tools open on the live site.</p>
      <a href="{readme}">Full-site hosting status</a>
    </aside>"""


def render(source):
    page = source.replace('<html lang="en">', '<html lang="en" data-pages>')
    # Keep the cards and section links intact when a feature needs the live site.
    for route in SERVER_PAGES:
        page = page.replace(f'href="./{route}.html', f'href="{SITE_URL}{route}.html')
    if 'href="./games.html"' not in page:
        page = page.replace('<nav aria-label="Main">', '<nav aria-label="Main">\n        <a class="nav-link" href="./games.html">Games</a>', 1)
    if 'id="library"' in page:
        page = page.replace("</head>", '  <link rel="stylesheet" href="./pages.css">\n</head>')
        page = page.replace('<div id="library">', NOTICE.format(readme=README) + '\n    <div id="library">', 1)
    return page


def info_page(title, text, target, label):
    return f"""<!doctype html>
<html lang="en" data-pages>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · Learn Create Play Chat</title><link rel="stylesheet" href="./library.css">
<link rel="stylesheet" href="./language-tools.css"><link rel="stylesheet" href="./pages.css"></head>
<body><main class="shell pages-info"><a class="back-link" href="./">Back to Learn Create Play Chat</a>
<h1>{title}</h1><p>{text}</p><a class="primary" href="{target}">{label}</a></main></body></html>
"""


def redirect_page(target):
    return f"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Learn Create Play Chat</title><link rel="canonical" href="{escape(target, quote=True)}">
<a href="{escape(target, quote=True)}">Open Learn Create Play Chat</a>
<script>
const destination = new URL(document.querySelector('a').href);
destination.search = location.search;
destination.hash = location.hash;
location.replace(destination.href);
</script></html>
"""


def add_redirects(destination, hosted_url=None):
    routes = (*AVAILABLE, "feedback.html", *(f"{route}.html" for route in SERVER_PAGES),
              "games/godot/index.html")
    aliases = (PREVIOUS_SLUG, SLUG, "") if hosted_url else (PREVIOUS_SLUG, SLUG)
    for alias in aliases:
        for route in routes:
            source = destination / alias / route
            source.parent.mkdir(parents=True, exist_ok=True)
            suffix = route.removesuffix("index.html")
            target = hosted_url + suffix if hosted_url else "../" * len(Path(route).parts) + suffix
            source.write_text(redirect_page(target), encoding="utf-8")


def copy_three_modules(destination):
    vendor = destination / "vendor"
    vendor.mkdir(exist_ok=True)
    for name in ("three.core.js", "three.module.js"):
        shutil.copy2(ROOT / "node_modules" / "three" / "build" / name, vendor / name)


def build(destination, hosted_url=None):
    destination.mkdir(parents=True, exist_ok=True)
    if any(child.name != ".git" for child in destination.iterdir()):
        raise ValueError("Choose an empty directory or a clean deployment checkout.")
    if hosted_url:
        url = urlsplit(hosted_url)
        if url.scheme != "https" or not url.hostname or url.username or url.password or url.query or url.fragment:
            raise ValueError("Use the public HTTPS address of the hosted app.")
        hosted_url = hosted_url.rstrip("/") + "/"
    (destination / ".nojekyll").touch()
    add_redirects(destination, hosted_url)
    if hosted_url:
        return
    app = destination
    copy_three_modules(app)
    for name in AVAILABLE:
        (app / name).write_text(render(find_source_file(name).read_text(encoding="utf-8")), encoding="utf-8")
    for name in STATIC_FILES:
        shutil.copy2(find_source_file(name), app / name)
    for name in ("i18n", "media"):
        shutil.copytree(CDN_ASSETS / name, app / name)
    copy_games_tree(app, include_godot=True)
    for route, title in SERVER_PAGES.items():
        (app / f"{route}.html").write_text(info_page(
            title, "This feature needs a connection to the live site.",
            f"{SITE_URL}{route}.html", f"Open {title}",
        ), encoding="utf-8")
    (app / "feedback.html").write_text(info_page(
        "Feedback", "Report a bug, suggest a feature, or see public reports on GitHub.",
        f"{REPOSITORY}/issues", "Open GitHub Issues",
    ), encoding="utf-8")
    (app / "pages.css").write_text("""
.pages-notice { padding: 10px 15px; margin-block-start: 18px; border: 1px solid var(--line); border-radius: 10px; background: var(--theme-surface, #fff); }
.pages-notice p { margin: 0 0 5px; }
.pages-notice a { color: var(--purple); text-underline-offset: 3px; }
.pages-info { padding-block: 30px; }
""", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--hosted-url", help="Serve redirects to a verified full-site HTTPS deployment.")
    args = parser.parse_args()
    build(args.destination, args.hosted_url)
