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

# Four-pillar Project Identity grouping (Learn · Create · Play · Chat) for sidebar & quick navigation.
PILLAR_GROUPS = (
    ("learn", "Learn", (
        "index.html", "sessions.html", "languages.html", "study.html",
        "books.html", "uploads.html", "religion.html",
    )),
    ("create", "Create", (
        "media.html", "dashboards.html", "games/godot/index.html",
        "themes.html", "task.html", "terminal.html",
    )),
    ("play", "Play", (
        "games.html", "music.html", "youtube.html", "computer.html",
    )),
    ("chat", "Chat & More", (
        "community.html", "commons.html", "feedback.html",
        "downloads.html", "account.html",
    )),
)
PAGE_PILLAR = {
    target: pillar
    for pillar, _, targets in PILLAR_GROUPS
    for target in targets
}


def route(name):
    return name.removesuffix("index.html")


def add_metadata(page, name):
    details = PUBLIC_PAGES.get(name)
    description = details[1] if details else "Open the lessons, activities, and work saved on this browser."
    tags = [
        '<meta name="referrer" content="same-origin">',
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
    page = page.replace(
        '<meta name="viewport" content="width=device-width, initial-scale=1">',
        '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
        1,
    )
    return page.replace("</head>", "  " + "\n  ".join(tags) + "\n</head>", 1)


def add_navigation(page, name, prefix):
    active_pillar = PAGE_PILLAR.get(name, "learn")

    def pillar_groups():
        for pillar, heading, targets in PILLAR_GROUPS:
            items = []
            for target in targets:
                label, desc = PUBLIC_PAGES[target]
                current = ' aria-current="page"' if name == target else ''
                keywords = escape(f"{label} {desc or ''} {pillar}".lower())
                items.append(
                    f'<a class="nav-link" href="{prefix}{route(target)}" data-pillar="{pillar}" data-keywords="{keywords}"{current}>{escape(label)}</a>'
                )
            open_attr = ' open' if pillar == active_pillar else ''
            yield (
                f'<details class="sidebar-pillar" data-pillar="{pillar}"{open_attr}>'
                f'<summary class="sidebar-group">{escape(heading)}</summary>'
                '<div class="sidebar-pillar-links">'
                + "\n".join(items)
                + '</div></details>'
            )

    def top_nav_filters():
        for pillar, heading, targets in PILLAR_GROUPS:
            pressed = "true" if pillar == active_pillar else "false"
            yield (
                f'<button type="button" class="top-nav-filter" data-nav-category="{pillar}" '
                f'data-pillar="{pillar}" aria-pressed="{pressed}">'
                f'<span>{escape(heading)}</span>'
                f'<span class="top-nav-count">{len(targets)}</span>'
                '</button>'
            )
        yield (
            '<button type="button" class="top-nav-filter" data-nav-category="all" aria-pressed="false">'
            '<span>All</span>'
            f'<span class="top-nav-count">{len(PUBLIC_PAGES)}</span>'
            '</button>'
        )

    def top_nav_groups():
        for pillar, heading, targets in PILLAR_GROUPS:
            items = []
            for target in targets:
                label, _ = PUBLIC_PAGES[target]
                current = ' aria-current="page"' if name == target else ''
                items.append(
                    f'<a class="nav-link" href="{prefix}{route(target)}" data-pillar="{pillar}"{current}>{escape(label)}</a>'
                )
            hidden_attr = '' if pillar == active_pillar else ' hidden'
            yield (
                f'<div class="top-nav-group" data-pillar="{pillar}"{hidden_attr}>'
                f'<span class="top-nav-group-label">{escape(heading)}</span>'
                '<div class="top-nav-group-links">'
                + "\n".join(items)
                + '</div></div>'
            )

    nav = "\n        ".join((
        f'<nav class="site-navigation" aria-label="Main" data-active-category="{active_pillar}">',
        '<div class="top-nav-filters" role="group" aria-label="Filter tools by category">',
        *top_nav_filters(),
        '</div>',
        '<div class="top-nav-groups">',
        *top_nav_groups(),
        '</div>',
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
    capsule_links = "".join(
        f'<a class="workspace-capsule-link" href="{prefix}{target_route}" data-pillar="{pillar}"'
        + (' aria-current="page"' if active_pillar == pillar else '')
        + f'>{cap_label}</a>'
        for pillar, cap_label, target_route in (
            ("learn", "Learn", ""),
            ("create", "Create", "media.html"),
            ("play", "Play", "games.html"),
            ("chat", "Chat", "community.html"),
        )
    )
    bar = f'''<div class="workspace-bar">
      <button type="button" class="workspace-control workspace-sections-btn" id="workspace-sections" aria-expanded="false" aria-controls="workspace-sidebar" hidden><span class="workspace-icon" data-icon="sections" aria-hidden="true"></span><span>Menu</span></button>
      <a class="workspace-mobile-brand" href="{prefix}" aria-label="Learn Create Play Chat home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span></a>
      <span class="workspace-location" data-pillar="{active_pillar}">{label}</span>
      <nav class="workspace-capsule-nav" aria-label="Main areas">{capsule_links}</nav>
      <button type="button" class="workspace-control workspace-jump-btn" id="workspace-jump" aria-haspopup="dialog" hidden><span class="workspace-icon" data-icon="search" aria-hidden="true"></span><span class="workspace-jump-label">Search</span><kbd class="workspace-kbd">⌘K</kbd></button>
      <button type="button" class="workspace-control workspace-look-btn" id="workspace-look" aria-haspopup="dialog" hidden><span class="workspace-icon" data-icon="look" aria-hidden="true"></span><span>Look</span></button>
      <button type="button" class="workspace-control workspace-party-btn" id="workspace-party" aria-expanded="false" hidden><span class="workspace-icon" data-icon="party" aria-hidden="true"></span><span>Together</span></button>
      <button type="button" class="workspace-control workspace-tools-btn" id="workspace-topbar" aria-expanded="false" aria-controls="workspace-header" hidden><span class="workspace-icon" data-icon="topbar" aria-hidden="true"></span><span>Settings</span></button>
      <button type="button" class="workspace-control workspace-focus-btn" id="workspace-focus" aria-pressed="false" hidden><span class="workspace-icon" data-icon="focus" aria-hidden="true"></span><span>Focus</span></button>
    </div>'''
    header_class = "header site-header" if name == "task.html" else "site-header"
    page = page.replace(f'<header class="{header_class}">',
                        f'{bar}\n<header class="{header_class}" id="workspace-header">', 1)
    rail = "\n".join((
        '<aside class="playground-sidebar" id="workspace-sidebar" aria-label="Menu">',
        '<div class="mobile-sheet-handle" aria-hidden="true"></div>',
        '<div class="playground-sidebar-top">',
        f'<a class="sidebar-brand" href="{prefix}"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>Learn Create Play Chat</span></a>',
        '<button type="button" class="sidebar-close-btn" id="workspace-sidebar-close" aria-label="Close menu">✕</button>',
        '</div>',
        '<div class="sidebar-presence" data-site-presence role="status"></div>',
        '<div class="sidebar-search-wrap"><input type="search" class="sidebar-search" id="workspace-search" placeholder="Search pages and tools…" aria-label="Search pages and tools" autocomplete="off"></div>',
        '<div class="mobile-sheet-actions">',
        '<button type="button" class="mobile-sheet-chip" id="mobile-sheet-look">Colors &amp; Layout</button>',
        '<button type="button" class="mobile-sheet-chip" id="mobile-sheet-focus">Focus Mode</button>',
        '<button type="button" class="mobile-sheet-chip" id="mobile-sheet-party">Work together</button>',
        '<button type="button" class="mobile-sheet-chip" id="mobile-sheet-tools">Settings</button>',
        '</div>',
        '<nav class="sidebar-nav" aria-label="All pages">',
        *pillar_groups(),
        '<p class="sidebar-empty" id="workspace-search-empty" hidden>Nothing found.</p>',
        '</nav></aside>',
        '<button type="button" class="workspace-shade" id="workspace-shade" aria-label="Close menu" tabindex="-1" hidden></button>',
    ))
    page = page.replace('</header>', '</header>\n' + rail, 1)
    mobile_tabs = (
        ("learn", "Learn", "", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6.5C4 5.4 4.9 4.5 6 4.5h5c1.1 0 2 .9 2 2v13c0-.8-.7-1.5-1.5-1.5H6c-1.1 0-2-.9-2-2v-9.5Zm16 0c0-1.1-.9-2-2-2h-3c-1.1 0-2 .9-2 2v13c0-.8.7-1.5 1.5-1.5H18c1.1 0 2-.9 2-2v-9.5Z"/></svg>'),
        ("create", "Create", "media.html", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l2.6 5.4L20 11l-5.4 2.6L12 19l-2.6-5.4L4 11l5.4-2.6L12 3Z"/></svg>'),
        ("play", "Play", "games.html", '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="7" width="18" height="11" rx="4"/><path d="M8 10.5v4M6 12.5h4M15.5 11.5h.01M17.5 13.5h.01"/></svg>'),
        ("chat", "Chat", "community.html", '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18.5 4 21l3.2-.9A8.5 8.5 0 1 0 5 18.5Z"/></svg>'),
    )
    tab_links = []
    dock_links = []
    for pillar, tab_label, target_route, icon_svg in mobile_tabs:
        active_attr = ' aria-current="page"' if active_pillar == pillar else ''
        tab_links.append(
            f'<a class="mobile-tab" href="{prefix}{target_route}" data-pillar="{pillar}"{active_attr}>{icon_svg}<span>{tab_label}</span></a>'
        )
        dock_links.append(
            f'<a class="dock-item" href="{prefix}{target_route}" data-pillar="{pillar}"{active_attr}>{icon_svg}<span>{tab_label}</span></a>'
        )
    dock_bar = (
        '<nav class="desktop-dock" aria-label="Clubhouse Dock">\n'
        + "\n".join(dock_links)
        + '\n<span class="dock-divider" aria-hidden="true"></span>'
        '<button type="button" class="dock-item" id="dock-apps-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/></svg><span>All Tools</span></button>'
        '<button type="button" class="dock-item" id="dock-look-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 4v16M12 12l6-4"/></svg><span>Look</span></button>'
        '<button type="button" class="dock-item" id="dock-focus-btn"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M4 9V6a2 2 0 0 1 2-2h3M15 4h3a2 2 0 0 1 2 2v3M20 15v3a2 2 0 0 1-2 2h-3M9 20H6a2 2 0 0 1-2-2v-3"/></svg><span>Focus</span></button>'
        '\n</nav>'
    )
    focus_exit = '<button type="button" class="focus-exit-pill" id="workspace-focus-exit" hidden>Leave Focus</button>'
    mobile_bar = (
        dock_bar + '\n' + focus_exit + '\n'
        '<nav class="mobile-tab-bar" aria-label="Mobile navigation">\n'
        + "\n".join(tab_links)
        + '\n<button type="button" class="mobile-tab mobile-tab-explore" id="mobile-explore-btn" aria-expanded="false" aria-controls="workspace-sidebar">'
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/></svg>'
        '<span>Explore</span></button>\n</nav>\n</body>'
    )
    page = page.replace('</body>', mobile_bar, 1)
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
        ("reading-spacing", "More space between lines"), ("readable-font", "Simple font"),
        ("strong-focus", "Clearer button outlines"), ("prefer-captions", "Show captions"),
        ("quiet-effects", "Turn off sound effects"), ("music-off", "Turn off music"),
    )
    controls = "".join(f'<label><input type="checkbox" data-accessibility="{key}"> {label}</label>'
                       for key, label in shared_controls)
    page = page.replace('<div class="preferences-panel">', '<div class="preferences-panel">' + controls, 1)
    if 'accessibility.css' not in page:
        page = page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}accessibility.css">\n'
                            f'  <script src="{prefix}accessibility.js" defer></script>\n</head>', 1)
    # Declare navigation transitions before the blocking appearance script. Chromium
    # can check the incoming page's opt-in before external stylesheets arrive.
    page = page.replace("<head>", '<head>\n  <style>@view-transition { navigation: auto; }</style>\n'
                        f'  <script src="{prefix}boot-appearance.js"></script>', 1)
    page = page.replace("<body>", '<body>\n  <div class="site-wallpaper-layer" id="site-wallpaper-layer" aria-hidden="true"></div>\n  <div class="route-progress-bar" id="route-progress-bar" aria-hidden="true"></div>', 1)
    return page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}navigation.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}playground.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}workspace.css">\n'
                        f'  <link rel="stylesheet" href="{prefix}layouts.css">\n'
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
  <link rel="stylesheet" href="{prefix}custom-look.css">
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
        # Keep subject cards available with the same deployment as the lesson data.
        shutil.copytree(SOURCE / "media/topic-photos", destination / "media/topic-photos")
        (destination / "i18n").mkdir()
        for locale in (SOURCE / "i18n").glob("*.json"):
            shutil.copy2(locale, destination / "i18n")
        # Other media, captions, and heavy Godot editor binaries are offloaded to GitHub/CDN via vercel.json rewrites.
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
