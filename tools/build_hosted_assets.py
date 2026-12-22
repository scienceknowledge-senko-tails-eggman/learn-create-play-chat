"""Package the browser features supported by the hosted builds."""
import argparse
import json
from html import escape
import re
import shutil

from build_pages import AVAILABLE, REPOSITORY, ROOT, STATIC_FILES, copy_three_modules, info_page, redirect_page
from pillar_paths import CDN_ASSETS, copy_games_tree, find_source_file, list_top_level_assets

SOURCE = CDN_ASSETS
PUBLIC_SITE = "https://learn-create-play-chat.vercel.app/"
DEFERRED = ("sessions", "study", "media", "uploads", "computer")
DEFERRED_LINK = re.compile(r'<a\b[^>]*href="\./(?:' + "|".join(DEFERRED) + r')\.html[^"]*"[^>]*>.*?</a>', re.DOTALL)
HOSTED_FILES = (
    "app.js", "styles.css", "community.css", "community.js", "public-rooms.js", "helper-ai.css",
    "helper-ai.js", "voice.js", "voice-capture.js",
)
PLATFORMS = {
    "cloudflare": (ROOT / "worker" / "dist", "cloudflare-preview.md"),
    "vercel": (ROOT / "dist", "vercel-migration.md"),
}


# The same destinations drive the Vercel header and public sitemap.
PRIMARY = {
    "index.html": ("Home", None),
    "games.html": ("Games", "Play chess, Sudoku, and Solitaire, or explore browser games and game-making tools."),
    "sessions.html": ("Explore", "Step inside 14 living 3D topics, and see the games, videos, books, and posts people share."),
    "languages.html": ("Languages", "Practice reading, listening, speaking, and writing in seven languages at your own pace."),
    "study.html": ("Study & 3D Books", "Take customizable notes, sketch on whiteboards, or read and create 3D books."),
    "community.html": ("Room Hub", "Find text and voice rooms here, on Discord or on Telegram, and visit the 3D clubhouse."),
}
TOOLS = {
    "books.html": ("3D books", "Create and read page-turning books from your own documents or a built-in lesson."),
    "youtube.html": ("YouTube", "Watch lesson videos, open YouTube links, and share a private viewing room."),
    "music.html": ("Listening Room", "Play music and share it live with friends in a private room."),
    "media.html": ("Create", "Make a game, 3D book, whiteboard, animation, video, picture, music, or article in one place, alone or together."),
    "uploads.html": ("Languages & Religion", "Practice seven languages and explore the world religion library in one place."),
    "religion.html": ("Religion library", "Explore world religions and read passages in the scripture reader."),
    "themes.html": ("Theme Library", "Preview, save, and share personal themes for Learn Create Play Chat."),
    "task.html": ("AI task helper", "Find one manageable step for a daily task with an AI helper and your choice of provider."),
    "terminal.html": ("Code, Terminal & AI", "Write and run Python, JavaScript, or web pages, use the terminal, and ask the AI, alone or live with friends."),
    "downloads.html": ("Apps", "Download native apps for Windows, macOS, Linux, Android, and iOS (x64 and ARM64) directly from this site."),
    "commons.html": ("3D Commons", "Meet people in a walkable 3D clubhouse and jump into shared activities."),
    "computer.html": ("Cloud Apps", "Run modern Windows and Android apps in the cloud and use them together with friends."),
    "games/godot/index.html": ("Godot Web Editor", "Start or import a Godot game project in the browser."),
}
FEEDBACK = {"feedback.html": ("Feedback", "Read open feedback, report a bug, or suggest a feature for Learn Create Play Chat.")}
ACCOUNT = {"account.html": ("Account", "Save your profile and sign in from another device.")}
PUBLIC_PAGES = PRIMARY | TOOLS | FEEDBACK | ACCOUNT

# Five-pillar grouping (Home · Learn · Create · Play · Chat) for top navigation & sidebar.
HOME_NAV_LINKS = {
    "index.html#town-square": ("Town Square", "Vote on changes, share ideas, see the roadmap, meet stewards, and run your own copy."),
}
# Each game gets its own Play menu entry, so the menu shows what is inside Games.
GAME_NAV_LINKS = {
    "games.html#chess": ("Chess", "Play chess against the computer or a friend."),
    "games.html#sudoku": ("Sudoku", "Fill the number grid in a calm Sudoku puzzle."),
    "games.html#solitaire": ("Solitaire", "Play a relaxing game of Klondike Solitaire."),
    "games.html#retroarch": ("Retro consoles", "Play homebrew and your own games in RetroArch emulators."),
    "games.html#flash": ("Flash games", "Play classic Flash games in the Ruffle player."),
    "games.html#itch": ("itch.io games", "Browse and play free browser games from itch.io."),
    "games.html#roblox": ("Roblox", "Open and share Roblox games, and start making your own in Roblox Studio."),
}
NAV_LABELS = PUBLIC_PAGES | HOME_NAV_LINKS | GAME_NAV_LINKS
PILLAR_GROUPS = (
    ("home", "Home", (
        "index.html", "index.html#town-square", "feedback.html", "account.html",
    )),
    ("learn", "Learn", (
        "sessions.html", "study.html", "uploads.html",
    )),
    ("create", "Create", (
        "media.html", "themes.html", "terminal.html",
    )),
    ("play", "Play", (
        "games.html", "games.html#chess", "games.html#sudoku", "games.html#solitaire",
        "games.html#retroarch", "games.html#flash", "games.html#itch",
        "games.html#roblox", "games/godot/index.html",
    )),
    ("chat", "Chat", (
        "community.html", "music.html", "youtube.html", "computer.html",
    )),
)
# Which picture in game-icons.svg stands for each destination.
PLACE_ICONS = {
    "index.html": "home", "index.html#town-square": "square", "feedback.html": "feedback", "account.html": "account",
    "sessions.html": "explore", "study.html": "study", "uploads.html": "languages",
    "media.html": "create", "themes.html": "themes", "terminal.html": "code",
    "games.html": "games", "games.html#chess": "chess", "games.html#sudoku": "sudoku", "games.html#solitaire": "cards",
    "games.html#retroarch": "retro", "games.html#flash": "flash", "games.html#itch": "itch",
    "games.html#roblox": "roblox", "games/godot/index.html": "godot",
    "community.html": "chat", "music.html": "music", "youtube.html": "video", "computer.html": "cloud",
}
# The five main buttons: area, words, page and picture.
MAIN_AREAS = (
    ("home", "Home", "", "home"),
    ("learn", "Learn", "sessions.html", "explore"),
    ("create", "Create", "media.html", "create"),
    ("play", "Play", "games.html", "games"),
    ("chat", "Chat", "community.html", "chat"),
)
PAGE_PILLAR = {
    **{
        target: pillar
        for pillar, _, targets in PILLAR_GROUPS
        for target in targets
    },
    "books.html": "learn",
    "languages.html": "learn",
    "religion.html": "learn",
    "commons.html": "chat",
    "downloads.html": "home",
    "task.html": "create",
}


def route(name):
    if name.startswith("index.html#"):
        return name.removeprefix("index.html")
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


def place_icon(icon, prefix):
    return f'<svg class="place-icon" aria-hidden="true"><use href="{prefix}game-icons.svg#{icon}"/></svg>'


def area_banner(name, prefix, active_pillar):
    """The big area name and the row of places in this area, shown on the moving world above each page."""
    heading, targets = next((heading, targets) for pillar, heading, targets in PILLAR_GROUPS if pillar == active_pillar)
    tiles = []
    for target in targets:
        current = ' aria-current="page"' if name == target else ''
        tiles.append(f'<a class="place-tile" href="{prefix}{route(target)}"{current}>{place_icon(PLACE_ICONS[target], prefix)}'
                     f'<span>{escape(NAV_LABELS[target][0])}</span></a>')
    return (f'<section class="area-banner" aria-label="Places in this area">'
            f'<p class="area-name">{escape(heading)}</p><nav class="place-row" aria-label="Places in this area">'
            + "\n".join(tiles) + '</nav></section>')


def add_navigation(page, name, prefix):
    active_pillar = PAGE_PILLAR.get(name, "learn")
    page = page.replace("<html ", f'<html data-area="{active_pillar}" ', 1)
    if name != "index.html":
        page = page.replace("<main", area_banner(name, prefix, active_pillar) + "\n  <main", 1)

    def pillar_groups():
        for pillar, heading, targets in PILLAR_GROUPS:
            items = []
            for target in targets:
                label, description = NAV_LABELS[target]
                current = ' aria-current="page"' if name == target else ''
                keywords = escape(f"{label} {description or ''} {pillar}".lower())
                items.append(
                    f'<a class="nav-link" href="{prefix}{route(target)}" data-pillar="{pillar}" data-keywords="{keywords}"{current}>'
                    f'{place_icon(PLACE_ICONS[target], prefix)}{escape(label)}</a>'
                )
            open_attribute = ' open' if pillar == active_pillar else ''
            yield (
                f'<details class="sidebar-pillar" data-pillar="{pillar}"{open_attribute}>'
                f'<summary class="sidebar-group">{escape(heading)}</summary>'
                '<div class="sidebar-pillar-links">'
                + "\n".join(items)
                + '</div></details>'
            )

    def top_nav_filters():
        total_nav_items = sum(len(targets) for _, _, targets in PILLAR_GROUPS)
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
            f'<span class="top-nav-count">{total_nav_items}</span>'
            '</button>'
        )

    def top_nav_groups():
        for pillar, heading, targets in PILLAR_GROUPS:
            items = []
            for target in targets:
                label, _ = NAV_LABELS[target]
                current = ' aria-current="page"' if name == target else ''
                items.append(
                    f'<a class="nav-link" href="{prefix}{route(target)}" data-pillar="{pillar}"{current}>{escape(label)}</a>'
                )
            hidden_attribute = '' if pillar == active_pillar else ' hidden'
            yield (
                f'<div class="top-nav-group" data-pillar="{pillar}"{hidden_attribute}>'
                f'<span class="top-nav-group-label">{escape(heading)}</span>'
                '<div class="top-nav-group-links">'
                + "\n".join(items)
                + '</div></div>'
            )

    apps_current = ' aria-current="page"' if name == "downloads.html" else ''
    nav = "\n        ".join((
        f'<nav class="site-navigation" aria-label="Main" data-active-category="{active_pillar}">',
        '<div class="top-nav-filters" role="group" aria-label="Filter tools by category">',
        *top_nav_filters(),
        '</div>',
        '<div class="top-nav-groups">',
        *top_nav_groups(),
        '</div>',
        '</nav>',
        '<div class="workspace-tools-title"><strong>Tools</strong>'
        '<button type="button" id="workspace-tools-close" aria-label="Close tools">×</button></div>',
        '<div class="workspace-shortcuts">'
        '<button type="button" class="workspace-control workspace-look-btn" id="workspace-look" aria-haspopup="dialog" hidden><span class="workspace-icon" data-icon="look" aria-hidden="true"></span><span>Appearance</span></button>'
        '<button type="button" class="workspace-control workspace-focus-btn" id="workspace-focus" aria-pressed="false" hidden><span class="workspace-icon" data-icon="focus" aria-hidden="true"></span><span>Focus mode</span></button>'
        '<button type="button" class="workspace-control workspace-party-btn" id="workspace-party" aria-expanded="false" hidden><span class="workspace-icon" data-icon="party" aria-hidden="true"></span><span>Work together</span></button>'
        f'<a class="workspace-control workspace-apps-btn" href="{prefix}downloads.html"{apps_current}><span>Apps</span></a>'
        '</div>',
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
        + f'>{place_icon(icon, prefix)}<span>{cap_label}</span></a>'
        for pillar, cap_label, target_route, icon in MAIN_AREAS
    )
    bar = f'''<div class="workspace-bar">
      <div class="workspace-bar-left">
        <button type="button" class="workspace-control workspace-sections-btn" id="workspace-sections" aria-expanded="false" aria-controls="workspace-sidebar" hidden><span class="workspace-icon" data-icon="sections" aria-hidden="true"></span><span>Menu</span></button>
        <a class="workspace-mobile-brand" href="{prefix}" aria-label="Learn Create Play Chat home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span></a>
        <a class="workspace-location" href="{prefix}" data-pillar="{active_pillar}"><span>{label}</span></a>
      </div>
      <nav class="workspace-capsule-nav" aria-label="Main areas">{capsule_links}</nav>
      <div class="workspace-bar-right">
        <button type="button" class="workspace-control workspace-picture-btn" id="workspace-sound" aria-label="Sound effects" aria-pressed="true" hidden>{place_icon("sound", prefix)}{place_icon("mute", prefix)}</button>
        <button type="button" class="workspace-control workspace-picture-btn" id="workspace-graphics" aria-label="Graphics and sound settings" aria-haspopup="dialog" hidden>{place_icon("graphics", prefix)}</button>
        <button type="button" class="workspace-control workspace-jump-btn" id="workspace-jump" aria-haspopup="dialog" aria-label="Search" aria-keyshortcuts="Meta+K Control+K" hidden><span class="workspace-icon" data-icon="search" aria-hidden="true"></span><span class="workspace-jump-label">Search</span><kbd class="workspace-kbd">⌘K</kbd></button>
        <button type="button" class="workspace-control workspace-tools-btn" id="workspace-topbar" aria-expanded="false" aria-controls="workspace-header" hidden><span class="workspace-icon" data-icon="topbar" aria-hidden="true"></span><span>Tools</span><span class="workspace-chevron" aria-hidden="true">▾</span></button>
      </div>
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
        '<nav class="sidebar-nav" aria-label="All pages">',
        *pillar_groups(),
        '<p class="sidebar-empty" id="workspace-search-empty" hidden>Nothing found.</p>',
        '</nav></aside>',
        '<button type="button" class="workspace-shade" id="workspace-shade" aria-label="Close menu" tabindex="-1" hidden></button>',
    ))
    page = page.replace('</header>', '</header>\n' + rail, 1)
    tab_links = []
    dock_links = []
    for pillar, tab_label, target_route, icon in MAIN_AREAS:
        icon_svg = place_icon(icon, prefix)
        active_attribute = ' aria-current="page"' if active_pillar == pillar else ''
        tab_links.append(
            f'<a class="mobile-tab" href="{prefix}{target_route}" data-pillar="{pillar}"{active_attribute}>{icon_svg}<span>{tab_label}</span></a>'
        )
        dock_links.append(
            f'<a class="dock-item" href="{prefix}{target_route}" data-pillar="{pillar}"{active_attribute}>{icon_svg}<span>{tab_label}</span></a>'
        )
    dock_bar = (
        '<nav class="desktop-dock" aria-label="Main areas">\n'
        + "\n".join(dock_links)
        + '\n</nav>'
    )
    focus_exit = '<button type="button" class="focus-exit-pill" id="workspace-focus-exit" hidden>Leave Focus</button>'
    mobile_bar = (
        dock_bar + '\n' + focus_exit + '\n'
        '<nav class="mobile-tab-bar" aria-label="Mobile navigation">\n'
        + "\n".join(tab_links)
        + '\n</nav>\n</body>'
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
        ("large-targets", "Bigger controls"), ("remote-navigation", "Arrow key navigation"),
        ("reading-guide", "Reading guide"), ("calm-view", "Plain background"),
        ("reading-spacing", "More space between lines"), ("readable-font", "Simple font"),
        ("strong-focus", "Clearer button outlines"), ("prefer-captions", "Show captions"),
        ("quiet-effects", "Turn off sound effects"), ("music-off", "Turn off music"),
    )
    controls = "".join(f'<label><input type="checkbox" data-accessibility="{key}"> {label}</label>'
                       for key, label in shared_controls)
    controls += f'<a href="{prefix}watch.html">Watch view</a>'
    controls += '<button type="button" id="open-access-tools">Voice and camera controls</button>'
    page = page.replace('<div class="preferences-panel">', '<div class="preferences-panel">' + controls, 1)
    if 'accessibility.css' not in page:
        page = page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}accessibility.css">\n'
                            f'  <script src="{prefix}accessibility.js" defer></script>\n</head>', 1)
    page = page.replace("</head>", f'  <script type="module" src="{prefix}access-tools.js"></script>\n</head>', 1)
    page = page.replace("<head>", f'<head>\n  <script src="{prefix}boot-appearance.js"></script>', 1)
    page = page.replace("<body>", '<body>\n  <div class="site-wallpaper-layer" id="site-wallpaper-layer" aria-hidden="true"></div>\n  <div class="route-progress-bar" id="route-progress-bar" aria-hidden="true"></div>', 1)
    page = page.replace("<body>", f'<body><a class="watch-shortcut" href="{prefix}watch.html">Watch view</a>', 1)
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
    llms_file = ROOT / "llms.txt"
    if llms_file.is_file():
        shutil.copy2(llms_file, destination / "llms.txt")


def add_activity(page, prefix="./"):
    return page.replace("</head>", f"""  <link rel="stylesheet" href="{prefix}activity.css">
  <link rel="stylesheet" href="{prefix}theme.css">
  <link rel="stylesheet" href="{prefix}custom-look.css">
  <link rel="stylesheet" href="{prefix}game-look.css">
  <script type="module" src="{prefix}living-background.js"></script>
  <script type="module" src="{prefix}game-feel.js"></script>
  <script type="module" src="{prefix}theme.js"></script>
  <script type="module" src="{prefix}offline.js"></script>
  <script type="module" src="{prefix}activity-loader.js"></script>
</head>""", 1)


def subject_preview():
    """Keep lessons readable while the interactive library loads or if scripts fail."""
    lessons = json.loads(find_source_file("lessons.json").read_text(encoding="utf-8"))
    cards = []
    for lesson in lessons:
        steps = lesson["frames"]
        instructions = "".join(f"<li>{escape(step)}</li>" for step in steps)
        cards.append(f'<details class="subject-card"><summary>{escape(lesson["subject"])}</summary>'
                     f'<h3>{escape(lesson["title"])}</h3><p>{escape(lesson["idea"])}</p>'
                     f'<ol>{instructions}</ol></details>')
    return '<div id="subject-preview" class="subject-grid">' + "".join(cards) + '</div>'


def render_vercel(name):
    page = find_source_file(name).read_text(encoding="utf-8")
    if name == "sessions.html":
        page = page.replace('<div id="subject-categories" hidden>', subject_preview() + '<div id="subject-categories" hidden>')
    experience = "home" if name == "index.html" else name.removesuffix(".html")
    page = page.replace('<html lang="en">', f'<html lang="en" data-vercel data-experience="{experience}">')
    if name == "community.html":
        page = page.replace("Spoken audio can be captioned in English for people in the call.",
                            "If you share captions, your browser may process your speech while your microphone is on.")
    return add_activity(add_navigation(add_metadata(page, name), name, "./"))


def render(name, platform, docs):
    if platform == "vercel":
        return render_vercel(name)
    page = find_source_file(name).read_text(encoding="utf-8")
    page = DEFERRED_LINK.sub("", page)
    page = page.replace('<html lang="en">', f'<html lang="en" data-hosted="{platform}">')
    if name == "community.html":
        page = page.replace('aria-labelledby="voice-heading">', 'aria-labelledby="voice-heading" hidden>')
        page = page.replace("Drop in to chat or join a voice room. When you find something to do together, "
                            "open Work together on that activity’s page and share the invite.",
                            "Chat in a shared room or open your private task helper.")
    elif name == "task.html":
        page = page.replace("Only your current prompt is sent to the selected AI.",
                            "The hosted AI service receives your current prompt.")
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
    top_level_assets = list_top_level_assets()
    files = (*STATIC_FILES, *HOSTED_FILES)
    if platform == "vercel":
        pages = tuple(name for name in PUBLIC_PAGES if "/" not in name)
        files = tuple(sorted(top_level_assets))
    for name in pages:
        (destination / name).write_text(render(name, platform, docs), encoding="utf-8")
    if platform == "vercel":
        page = find_source_file("offline.html").read_text(encoding="utf-8")
        (destination / "offline.html").write_text(add_metadata(page, "offline.html"), encoding="utf-8")
        watch = find_source_file("watch.html").read_text(encoding="utf-8")
        (destination / "watch.html").write_text(watch.replace("<!-- Watch lessons -->", subject_preview()), encoding="utf-8")
        add_discovery_files(destination)
    for name in files:
        shutil.copy2(top_level_assets.get(name) or find_source_file(name), destination / name)
    if platform == "vercel":
        (destination / "i18n").mkdir()
        for locale in (CDN_ASSETS / "i18n").glob("*.json"):
            shutil.copy2(locale, destination / "i18n")
        # Other media, captions, and heavy Godot editor binaries are offloaded to GitHub/CDN via vercel.json rewrites.
        ignore = shutil.ignore_patterns(
            "godot.editor.wasm.gz", "godot.editor.js", "*.woff2", "*.worklet.js",
            "GODOT-COPYRIGHT.txt", "GODOT-LICENSE.txt", "INTER-LICENSE.txt", "favicon.png", "logo.svg",
        )
        copy_games_tree(destination, include_godot=True, ignore=ignore)
    else:
        copy_three_modules(destination)
        for directory in ("i18n", "media"):
            shutil.copytree(CDN_ASSETS / directory, destination / directory)
        copy_games_tree(destination, include_godot=False)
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
