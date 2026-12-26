"""
Tools — First build step
What it does: Puts every page, script and picture of the site into dist/, and adds the menus.
Branch: main
Connects to: ./pillar_paths.py, ./build_vercel.mjs
"""
import json
from html import escape, unescape
import re
import shutil

from pillar_paths import CDN_ASSETS, ROOT, copy_games_tree, find_source_file, list_top_level_assets

PUBLIC_SITE = "https://learn-create-play-chat.vercel.app/"

# The same destinations drive the Vercel header and public sitemap.
PRIMARY = {
    "index.html": ("Town Square", "Vote on changes, share ideas, see the roadmap, meet stewards, and run your own copy."),
    "games.html": ("Games", "Play chess, Block Battle, Sudoku, and Solitaire, or explore browser games and game-making tools."),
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
    "themes.html": ("Theme Library", "Preview, save, and share personal themes for Life in Play."),
    "task.html": ("AI task helper", "Find one manageable step for a daily task with an AI helper and your choice of provider."),
    "terminal.html": ("Code, Terminal & AI", "Write and run Python, JavaScript, or web pages, use the terminal, and ask the AI, alone or live with friends."),
    "downloads.html": ("Apps", "Download native apps for Windows, macOS, Linux, Android, and iOS (x64 and ARM64) directly from this site."),
    "commons.html": ("3D Commons", "Meet people in a walkable 3D clubhouse and jump into shared activities."),
    "computer.html": ("Cloud Apps", "Run Linux, Windows and Android apps in the cloud and use them together with friends."),
    "games/godot/index.html": ("Godot Web Editor", "Start or import a Godot game project in the browser."),
}
FEEDBACK = {"feedback.html": ("Feedback", "Read open feedback, report a bug, or suggest a feature for Life in Play.")}
ACCOUNT = {"account.html": ("Account", "Save your profile and sign in from another device.")}
PUBLIC_PAGES = PRIMARY | TOOLS | FEEDBACK | ACCOUNT

# Five-pillar grouping (Home · Learn · Create · Play · Chat) for top navigation & sidebar.
# Each game gets its own Play menu entry. The Play button itself opens the first game, Chess.
GAME_NAV_LINKS = {
    "games.html#chess": ("Chess", "Play chess against the computer or a friend."),
    "games.html#block-battle": ("Block Battle", "Play falling blocks alone, with a friend on this device, or online with up to 8 people."),
    "games.html#color-clash": ("Color Clash", "Match colors and numbers on a 3D card table, against the computer, with a friend, or online with up to 8 people."),
    "games.html#sudoku": ("Sudoku", "Fill the number grid in a calm Sudoku puzzle."),
    "games.html#solitaire": ("Solitaire", "Play a relaxing game of Klondike Solitaire."),
    "games.html#retroarch": ("Retro consoles", "Play homebrew and your own games in RetroArch emulators."),
    "games.html#flash": ("Flash games", "Play classic Flash games in the Ruffle player."),
    "games.html#itch": ("itch.io games", "Browse and play free browser games from itch.io."),
    "games.html#roblox": ("Roblox", "Open and share Roblox games, and start making your own in Roblox Studio."),
}
# The same languages as pillars/shared/language-choice.js.
WATCH_LANGUAGES = {
    "en": "English", "ar": "العربية", "es": "Español", "fr": "Français",
    "zh": "简体中文", "hi": "हिन्दी", "pt": "Português",
}
NAV_LABELS = PUBLIC_PAGES | GAME_NAV_LINKS
PILLAR_GROUPS = (
    ("home", "Main", (
        "index.html", "feedback.html", "account.html",
    )),
    ("learn", "Learn", (
        "sessions.html", "study.html", "uploads.html",
    )),
    ("create", "Create", (
        "media.html", "themes.html", "terminal.html", "computer.html",
    )),
    ("play", "Play", (
        "games.html#chess", "games.html#block-battle", "games.html#color-clash", "games.html#sudoku", "games.html#solitaire",
        "games.html#retroarch", "games.html#flash", "games.html#itch",
        "games.html#roblox", "games/godot/index.html",
    )),
    ("chat", "Chat", (
        "community.html", "music.html", "youtube.html",
    )),
)
# Which picture in game-icons.svg stands for each destination.
PLACE_ICONS = {
    "index.html": "square", "feedback.html": "feedback", "account.html": "account",
    "sessions.html": "explore", "study.html": "study", "uploads.html": "languages",
    "media.html": "create", "themes.html": "themes", "terminal.html": "code",
    "games.html#chess": "chess", "games.html#block-battle": "blocks", "games.html#color-clash": "clash", "games.html#sudoku": "sudoku", "games.html#solitaire": "cards",
    "games.html#retroarch": "retro", "games.html#flash": "flash", "games.html#itch": "itch",
    "games.html#roblox": "roblox", "games/godot/index.html": "godot",
    "community.html": "chat", "music.html": "music", "youtube.html": "video", "computer.html": "cloud",
}
# The five main buttons: area, words, page and picture.
MAIN_AREAS = (
    ("home", "Town Square", "#town-square", "square"),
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
    "games.html": "play",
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


def menu_route(target):
    # Keep the root URL canonical, but open the square even if Explore was last selected.
    return "#town-square" if target == "index.html" else route(target)


def add_metadata(page, name):
    details = PUBLIC_PAGES.get(name)
    description = details[1] if details else "Open the lessons, activities, and work saved on this browser."
    tags = [
        '<meta name="referrer" content="same-origin">',
        '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>',
        '<link rel="dns-prefetch" href="https://cdn.jsdelivr.net">',
        # Fetch the letters early, so words do not change shape after the page shows.
        '<link rel="preload" href="/game-title.woff2" as="font" type="font/woff2" crossorigin>',
        '<link rel="preload" href="/game-text.woff2" as="font" type="font/woff2" crossorigin>',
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
        tiles.append(f'<a class="place-tile" href="{prefix}{menu_route(target)}"{current}>{place_icon(PLACE_ICONS[target], prefix)}'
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
                    f'<a class="nav-link" href="{prefix}{menu_route(target)}" data-pillar="{pillar}" data-keywords="{keywords}"{current}>'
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
                    f'<a class="nav-link" href="{prefix}{menu_route(target)}" data-pillar="{pillar}"{current}>{escape(label)}</a>'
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
        f'<a class="workspace-control" href="{prefix}terminal.html#debug"><span>Compiler &amp; debugger</span></a>'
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
        <a class="workspace-mobile-brand" href="{prefix}" aria-label="Life in Play home"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span></a>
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
        f'<a class="sidebar-brand" href="{prefix}"><span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span><span>Life in Play</span></a>',
        '<button type="button" class="sidebar-close-btn" id="workspace-sidebar-close" aria-label="Close menu">✕</button>',
        '</div>',
        '<div class="sidebar-presence" data-site-presence role="status"></div>',
        '<div class="sidebar-search-wrap"><input type="search" class="sidebar-search" id="workspace-search" placeholder="Search pages and tools…" aria-label="Search pages and tools" autocomplete="off"></div>',
        '<nav class="sidebar-nav" aria-label="All pages">',
        f'<a class="sidebar-brand" href="{prefix}atlas.html">World Atlas</a>',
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
    page = page.replace("<head>", f'<head>\n  <script src="{prefix}boot-appearance.js"></script>', 1)
    page = page.replace("<body>", '<body>\n  <div class="site-wallpaper-layer" id="site-wallpaper-layer" aria-hidden="true"></div>\n  <div class="route-progress-bar" id="route-progress-bar" aria-hidden="true"></div>', 1)
    page = page.replace("<body>", f'<body><a class="watch-shortcut" href="{prefix}watch.html">Watch view</a>', 1)
    # site.css and site.js bring in everything that all pages share.
    return page.replace("</head>", f'  <link rel="stylesheet" href="{prefix}site.css">\n'
                        f'  <script type="module" src="{prefix}site.js"></script>\n</head>', 1)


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


def subject_preview(include_quiz=False):
    """Keep lessons readable while the interactive library loads or if scripts fail."""
    lessons = json.loads(find_source_file("lessons.json").read_text(encoding="utf-8"))
    cards = []
    for lesson in lessons:
        steps = lesson["frames"]
        instructions = "".join(f"<li>{escape(step)}</li>" for step in steps)
        quiz = ""
        if include_quiz:
            quiz = f'<p>{escape(lesson["prompt"])}</p>'
            for index, (answer, feedback) in enumerate(lesson["choices"]):
                result = "Correct!" if index == lesson["correct"] else "Try again"
                quiz += (f'<details class="watch-answer"><summary>{escape(answer)}</summary>'
                         f'<strong>{result}</strong><p>{escape(feedback)}</p></details>')
        cards.append(f'<details class="subject-card"><summary>{escape(lesson["subject"])}</summary>'
                     f'<h3>{escape(lesson["title"])}</h3><p>{escape(lesson["idea"])}</p>'
                     f'<ol>{instructions}</ol>{quiz}</details>')
    return '<div id="subject-preview" class="subject-grid">' + "".join(cards) + '</div>'


def watch_page_name(language):
    return "watch.html" if language == "en" else f"watch-{language}.html"


def render_watch(language):
    """The smartwatch page has no scripts, so each language gets its own ready-made page."""
    page = find_source_file("watch.html").read_text(encoding="utf-8").replace("<!-- Watch lessons -->", subject_preview(include_quiz=True))
    if language != "en":
        words = json.loads((CDN_ASSETS / "i18n" / f"{language}.json").read_text(encoding="utf-8"))

        def translated(match):
            source = unescape(match["text"])
            return match["before"] + escape(words.get(source, source)) + match["after"]

        page = re.sub(r'(?P<before>>)(?P<text>[^<>]+)(?P<after><)', translated, page)
        page = re.sub(r'(?P<before>aria-label=")(?P<text>[^"]+)(?P<after>")', translated, page)
        # Links to the full site keep the same language.
        page = re.sub(r'href="(\./(?:[a-z]+\.html)?)"', rf'href="\1?lang={language}"', page)
        direction = ' dir="rtl"' if language == "ar" else ""
        page = page.replace('<html lang="en">', f'<html lang="{language_tag(language)}"{direction}>')
    links = "".join(
        f'<a lang="{language_tag(code)}" href="./{watch_page_name(code)}"{current_page(code == language)}>{name}</a>'
        for code, name in WATCH_LANGUAGES.items())
    return page.replace("<!-- Watch languages -->", links)


def language_tag(language):
    return "zh-Hans" if language == "zh" else language


def current_page(is_current):
    return ' aria-current="page"' if is_current else ""


def render_vercel(name):
    page = find_source_file(name).read_text(encoding="utf-8")
    if name == "sessions.html":
        page = page.replace('<div id="subject-categories" hidden>', subject_preview() + '<div id="subject-categories" hidden>')
    experience = "home" if name == "index.html" else name.removesuffix(".html")
    page = page.replace('<html lang="en">', f'<html lang="en" data-vercel data-experience="{experience}">')
    if name == "community.html":
        page = page.replace("Spoken audio can be captioned in English for people in the call.",
                            "If you share captions, your browser may process your speech while your microphone is on.")
    page = page.replace("Learn Create Play Chat", "Life in Play")
    return add_navigation(add_metadata(page, name), name, "./")


def build():
    destination = ROOT / "dist"
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir()
    # The atlas has its own full-screen controls and a link back to the town square.
    for atlas_file in ("atlas.html", "atlas.js"):
        shutil.copy2(ROOT / "pillars" / "learn" / atlas_file, destination / atlas_file)
    for name, source in list_top_level_assets().items():
        shutil.copy2(source, destination / name)
    for name in PUBLIC_PAGES:
        if "/" not in name:
            (destination / name).write_text(render_vercel(name), encoding="utf-8")
    page = find_source_file("offline.html").read_text(encoding="utf-8")
    (destination / "offline.html").write_text(add_metadata(page, "offline.html"), encoding="utf-8")
    for language in WATCH_LANGUAGES:
        (destination / watch_page_name(language)).write_text(render_watch(language), encoding="utf-8")
    add_discovery_files(destination)
    (destination / "i18n").mkdir()
    for locale in (CDN_ASSETS / "i18n").glob("*.json"):
        shutil.copy2(locale, destination / "i18n")
    # Other media, captions, and heavy Godot editor binaries are offloaded to GitHub/CDN via vercel.json rewrites.
    ignore = shutil.ignore_patterns(
        "godot.editor.wasm.gz", "godot.editor.js", "*.woff2", "*.worklet.js",
        "GODOT-COPYRIGHT.txt", "GODOT-LICENSE.txt", "INTER-LICENSE.txt", "favicon.png", "logo.svg",
    )
    copy_games_tree(destination, ignore=ignore)
    name = "games/godot/index.html"
    godot_page = destination / name
    page = godot_page.read_text(encoding="utf-8").replace('<html lang="en">', '<html lang="en" data-vercel data-experience="godot">')
    godot_page.write_text(add_navigation(add_metadata(page, name), name, "../../"), encoding="utf-8")


if __name__ == "__main__":
    build()
