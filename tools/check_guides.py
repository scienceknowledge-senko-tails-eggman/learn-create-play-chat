"""
Tools — Guide check
What it does: Finds scripts without the short header from AGENTS.md section 7, and guides that point to files that are gone,
              so people and AI tools never follow an old map.
Branch: main
Connects to: tests/test_guides.py, AGENTS.md, docs/STYLE_GUIDE.md
"""
import functools
import json
import pathlib
import posixpath
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
# The site scripts are moving from pillars/ to site/, so both are checked.
SITE_FOLDERS = ("pillars", "site")
# Tests explain themselves with the test names, so they may leave the header out.
SCRIPT_FOLDERS = ("api", "community", "deploy", "native", *SITE_FOLDERS, "tools", "tests")
SCRIPT_ENDINGS = (".js", ".mjs", ".py")
HEADER_LINES = ("What it does:", "Branch:", "Connects to:")
# A header sits at the top of the file, before the code starts.
HEADER_LENGTH = 1200

# Files we did not write by hand.
OTHER_PEOPLES_FILES = {"pillars/play/games/chess-engine.js", "site/games/games/chess-engine.js"}

FILE_ENDING = r"\.(?:mjs|js|py|html|css|json|ya?ml|md|svg|sh)\b"
# A file name with an ending we know, like ./games/puzzles.js. Names with * in them are skipped.
FILE_NAME = re.compile(rf"(?<![\w*/.-])[\w./-]*\w{FILE_ENDING}(?!\*)")
# The "Connects to" part of a header stops at the end of the comment or at an empty line.
CONNECTS_TO = "Connects to:"
END_OF_PART = re.compile(r'\*/|"""|\n[^\S\n]*\n')
# A Markdown link to a file in this project: [words](path).
MARKDOWN_LINK = re.compile(r"\]\((?!https?:|mailto:|#)([^)#\s]+)")
# A file path with a folder, written in backticks: `tools/check_names.py`.
MARKDOWN_PATH = re.compile(rf"`((?:[\w.-]+/)+[\w.-]+{FILE_ENDING})`")


def connections_in(header):
    """The words after "Connects to:". Empty when that part never ends."""
    after = header.partition(CONNECTS_TO)[2]
    end = END_OF_PART.search(after)
    return after[:end.start()] if end else ""


def tracked_files(*patterns):
    """Files Git keeps, plus new ones not added yet. Built files are left out, because GitHub does not have them."""
    listed = subprocess.run(
        ["git", "ls-files", "--cached", "--others", "--exclude-standard", "--", *patterns], cwd=ROOT, capture_output=True, text=True, check=True
    ).stdout.splitlines()
    return [name for name in listed if (ROOT / name).is_file()]


def script_files():
    return [name for name in tracked_files(*SCRIPT_FOLDERS)
            if name.endswith(SCRIPT_ENDINGS) and name not in OTHER_PEOPLES_FILES]


def built_site_names():
    """The build puts every site folder at the top of the site, so ./api.js means the api.js in the shared folder."""
    names = {"activity-live.js", "computer-live.js", "voice-live.js", "terminal-install.json",
             "vendor/three.module.js", "vendor/fflate.mjs"}
    for name in tracked_files(*SITE_FOLDERS, "deploy/vercel"):
        inside_folder = name.split("/", 2)[2:]
        names.update(inside_folder)
    return names


@functools.cache
def project_paths():
    """Every file in the project, and every folder that holds one."""
    paths = set()
    for name in tracked_files():
        paths.add(name)
        paths.update(str(folder) for folder in pathlib.PurePosixPath(name).parents)
    return paths


def points_to_a_file(reference, written_in, site_names):
    if reference.startswith("dist/"):
        return True  # The build makes these files.
    beside = posixpath.normpath(posixpath.join(posixpath.dirname(written_in), reference))
    from_top = posixpath.normpath(reference.lstrip("/"))
    if beside in project_paths() or from_top in project_paths():
        return True
    # Leave out ./ and ../ at the start.
    return re.sub(r"^(?:\.{0,2}/)+", "", reference) in site_names


def script_problems():
    site_names = built_site_names()
    for name in script_files():
        header = (ROOT / name).read_text(encoding="utf-8")[:HEADER_LENGTH]
        missing = [line for line in HEADER_LINES if line not in header]
        if missing and name.startswith("tests/"):
            continue
        if missing:
            yield f"{name}: the header needs {', '.join(missing)}"
            continue
        for reference in FILE_NAME.findall(connections_in(header)):
            if not points_to_a_file(reference, name, site_names):
                yield f"{name}: the header points to {reference}, which does not exist"


def guide_problems():
    site_names = built_site_names()
    for name in tracked_files("*.md", "llms.txt", ".cursor", ".clinerules", ".windsurfrules"):
        guide = (ROOT / name).read_text(encoding="utf-8")
        for reference in MARKDOWN_LINK.findall(guide) + MARKDOWN_PATH.findall(guide):
            if not points_to_a_file(reference, name, site_names):
                yield f"{name}: points to {reference}, which does not exist"


def folder_problems():
    """Every page has one owner, so an AI tool always knows which guide to read."""
    has_new_folders = (ROOT / "site/folders.json").is_file()
    list_name, list_key = ("site/folders.json", "folders") if has_new_folders else ("pillars/pillars.json", "pillars")
    owners = json.loads((ROOT / list_name).read_text(encoding="utf-8"))[list_key]
    for owner in owners.values():
        folder = owner["folder"]
        for page in tracked_files(f"{folder}/*.html"):
            if page.removeprefix(folder + "/") not in owner["pages"]:
                yield f"{list_name}: add {page} to its folder"


def find_problems():
    return [*script_problems(), *guide_problems(), *folder_problems()]


if __name__ == "__main__":
    problems = find_problems()
    print("\n".join(problems))
    print(f"{len(problems)} guide problems", file=sys.stderr)
    sys.exit(1 if problems else 0)
