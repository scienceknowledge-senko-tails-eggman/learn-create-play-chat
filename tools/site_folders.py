"""
Tools — Where files live
What it does: Finds the source file for each page of the built site, across the folders in site/.
Branch: main
Connects to: ./build_hosted_assets.py, community/server.py
"""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
SITE_ROOT = ROOT / "site"
CDN_ASSETS = ROOT / "prototype"

# Search order when resolving a built web file from the folders in site/.
SOURCE_DIRS = (
    SITE_ROOT / "home",
    SITE_ROOT / "atlas",
    SITE_ROOT / "explore",
    SITE_ROOT / "workshop",
    SITE_ROOT / "games",
    SITE_ROOT / "rooms",
    SITE_ROOT / "shared",
    CDN_ASSETS,
)

TOP_LEVEL_EXTENSIONS = (".css", ".js", ".mjs", ".json", ".ico", ".png", ".webp", ".webmanifest", ".svg", ".woff2")
EXTRA_TOP_LEVEL_FILES = ("install-cli.sh", "install-cli.ps1")


def find_source_file(relative_path):
    """Return the first matching Path for a web asset across all folders."""
    clean = str(relative_path).lstrip("/")
    for folder in SOURCE_DIRS:
        candidate = folder / clean
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"Could not find the site file: {relative_path}")


def list_top_level_assets():
    """Return a dict of {filename: Path} for every top-level static web asset."""
    assets = {}
    for folder in SOURCE_DIRS[:-1]:
        if not folder.exists():
            continue
        for entry in folder.iterdir():
            if not entry.is_file():
                continue
            if entry.suffix in TOP_LEVEL_EXTENSIONS or entry.name in EXTRA_TOP_LEVEL_FILES:
                assets[entry.name] = entry
    return assets


def copy_games_tree(destination, include_godot=True, ignore=None):
    """Put the games, the Godot page and the Godot editor files together in one games/ folder."""
    games_dest = destination / "games"
    games_dest.mkdir(parents=True, exist_ok=True)
    small_games = SITE_ROOT / "games" / "games"
    if small_games.exists():
        shutil.copytree(small_games, games_dest, dirs_exist_ok=True, ignore=ignore)
    if include_godot:
        godot_page = SITE_ROOT / "workshop" / "games" / "godot"
        if godot_page.exists():
            shutil.copytree(godot_page, games_dest / "godot", dirs_exist_ok=True, ignore=ignore)
        cdn_godot_editor = CDN_ASSETS / "games" / "godot" / "editor"
        if cdn_godot_editor.exists():
            shutil.copytree(cdn_godot_editor, games_dest / "godot" / "editor", dirs_exist_ok=True, ignore=ignore)
