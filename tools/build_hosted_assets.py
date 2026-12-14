"""Package the browser features supported by the hosted builds."""
import argparse
from html import escape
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


# The same destinations drive the Vercel header and public sitemap.
PRIMARY = {
    "index.html": ("Learn", None),
    "games.html": ("Games", "Play chess, Sudoku, and Solitaire, or explore browser games and game-making tools."),
    "sessions.html": ("Sessions", "Start a learning session on your own or with friends. Choose a casual session or play for a leaderboard score."),
    "languages.html": ("Languages", "Practice reading, listening, speaking, and writing in seven languages at your own pace."),
    "study.html": ("Study Space", "Take notes in notebooks and sketch on whiteboards, privately or with people you invite."),
    "community.html": ("Community", "Meet up for text, voice, and video chat, or invite friends into a private room."),
}
TOOLS = {
    "books.html": ("3D books", "Create and read page-turning books from your own documents or a built-in lesson."),
    "youtube.html": ("YouTube", "Watch lesson videos, open YouTube links, and share a private viewing room."),
    "music.html": ("Listening Room", "Play music and share it live with friends in a private room."),
    "dashboards.html": ("Dashboards", "Make editable spreadsheets and charts, or explore data from a lesson."),
    "media.html": ("Media Studio", "Edit photos, sound, music, and video in your browser, then download or share the result."),
    "uploads.html": ("Community learning library", "Explore topics and posts from the community, or save and share your own learning material."),
    "religion.html": ("Religion library", "Explore world religions and read passages in the scripture reader."),
    "themes.html": ("Theme Library", "Preview, save, and share personal themes for Learn Create Play Chat."),
    "task.html": ("AI task helper", "Find one manageable step for a daily task with an AI helper and your choice of provider."),
    "terminal.html": ("Terminal", "Run playground commands here or set up the CLI in your own terminal."),
    "downloads.html": ("Native apps", "Download native apps for Windows, macOS, Linux, Android, and iOS (x64 and ARM64) directly from this site."),
    "commons.html": ("3D Commons", "Meet people in a walkable 3D clubhouse and jump into shared activities."),
    "computer.html": ("Shared apps", "Run a Docker app with friends using a shared screen and controls."),
    "games/godot/index.html": ("Godot Web Editor", "Start or import a Godot game project in the browser."),
}
FEEDBACK = {"feedback.html": ("Feedback", "Read open feedback, report a bug, or suggest a feature for Learn Create Play Chat.")}
ACCOUNT = {"account.html": ("Account", "Save your profile and sign in from another device.")}
PUBLIC_PAGES = PRIMARY | TOOLS | FEEDBACK | ACCOUNT


def route(name):
    return name.removesuffix("index.html")


def add_metadata(page, name):
    details = PUBLIC_PAGES.get(name)
    description = details[1] if details else "Open the lessons, activities, and work saved on this browser."
    tags = [
        '<meta name="referrer" content="no-referrer">',
        '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>',
        '<link rel="dns-prefetch" href="https://cdn.jsdelivr.net">',
        '<link rel="icon" href="/favicon.ico" sizes="any">',
        '<link rel="apple-touch-icon" href="/apple-touch-icon.png">',
        '<link rel="manifest" href="/manifest.webmanifest">',
    ]
    if description and '<meta name="description"' not in page:
        tags.append(f'<meta name="description" content="{escape(description)}">')
    if details:
        tags.append(f'<link rel="canonical" href="{PUBLIC_SITE}{route(name)}">')
    else:
        tags.append('<meta name="robots" content="noindex">')
    return page.replace("</head>", "  " + "\n  ".join(tags) + "\n</head>", 1)


def add_navigation(page, name, prefix):
    def links(pages):
        for target, (label, _) in pages.items():
            current = ' aria-current="page"' if name == target else ''
            yield f'<a class="nav-link" href="{prefix}{route(target)}"{current}>{label}</a>'

    nav = "\n        ".join((
        '<nav class="site-navigation" aria-label="Main">',
        *links(PRIMARY),
        '<details class="site-section-menu"><summary class="nav-link">More tools</summary>',
        '<div class="site-section-links">',
        *links(TOOLS),
        '</div></details>',
        *links(FEEDBACK),
        *links(ACCOUNT),
        '</nav>',
        '<div class="site-header-tools" data-header-tools></div>',
    ))
    if name == "games/godot/index.html":
        original = re.search(r'<nav aria-label="Main">(.*?)</nav>', page, flags=re.S)
        page = page.replace('    <p id="godot-status"', f'    <p>{original[1].strip()}</p>\n    <p id="godot-status"', 1)

    for opening in re.finditer(r"<nav\b[^>]*>", page):
        if 'aria-label="Main"' in opening[0]:
            end = page.index("</nav>", opening.end()) + len("</nav>")
            page = page[:opening.start()] + nav + page[end:]
            break
    label = escape(PUBLIC_PAGES[name][0])
    bar = f'''<div class="workspace-bar">
      <button type="button" class="workspace-control" id="workspace-sections" aria-expanded="false" aria-controls="workspace-sidebar" hidden><span class="workspace-icon" data-icon="sections" aria-hidden="true"></span><span>Sections</span></button>
      <span class="workspace-location">{label}</span>
      <button type="button" class="workspace-control" id="workspace-topbar" aria-expanded="true" aria-controls="workspace-header" hidden><span class="workspace-icon" data-icon="topbar" aria-hidden="true"></span><span>Top bar</span></button>
      <button type="button" class="workspace-control" id="workspace-focus" aria-pressed="false" hidden><span class="workspace-icon" data-icon="focus" aria-hidden="true"></span><span>Focus</span></button>
    </div>'''
    header_class = "header site-header" if name == "task.html" else "site-header"
    page = page.replace(f'<header class="{header_class}">',
                        f'{bar}\n<header class="{header_class}" id="workspace-header">', 1)
    rail = "\n".join(('<aside class="playground-sidebar" id="workspace-sidebar" aria-label="Explore the playground">',
                      '<a class="sidebar-brand" href="' + prefix + '">Playground</a>',
                      '<div class="sidebar-presence" data-site-presence role="status"></div>',
                      '<nav aria-label="All sections">', *links(PRIMARY), '<span class="sidebar-group">More tools</span>',
                      *links(TOOLS), *links(FEEDBACK), *links(ACCOUNT), '</nav></aside>',
                      '<button type="button" class="workspace-shade" id="workspace-shade" aria-label="Close sections" tabindex="-1" hidden></button>'))
    page = page.replace('</header>', '</header>\n' + rail, 1)
    motion = '<label><input type="checkbox" data-accessibility="reduced-motion"> Reduce motion</label>'
    if 'data-accessibility="reduced-motion"' not in page:
        if '<div class="preferences-panel">' in page:
            page = page.replace('<div class="preferences-panel">', f'<div class="preferences-panel">\n          {motion}', 1)
        else:
            preferences = f"""<details class="preferences">
        <summary>Accessibility</summary>
        <div class="preferences-panel">
          <label><input type="checkbox" data-accessibility="large-text"> Larger text</label>
          <label><input type="checkbox" data-accessibility="high-contrast"> High contrast</label>
          {motion}
        </div>
      </details>"""
            marker = '</div>\n  </header>' if name == "games/godot/index.html" else '</header>'
            page = page.replace(marker, f'{preferences}\n    {marker}', 1)
    shared_controls = (
        ("reading-spacing", "More reading space"), ("readable-font", "Easy-to-read font"),
        ("strong-focus", "Stronger focus outlines"), ("prefer-captions", "Prefer captions"),
        ("quiet-effects", "Mute sound effects"), ("music-off", "Disable background music"),
    )
    controls = "".join(f'<label><input type="checkbox" data-accessibility="{key}"> {label}</label>'
                       for key, label in shared_controls)
    page = page.replace('<div class="preferences-panel">', '<div class="preferences-panel">' + controls, 1)
    if 'accessibility.css' not in page:
        page = page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}accessibility.css">\n'
                            f'  <script src="{prefix}accessibility.js" defer></script>\n</head>', 1)
    return page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}navigation.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}playground.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}workspace.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}experiences.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}device-badge.css">\n'
                        f'  <script type="module" src="{prefix}workspace.js"></script>\n'
                        f'  <script type="module" src="{prefix}presence.js"></script>\n'
                        f'  <script type="module" src="{prefix}music.js"></script>\n</head>', 1)


def add_discovery_files(destination):
    sitemap = f"{PUBLIC_SITE}sitemap.xml"
    (destination / "robots.txt").write_text(
        f"User-agent: *\nDisallow: /api/\nDisallow: /games/godot/editor/\nSitemap: {sitemap}\n", encoding="utf-8")
    urls = "\n".join(f"  <url><loc>{PUBLIC_SITE}{route(name)}</loc></url>" for name in PUBLIC_PAGES)
    (destination / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{urls}\n</urlset>\n', encoding="utf-8")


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
    experience = "home" if name == "index.html" else name.removesuffix(".html")
    page = page.replace('<html lang="en">', f'<html lang="en" data-vercel data-experience="{experience}">')
    if name == "community.html":
        page = page.replace("Spoken audio can be captioned in English for people in the call.",
                            "If you share captions, your browser may process your speech while your microphone is on.")
    if name == "uploads.html":
        page = page.replace("Up to 5 files. Each file can be up to 10 MB, with 12 MB total per entry.",
                            "Up to 5 files. New attachments can total up to 3 MiB per save, with 12 MiB total per entry.")
    return add_activity(add_navigation(add_metadata(page, name), name, "./"))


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
        pages = tuple(name for name in PUBLIC_PAGES if "/" not in name)
        files = {file.name for file in SOURCE.iterdir() if file.suffix in (".css", ".js", ".mjs", ".json", ".ico", ".png", ".webmanifest")}
        files.update(("install-cli.sh", "install-cli.ps1"))
    for name in pages:
        (destination / name).write_text(render(name, platform, docs), encoding="utf-8")
    if platform == "vercel":
        page = (SOURCE / "offline.html").read_text(encoding="utf-8")
        (destination / "offline.html").write_text(add_metadata(page, "offline.html"), encoding="utf-8")
        add_discovery_files(destination)
    for name in files:
        shutil.copy2(SOURCE / name, destination / name)
    if platform == "vercel":
        # Media, i18n, and heavy Godot editor binaries are offloaded to GitHub/CDN via vercel.json rewrites.
        ignore = shutil.ignore_patterns(
            "godot.editor.wasm.gz", "godot.editor.js", "*.woff2", "*.worklet.js",
            "GODOT-COPYRIGHT.txt", "GODOT-LICENSE.txt", "INTER-LICENSE.txt", "favicon.png", "logo.svg",
        )
        shutil.copytree(SOURCE / "games", destination / "games", ignore=ignore)
    else:
        ignore = shutil.ignore_patterns("godot")
        for directory in ("i18n", "media", "games"):
            shutil.copytree(SOURCE / directory, destination / directory, ignore=ignore)
    if platform == "vercel":
        godot_page = destination / "games" / "godot" / "index.html"
        page = godot_page.read_text(encoding="utf-8").replace('<html lang="en">', '<html lang="en" data-vercel data-experience="godot">')
        name = "games/godot/index.html"
        page = add_navigation(add_metadata(page, name), name, "../../")
        godot_page.write_text(add_activity(page, "../../"), encoding="utf-8")
        return

    for route_name in ("account.html", "commons.html"):
        (destination / route_name).write_text(redirect_page(PUBLIC_SITE + route_name), encoding="utf-8")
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
