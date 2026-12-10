"""Package the browser features supported by the hosted builds."""
import argparse
import re
import shutil

from build_pages import AVAILABLE, REPOSITORY, ROOT, STATIC_FILES, info_page, redirect_page


SOURCE = ROOT / "prototype"
PAGES_URL = "https://scienceknowledge-senko-tails-eggman.github.io/learn-create-play-chat/"
DEFERRED = ("sessions", "study", "media", "uploads")
DEFERRED_LINK = re.compile(r'<a\b[^>]*href="\./(?:' + "|".join(DEFERRED) + r')\.html[^"]*"[^>]*>.*?</a>', re.DOTALL)
HOSTED_FILES = (
    "app.js", "styles.css", "community.css", "community.js", "helper-ai.css",
    "helper-ai.js", "voice.js", "voice-capture.js",
)
PLATFORMS = {
    "cloudflare": (ROOT / "worker" / "dist", "cloudflare-preview.md"),
    "vercel": (ROOT / "dist", "vercel-migration.md"),
}


def render(name, platform, docs):
    page = (SOURCE / name).read_text(encoding="utf-8")
    page = DEFERRED_LINK.sub("", page)
    page = page.replace('<html lang="en">', f'<html lang="en" data-hosted="{platform}">')
    if name == "community.html":
        page = page.replace('aria-labelledby="voice-heading">', 'aria-labelledby="voice-heading" hidden>')
        page = page.replace("Talk together, join a voice room, or open your individual task helper.",
                            "Chat in a shared room or open your private task helper.")
    elif name == "task.html":
        page = page.replace("Describe the task in your own words.",
                            "Describe the task in your own words. The hosted AI service receives your prompt.")
    elif name == "index.html":
        page = page.replace('<div id="library">', f"""<aside class="pages-notice" aria-label="Hosting preview">
      <p>This hosting preview uses separate guest profiles and conversations.</p>
      <a href="{docs}">See what is included</a>
    </aside>
    <div id="library">""", 1)
        page = page.replace("</head>", '  <link rel="stylesheet" href="./pages.css">\n</head>')
    return page


def build(platform):
    destination, guide = PLATFORMS[platform]
    docs = f"{REPOSITORY}/blob/main/docs/{guide}"
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir()
    for name in (*AVAILABLE, "community.html", "task.html"):
        (destination / name).write_text(render(name, platform, docs), encoding="utf-8")
    for name in (*STATIC_FILES, *HOSTED_FILES):
        shutil.copy2(SOURCE / name, destination / name)
    for directory in ("i18n", "media", "games"):
        shutil.copytree(SOURCE / directory, destination / directory, ignore=shutil.ignore_patterns("godot"))

    godot = destination / "games" / "godot"
    godot.mkdir()
    (godot / "index.html").write_text(redirect_page(PAGES_URL + "games/godot/"), encoding="utf-8")
    (destination / "feedback.html").write_text(info_page(
        "Feedback", "Report a bug, suggest a feature, or read public feedback on GitHub.",
        f"{REPOSITORY}/issues", "Open GitHub Issues",
    ), encoding="utf-8")
    (destination / "pages.css").write_text("""
.pages-notice { padding: 12px; margin-block: 18px; border: 1px solid var(--line); border-radius: 10px; }
.pages-notice p { margin: 0 0 5px; }
.pages-info { padding-block: 30px; }
""", encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--platform", choices=PLATFORMS, default="cloudflare")
    build(parser.parse_args().platform)
