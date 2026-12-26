"""
Tools — First build step
What it does: Puts every page, script and picture of the site into dist/, and adds the bar and the menu.
Branch: main
Connects to: ./site_folders.py, ./build_vercel.mjs, ../site/things.json
"""
import json
from html import escape, unescape
import re
import shutil
from urllib.parse import quote

from site_folders import CDN_ASSETS, ROOT, copy_games_tree, find_source_file, list_top_level_assets

PUBLIC_SITE = "https://life-in-play.vercel.app/"

# The same pages drive the menu, the home page and the public sitemap.
PRIMARY = {
    "index.html": ("Home", "Open the World Atlas, learn, make things, play and talk, one thing at a time or several side by side."),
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
    "media.html": ("Workshop", "Make a game, 3D book, whiteboard, animation, video, picture, music, or article in one place, alone or together."),
    "ai.html": ("AI Guide", "See what each AI does and costs, what the settings mean, and how to start in small steps."),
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
ISLAND = {"island.html": ("Island", "Walk around a small 3D island, collect stars, and look inside the clubhouse.")}
PUBLIC_PAGES = PRIMARY | TOOLS | ISLAND | FEEDBACK | ACCOUNT
# The atlas has its own full-screen page, so the build adds only the look that everybody chose.
ATLAS = {"atlas.html": ("World Atlas", "See where goods, money, people and power go around the world, with the sources.")}
TOWN_SQUARE = {"index.html#town-square": ("Town Square", "Vote on changes, share ideas, see the roadmap, meet stewards, and run your own copy.")}

# Every game is its own thing, so chess and Sudoku can be open at the same time.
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
# The same languages as site/shared/language-choice.js.
WATCH_LANGUAGES = {
    "en": "English", "ar": "العربية", "es": "Español", "fr": "Français",
    "zh": "简体中文", "hi": "हिन्दी", "pt": "Português",
}
NAV_LABELS = PUBLIC_PAGES | ATLAS | TOWN_SQUARE | GAME_NAV_LINKS
THINGS_FILE = json.loads((ROOT / "site" / "things.json").read_text(encoding="utf-8"))
THINGS = THINGS_FILE["things"]
TAGS = THINGS_FILE["tags"]
# The big buttons on the home page already open the first two things: the World Atlas and the AI Guide.
STAR_THINGS = THINGS[:2]
# Pages without their own menu entry use the picture and colour of the thing they belong to.
PART_OF = {
    "index.html": "index.html#town-square",
    "games.html": "games.html#chess",
    "books.html": "study.html",
    "languages.html": "uploads.html",
    "religion.html": "uploads.html",
    "commons.html": "community.html",
    "task.html": "terminal.html",
}


def thing_for(address):
    """The menu entry of a page, or of the thing that the page belongs to."""
    key = PART_OF.get(address, address)
    return next(thing for thing in THINGS if thing["address"] == key)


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


def thing_attributes(thing):
    label, description = NAV_LABELS[thing["address"]]
    words = " ".join((label, description, *(TAGS[tag] for tag in thing["tags"]))).lower()
    own_window = " data-own-window" if thing.get("ownWindow") else ""
    return (f'data-thing="{thing["address"]}" data-folder="{thing["folder"]}" data-tags="{" ".join(thing["tags"])}" '
            f'data-keywords="{escape(words)}"{own_window}')


def thing_link(thing, prefix, class_name, extra=""):
    address = thing["address"]
    return (f'<a class="{class_name}" href="{prefix}{route(address)}" {thing_attributes(thing)}{extra}>'
            f'{place_icon(thing["icon"], prefix)}<span>{escape(NAV_LABELS[address][0])}</span></a>')


def open_together(addresses):
    """A link that opens several things side by side. Keep in step with linkTo() in space-state.js."""
    return "./#open=" + ",".join(quote(address, safe="") for address in addresses)


def fill_home(page):
    """Puts every thing and the ready-made pairs from things.json on the home page."""
    chips = "".join(f'<button type="button" class="chip" data-tag="{tag}" aria-pressed="false">{escape(label)}</button>'
                    for tag, label in TAGS.items())
    wall = "\n".join(thing_link(thing, "./", "thing") for thing in THINGS if thing not in STAR_THINGS)
    pairs = []
    for addresses in THINGS_FILE["pairs"]:
        first, second = (next(thing for thing in THINGS if thing["address"] == address) for address in addresses)
        pairs.append(
            f'<a class="pair" href="{open_together(addresses)}">'
            f'<span class="pair-icons" aria-hidden="true">{place_icon(first["icon"], "./")}{place_icon(second["icon"], "./")}</span>'
            f'<span><span>{escape(NAV_LABELS[first["address"]][0])}</span> <span aria-hidden="true">+</span> '
            f'<span>{escape(NAV_LABELS[second["address"]][0])}</span></span></a>')
    page = page.replace("<!-- Tags -->", chips).replace("<!-- Things -->", wall).replace("<!-- Pairs -->", "\n".join(pairs))
    for thing in STAR_THINGS:
        star = f'{thing_attributes(thing)}>{place_icon(thing["icon"], "./")}'
        page = page.replace(f'data-star-thing="{thing["address"]}">', star)
    return page


def this_page_tab(name, prefix):
    """A page that people opened on its own shows itself as the one open thing."""
    if name == "index.html":
        return ""
    icon = place_icon(thing_for(name)["icon"], prefix)
    return (f'<div class="space-tab" data-shown><a class="space-tab-name" href="{prefix}{route(name)}" aria-current="page">'
            f'{icon}<span>{escape(PUBLIC_PAGES[name][0])}</span></a></div>')


def space_bar(name, prefix):
    home_current = ' aria-current="page"' if name == "index.html" else ""
    view_hidden = " hidden" if name == "index.html" else ""
    return f'''<div class="workspace-bar">
      <a class="space-home" id="space-home" href="{prefix}"{home_current}><span class="brand-mark" aria-hidden="true"></span><span>Home</span></a>
      <div class="space-tabs" id="space-tabs" role="group" aria-label="Open things">{this_page_tab(name, prefix)}</div>
      <div class="workspace-bar-right">
        <button type="button" class="workspace-control space-open" id="workspace-jump" aria-haspopup="dialog" aria-keyshortcuts="Meta+K Control+K" hidden><span aria-hidden="true">＋</span><span class="space-open-words">Open something</span></button>
        <div class="space-view" id="space-view" role="group" aria-label="View"{view_hidden}>
          <button type="button" class="workspace-control" data-view="one" aria-pressed="true"><span class="workspace-icon" data-icon="one" aria-hidden="true"></span><span>One thing</span></button>
          <button type="button" class="workspace-control" data-view="beside" aria-pressed="false"><span class="workspace-icon" data-icon="beside" aria-hidden="true"></span><span>Side by side</span></button>
        </div>
        <button type="button" class="workspace-control workspace-tools-btn" id="workspace-topbar" aria-expanded="false" aria-controls="workspace-header" hidden><span class="workspace-icon" data-icon="topbar" aria-hidden="true"></span><span>Tools</span></button>
      </div>
    </div>
    <p class="space-notice" id="space-notice" role="status"></p>'''


def add_navigation(page, name, prefix):
    page = page.replace("<html ", f'<html data-area="{thing_for(name)["folder"]}" ', 1)
    apps_current = ' aria-current="page"' if name == "downloads.html" else ''
    tools = "\n        ".join((
        '<div class="workspace-tools-title"><strong>Tools</strong>'
        '<button type="button" id="workspace-tools-close" aria-label="Close tools">×</button></div>',
        '<div class="workspace-shortcuts">'
        '<button type="button" class="workspace-control" id="workspace-sections" aria-expanded="false" aria-controls="workspace-sidebar" hidden><span class="workspace-icon" data-icon="sections" aria-hidden="true"></span><span>Menu</span></button>'
        '<button type="button" class="workspace-control" id="workspace-look" aria-haspopup="dialog" hidden><span class="workspace-icon" data-icon="look" aria-hidden="true"></span><span>Appearance</span></button>'
        '<button type="button" class="workspace-control" id="workspace-focus" aria-pressed="false" hidden><span class="workspace-icon" data-icon="focus" aria-hidden="true"></span><span>Focus mode</span></button>'
        '<button type="button" class="workspace-control" id="workspace-party" aria-expanded="false" hidden><span class="workspace-icon" data-icon="party" aria-hidden="true"></span><span>Work together</span></button>'
        f'<button type="button" class="workspace-control" id="workspace-sound" aria-pressed="true" hidden>{place_icon("sound", prefix)}{place_icon("mute", prefix)}<span>Sound effects</span></button>'
        f'<button type="button" class="workspace-control" id="workspace-graphics" aria-haspopup="dialog" hidden>{place_icon("graphics", prefix)}<span>Graphics &amp; sound</span></button>'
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
            page = page[:opening.start()] + tools + page[end:]
            break
    header_class = "header site-header" if name == "task.html" else "site-header"
    page = page.replace(f'<header class="{header_class}">',
                        f'{space_bar(name, prefix)}\n<header class="{header_class}" id="workspace-header">', 1)
    menu_items = [thing_link(thing, prefix, "nav-link", ' aria-current="page"' if thing["address"] == name else "") for thing in THINGS]
    space_pages = sorted(PUBLIC_PAGES | ATLAS)
    rail = "\n".join((
        f'<aside class="playground-sidebar" id="workspace-sidebar" aria-label="Menu" data-pages="{" ".join(space_pages)}">',
        '<div class="mobile-sheet-handle" aria-hidden="true"></div>',
        '<div class="playground-sidebar-top">',
        f'<a class="sidebar-brand" href="{prefix}"><span class="brand-mark" aria-hidden="true"></span><span>Life in Play</span></a>',
        '<button type="button" class="sidebar-close-btn" id="workspace-sidebar-close" aria-label="Close menu">✕</button>',
        '</div>',
        '<div class="sidebar-presence" data-site-presence role="status"></div>',
        '<div class="sidebar-search-wrap"><input type="search" class="sidebar-search" id="workspace-search" placeholder="Search pages and tools…" aria-label="Search pages and tools" autocomplete="off"></div>',
        '<nav class="sidebar-nav" aria-label="All things">',
        *menu_items,
        '<p class="sidebar-empty" id="workspace-search-empty" hidden>Nothing found.</p>',
        '</nav></aside>',
        '<button type="button" class="workspace-shade" id="workspace-shade" aria-label="Close menu" tabindex="-1" hidden></button>',
    ))
    page = page.replace('</header>', '</header>\n' + rail, 1)
    focus_exit = '<button type="button" class="focus-exit-pill" id="workspace-focus-exit" hidden>Leave Focus</button>'
    page = page.replace('</body>', focus_exit + '\n</body>', 1)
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
    urls = "\n".join(f"  <url><loc>{PUBLIC_SITE}{route(name)}</loc></url>" for name in PUBLIC_PAGES | ATLAS)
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
    if name == "index.html":
        page = fill_home(page)
    experience = "home" if name == "index.html" else name.removesuffix(".html")
    page = page.replace('<html lang="en">', f'<html lang="en" data-vercel data-experience="{experience}">')
    if name == "community.html":
        page = page.replace("Spoken audio can be captioned in English for people in the call.",
                            "If you share captions, your browser may process your speech while your microphone is on.")
    return add_navigation(add_metadata(page, name), name, "./")


def build():
    destination = ROOT / "dist"
    if destination.exists():
        shutil.rmtree(destination)
    destination.mkdir()
    # The atlas has its own full-screen controls and a link back to the town square.
    shutil.copy2(ROOT / "site" / "atlas" / "atlas.html", destination / "atlas.html")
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
    # The words for every page, and the words that World Atlas and the AI Guide keep for themselves. Captions come from the CDN.
    for folder in ("i18n", "i18n/atlas", "i18n/ai"):
        (destination / folder).mkdir()
        for locale in (CDN_ASSETS / folder).glob("*.json"):
            shutil.copy2(locale, destination / folder)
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
