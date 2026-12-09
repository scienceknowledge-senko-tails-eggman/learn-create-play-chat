"""Build the public GitHub Pages edition from the One Step source."""
import argparse
from pathlib import Path
import re
import shutil


ROOT = Path(__file__).resolve().parents[1]
REPOSITORY = "https://github.com/scienceknowledge-senko-tails-eggman/One-Step"
SLUG = "creative-platform"
AVAILABLE = ("index.html", "games.html", "languages.html", "religion.html")
SERVER_PAGES = {
    "community": "Community", "sessions": "Live sessions", "study": "Study Space",
    "media": "Media Studio", "uploads": "Community learning library", "task": "AI task helper",
}
STATIC_FILES = (
    "accessibility.css", "accessibility.js", "api.js", "discussion.css", "discussion.js",
    "games.css", "games.js", "i18n.js", "language-practice.json", "language-tools.css",
    "languages.js", "lessons.json", "library.css", "library.js", "religion.css",
    "religion.js", "religions.json",
)
NAV_SERVER_LINK = re.compile(
    r'<a\b[^>]*\bhref="\./(?:' + "|".join(SERVER_PAGES) + r')\.html[^"]*"[^>]*>.*?</a>',
    re.DOTALL,
)
README = f"{REPOSITORY}#run-locally"
NOTICE = """<aside class="pages-notice" aria-label="GitHub Pages">
      <p>This GitHub Pages edition includes the games, learning library, and language practice.</p>
      <a href="{readme}">Run the full One Step app</a>
    </aside>"""


def render(source):
    page = source.replace('<html lang="en">', '<html lang="en" data-pages>')
    page = NAV_SERVER_LINK.sub("", page)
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
<title>{title} · One Step</title><link rel="stylesheet" href="./library.css">
<link rel="stylesheet" href="./language-tools.css"><link rel="stylesheet" href="./pages.css"></head>
<body><main class="shell pages-info"><a class="back-link" href="./">Back to One Step</a>
<h1>{title}</h1><p>{text}</p><a class="primary" href="{target}">{label}</a></main></body></html>
"""


def build(destination):
    destination.mkdir(parents=True, exist_ok=True)
    if any(child.name != ".git" for child in destination.iterdir()):
        raise ValueError("Choose an empty directory or a clean deployment checkout.")
    app = destination / SLUG
    app.mkdir()
    source = ROOT / "prototype"
    for name in AVAILABLE:
        (app / name).write_text(render((source / name).read_text(encoding="utf-8")), encoding="utf-8")
    for name in STATIC_FILES:
        shutil.copy2(source / name, app / name)
    for name in ("games", "i18n", "media"):
        shutil.copytree(source / name, app / name)
    for route, title in SERVER_PAGES.items():
        (app / f"{route}.html").write_text(info_page(
            title, "This part of One Step runs on the Python server. The source and setup guide are available on GitHub.",
            README, "Open the setup guide",
        ), encoding="utf-8")
    (app / "feedback.html").write_text(info_page(
        "Feedback", "Report a bug, suggest a feature, or see public reports on GitHub.",
        f"{REPOSITORY}/issues", "Open GitHub Issues",
    ), encoding="utf-8")
    (app / "pages.css").write_text("""
.pages-notice { padding: 10px 15px; margin-block-start: 18px; border: 1px solid var(--line); border-radius: 10px; background: #fff; }
.pages-notice p { margin: 0 0 5px; }
.pages-notice a { color: var(--purple); text-underline-offset: 3px; }
.pages-info { padding-block: 30px; }
""", encoding="utf-8")
    (destination / ".nojekyll").touch()
    (destination / "index.html").write_text(f"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>One Step · Creative Platform</title><link rel="canonical" href="./{SLUG}/">
<meta http-equiv="refresh" content="0;url=./{SLUG}/">
<a href="./{SLUG}/">Open One Step Creative Platform</a></html>
""", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    build(parser.parse_args().destination)
