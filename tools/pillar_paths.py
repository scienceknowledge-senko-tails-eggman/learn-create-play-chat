"""
Tools — Where files live
What it does: Finds the source file for each page of the built site, across the pillar folders.
Branch: main
Connects to: ./build_hosted_assets.py, community/server.py
"""
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]
PILLARS_ROOT = ROOT / "pillars"
CDN_ASSETS = ROOT / "prototype"

# Search order when resolving a built web file from the modular pillar folders.
SOURCE_DIRS = (
    PILLARS_ROOT / "home",
    PILLARS_ROOT / "learn",
    PILLARS_ROOT / "create",
    PILLARS_ROOT / "play",
    PILLARS_ROOT / "chat",
    PILLARS_ROOT / "shared",
    CDN_ASSETS,
)

TOP_LEVEL_EXTENSIONS = (".css", ".js", ".mjs", ".json", ".ico", ".png", ".webp", ".webmanifest", ".svg", ".woff2")
EXTRA_TOP_LEVEL_FILES = ("install-cli.sh", "install-cli.ps1")


def find_source_file(relative_path):
    """Return the first matching Path for a web asset across all pillars."""
    clean = str(relative_path).lstrip("/")
    for folder in SOURCE_DIRS:
        candidate = folder / clean
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"Could not find pillar asset: {relative_path}")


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
    """Merge Play games, Create Godot wrapper, and CDN Godot editor binaries cleanly."""
    games_dest = destination / "games"
    games_dest.mkdir(parents=True, exist_ok=True)
    play_games = PILLARS_ROOT / "play" / "games"
    if play_games.exists():
        shutil.copytree(play_games, games_dest, dirs_exist_ok=True, ignore=ignore)
    if include_godot:
        create_godot = PILLARS_ROOT / "create" / "games" / "godot"
        if create_godot.exists():
            shutil.copytree(create_godot, games_dest / "godot", dirs_exist_ok=True, ignore=ignore)
        cdn_godot_editor = CDN_ASSETS / "games" / "godot" / "editor"
        if cdn_godot_editor.exists():
            shutil.copytree(cdn_godot_editor, games_dest / "godot" / "editor", dirs_exist_ok=True, ignore=ignore)
