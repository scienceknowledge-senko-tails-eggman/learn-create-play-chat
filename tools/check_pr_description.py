"""
Tools — PR description check
What it does: Fails the Regression tests when a PR description skips the PR template,
              so every human and AI says which folder it changed and that it followed AGENTS.md.
Branch: main
Connects to: community/plain_words.py, .github/pull_request_template.md, .github/workflows/tests.yml, AGENTS.md section 6
"""
import os
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "community"))

from plain_words import HEADING, LANGUAGES, read_plain_words  # noqa: E402

FOLDER_HEADING = "## Which folder does this change?"
GUIDELINES_HEADING = "## Guidelines followed"
# A ticked Markdown checkbox, like "- [x] Home".
TICKED_BOX = re.compile(r"^[ \t]*[-*] \[[xX]\] ", re.MULTILINE)
READ_AGENTS_ITEM = re.compile(r"^[ \t]*[-*] \[[xX]\] Read `AGENTS\.md`", re.MULTILINE)


def section(description, heading):
    """Text under a heading, up to the next heading. None when the heading is missing."""
    start = description.find(heading)
    if start == -1:
        return None
    rest = description[start + len(heading):]
    next_heading = re.search(r"^## ", rest, re.MULTILINE)
    return rest[: next_heading.start()] if next_heading else rest


def problems_with(description):
    description = description or ""
    found = []
    folders = section(description, FOLDER_HEADING)
    if folders is None:
        found.append(f'Add the "{FOLDER_HEADING}" section from the PR template.')
    elif not TICKED_BOX.search(folders):
        found.append("Tick at least one folder, like - [x] Home.")
    guidelines = section(description, GUIDELINES_HEADING)
    if guidelines is None:
        found.append(f'Add the "{GUIDELINES_HEADING}" section from the PR template.')
    elif not READ_AGENTS_ITEM.search(guidelines):
        found.append("Read AGENTS.md, then tick - [x] Read `AGENTS.md` ...")
    written = read_plain_words(description)
    missing = [language for language in LANGUAGES if language not in written]
    # People may leave this part empty. Half of it would leave some readers out.
    if written and missing:
        found.append(f'"{HEADING}" needs a title | text in: {", ".join(missing)}.')
    return found


if __name__ == "__main__":
    problems = problems_with(os.environ.get("PR_BODY"))
    for problem in problems:
        print(f"PR description: {problem}")
    if problems:
        print("Fill in .github/pull_request_template.md, then edit the PR description. This check runs again by itself.")
    sys.exit(1 if problems else 0)
