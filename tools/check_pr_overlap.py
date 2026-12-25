"""
Tools — Update a PR or open a separate one
What it does: Compares your changes with every open PR and says which choice makes sense,
              so nobody opens the same PR twice and no vote is lost by accident.
Branch: main
Connects to: tools/community_approval.py, .github/workflows/tests.yml, AGENTS.md section 6

Before you open a PR:  python3 tools/check_pr_overlap.py
On GitHub, for one PR: python3 tools/check_pr_overlap.py --pull 12
"""
import argparse
import collections
import os
import pathlib
import re
import subprocess
import sys
import urllib.error

from community_approval import API, call_every_page, load_proposals

ROOT = pathlib.Path(__file__).resolve().parents[1]
REPOSITORY = "scienceknowledge-senko-tails-eggman/learn-create-play-chat"
SITE = "https://learn-create-play-chat.vercel.app"

# Many unrelated changes add a line to these files, so sharing only these says nothing.
OFTEN_SHARED = re.compile(r"prototype/i18n/|package(-lock)?\.json$|pillars/pillars\.json$|tests/")
# These files decide how changes get approved. People should see such a change on its own.
APPROVAL_FILES = {
    ".github/workflows/community-approval.yml", "tools/community_approval.py", "community/governance.py",
    "tools/check_names.py", "tools/check_guides.py", "tools/check_pr_description.py",
}
# Words that say nothing about the topic of a PR.
COMMON_WORDS = {"about", "after", "before", "code", "find", "from", "into", "make", "more", "that", "them", "this", "when", "with"}
# Titles that share at least this part of their words are probably about the same thing.
SIMILAR_TITLE = 0.5
SHOWN_FILES = 5

# files: {file name: content id}. A deleted file has an empty id.
Change = collections.namedtuple("Change", "title branch files")
# state: "open", "voting" (someone voted) or "approved".
OpenPull = collections.namedtuple("OpenPull", "number title branch files state")
Advice = collections.namedtuple("Advice", "choice number reason")


def title_words(title):
    # Whole words with four or more letters.
    return set(re.findall(r"[^\W\d_]{4,}", title.casefold())) - COMMON_WORDS


def titles_match(first, second):
    first_words, second_words = title_words(first), title_words(second)
    if min(len(first_words), len(second_words)) < 2:
        return False
    return len(first_words & second_words) / len(first_words | second_words) >= SIMILAR_TITLE


def compare_with(change, pull):
    """Say what to do about one open PR: duplicate, wait, update, look or separate."""
    if change.files and change.files == pull.files:
        return Advice("duplicate", pull.number, "It already holds exactly the same changes.")
    shared = sorted(name for name in change.files.keys() & pull.files.keys() if not OFTEN_SHARED.search(name))
    if not shared:
        if titles_match(change.title, pull.title):
            return Advice("look", pull.number, "The titles are alike, but the files differ. Read it first. If the goal is the same, update it.")
        return Advice("separate", pull.number, "It changes other files, so both can wait for votes side by side.")
    names = ", ".join(shared[:SHOWN_FILES]) + (" and more" if len(shared) > SHOWN_FILES else "")
    if pull.state == "approved":
        return Advice("wait", pull.number, f"It is approved, and a new commit would start the approvals again. Let it merge, then open a separate PR. Both change {names}.")
    if pull.state == "voting":
        return Advice("wait", pull.number, f"People already voted on it, and a new commit starts the approvals again. Fix a problem there, but put new ideas in a separate PR after it merges. Both change {names}.")
    return Advice("update", pull.number, f"Nobody voted yet, and both change {names}. Add your commits there if the goal is the same. If it is not your PR, leave a comment there.")


def advise(change, pulls):
    """Advice about these other open PRs, with the most important one first."""
    order = ("duplicate", "wait", "update", "look", "separate")
    advice = [compare_with(change, pull) for pull in pulls]
    return sorted(advice, key=lambda item: (order.index(item.choice), item.number))


def should_split(files):
    """True when approval files and other code change together. Their tests and guides may come along."""
    if not APPROVAL_FILES & files.keys():
        return False
    others = [name for name in files.keys() - APPROVAL_FILES if not OFTEN_SHARED.search(name)]
    return any(name.startswith("pillars/") and not name.endswith(".md") for name in others)


def vote_state(proposal):
    if not proposal:
        return "open"
    backup = proposal.get("ownerDecision") == "backup" and not proposal.get("rejections")
    if proposal.get("finalOutcome") == "approved" or backup:
        return "approved"
    return "voting" if proposal.get("approvals") or proposal.get("rejections") else "open"


def read_open_pulls(repository, token, site):
    proposals = load_proposals(site)
    if proposals is None:
        print("Votes could not be read, so look in the Town Square whether people voted already.")
    pulls = []
    for pull in call_every_page(f"{API}/repos/{repository}/pulls?state=open", token):
        files = call_every_page(f"{API}/repos/{repository}/pulls/{pull['number']}/files", token)
        contents = {item["filename"]: "" if item["status"] == "removed" else item["sha"] for item in files}
        state = vote_state((proposals or {}).get(pull["number"]))
        # A copy of the project (a fork) can use the same branch name for something else.
        from_here = (pull["head"].get("repo") or {}).get("full_name") == repository
        pulls.append(OpenPull(pull["number"], pull["title"], pull["head"]["ref"] if from_here else "", contents, state))
    return pulls


def git(*arguments):
    return subprocess.run(["git", *arguments], cwd=ROOT, capture_output=True, text=True, check=True).stdout.strip()


def read_local_change():
    """Everything that differs from main here, also files that are not committed yet."""
    start = git("merge-base", "origin/main", "HEAD")
    names = set(git("diff", "--name-only", start).splitlines())
    names.update(git("ls-files", "--others", "--exclude-standard").splitlines())
    files = {name: git("hash-object", "--", name) if (ROOT / name).is_file() else "" for name in names}
    has_commits = git("rev-list", "--count", f"{start}..HEAD") != "0"
    title = git("log", "-1", "--format=%s") if has_commits else ""
    return Change(title, git("branch", "--show-current"), files)


def show(advice, files, on_github):
    """Print the advice. GitHub shows lines that start with ::warning:: on the PR."""
    important = [item for item in advice if item.choice != "separate"]
    lines = [f"{item.choice.upper()} · PR #{item.number}: {item.reason}" for item in important]
    if should_split(files):
        lines.append("SPLIT · This changes approval files and site code together. Put the approval files in their own PR.")
    if not lines:
        lines.append(f"SEPARATE · None of the {len(advice)} other open PRs does the same work. A separate PR is fine.")
        on_github = False
    for line in lines:
        print(f"::warning::{line}" if on_github else line)


def main():
    parser = argparse.ArgumentParser(description="Say whether to update an open PR or to open a separate one.")
    parser.add_argument("--pull", type=int, help="check this open PR instead of the files on this computer")
    options = parser.parse_args()
    repository = os.environ.get("GITHUB_REPOSITORY") or REPOSITORY
    site = os.environ.get("SITE_URL") or SITE
    try:
        pulls = read_open_pulls(repository, os.environ.get("GITHUB_TOKEN"), site)
    except (urllib.error.URLError, TimeoutError, ValueError) as error:
        print(f"GitHub could not be read, so look at the open PRs yourself: {error}")
        return 0
    if options.pull:
        own = change = next((pull for pull in pulls if pull.number == options.pull), None)
        if not change:
            print(f"PR #{options.pull} is not open.")
            return 0
    else:
        change = read_local_change()
        own = next((pull for pull in pulls if pull.branch and pull.branch == change.branch), None)
        if own:
            note = {"open": "Nobody voted yet, so you can push.", "voting": "People already voted. A push starts the approvals again.",
                    "approved": "It is approved. A push starts the approvals again."}[own.state]
            print(f"THIS BRANCH · It already has PR #{own.number}. {note}")
    if not change.files:
        print("NOTHING NEW · main already holds all of these changes, so no PR is needed.")
        return 0
    advice = advise(change, [pull for pull in pulls if pull is not own])
    show(advice, change.files, bool(options.pull))
    # Only the newer copy fails, so the first PR is never blocked by a later one.
    return 1 if any(item.choice == "duplicate" and (not options.pull or item.number < options.pull) for item in advice) else 0


if __name__ == "__main__":
    sys.exit(main())
