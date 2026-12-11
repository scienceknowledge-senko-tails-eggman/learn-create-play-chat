"""Package the browser features supported by the hosted builds."""
import argparse
import re
import shutil

from build_pages import AVAILABLE, REPOSITORY, ROOT, SERVER_PAGES, STATIC_FILES, info_page, redirect_page


SOURCE = ROOT / "prototype"
PUBLIC_SITE = "https://learn-create-play-chat.vercel.app/"
DEFERRED = ("sessions", "study", "media", "uploads", "computer")
DEFERRED_LINK = re.compile(r'<a\b[^>]*href="\./(?:' + "|".join(DEFERRED) + r')\.html[^"]*"[^>]*>.*?</a>', re.DOTALL)
HOSTED_FILES = (
    "app.js", "styles.css", "community.css", "community.js", "helper-ai.css",
    "helper-ai.js", "voice.js", "voice-capture.js",
)
PLATFORMS = {
    "cloudflare": (ROOT / "worker" / "dist", "cloudflare-preview.md"),
    "vercel": (ROOT / "dist", "vercel-migration.md"),
}


def add_activity(page, prefix="./"):
    return page.replace("</head>", f"""  <link rel="stylesheet" href="{prefix}activity.css">
  <link rel="stylesheet" href="{prefix}theme.css">
  <script type="module" src="{prefix}theme.js"></script>
  <script type="module" src="{prefix}offline.js"></script>
  <script type="module" src="{prefix}activity-loader.js"></script>
</head>""", 1).replace("<main", """<details class="shell activity-panel" data-activity-launch>
    <summary>Work together</summary>
    <p class="activity-content" data-activity-loading role="status">Loading activity room…</p>
  </details>
  <main""", 1)


def render_vercel(name):
    page = (SOURCE / name).read_text(encoding="utf-8")
    page = page.replace('<html lang="en">', '<html lang="en" data-vercel>')
    if name == "community.html":
        page = page.replace("Spoken audio can be captioned in English for people in the call.",
                            "If you share captions, your browser may process your speech while your microphone is on.")
    if name == "uploads.html":
        page = page.replace("Each file can be up to 10 MB, with 12 MB total per entry.",
                            "New attachments can total up to 3 MiB per save, with 12 MiB total per entry.")
    return add_activity(page)


def render(name, platform, docs):
    if platform == "vercel":
        return render_vercel(name)
    page = (SOURCE / name).read_text(encoding="utf-8")
    page = DEFERRED_LINK.sub("", page)
    page = page.replace('<html lang="en">', f'<html lang="en" data-hosted="{platform}">')
    if name == "community.html":
        page = page.replace('aria-labelledby="voice-heading">', 'aria-labelledby="voice-heading" hidden>')
        page = page.replace("Drop in to chat or join a voice room. When you find something to do together, "
                            "open Work together on that activity’s page and share the invite.",
                            "Chat in a shared room or open your private task helper.")
    elif name == "task.html":
        page = page.replace("Describe the task in your own words.",
                            "Describe the task in your own words. The hosted AI service receives your prompt.")
    elif name == "index.html":
        page = page.replace("Drop into a game, sketch on a whiteboard, make something, or just chat. "
                            "It’s all in one place. Open Work together to share your screen or invite friends to join in.",
                            "Learn something new, play a game, or chat together.")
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
    pages = (*AVAILABLE, "community.html", "task.html")
    files = (*STATIC_FILES, *HOSTED_FILES)
    if platform == "vercel":
        pages = (*AVAILABLE, *(f"{route}.html" for route in SERVER_PAGES), "feedback.html", "computer.html", "themes.html")
        files = {file.name for file in SOURCE.iterdir() if file.suffix in (".css", ".js", ".json")}
    for name in pages:
        (destination / name).write_text(render(name, platform, docs), encoding="utf-8")
    if platform == "vercel":
        shutil.copy2(SOURCE / "offline.html", destination / "offline.html")
    for name in files:
        shutil.copy2(SOURCE / name, destination / name)
    ignore = None if platform == "vercel" else shutil.ignore_patterns("godot")
    for directory in ("i18n", "media", "games"):
        shutil.copytree(SOURCE / directory, destination / directory, ignore=ignore)
    if platform == "vercel":
        godot_page = destination / "games" / "godot" / "index.html"
        page = godot_page.read_text(encoding="utf-8").replace('<html lang="en">', '<html lang="en" data-vercel>')
        godot_page.write_text(add_activity(page, "../../"), encoding="utf-8")
        return

    godot = destination / "games" / "godot"
    godot.mkdir()
    (godot / "index.html").write_text(redirect_page(PUBLIC_SITE + "games/godot/"), encoding="utf-8")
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
