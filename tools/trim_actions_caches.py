"""
Tools — GitHub cache cleanup
What it does: Keeps the GitHub Actions cache (10 GB per repository) from filling up.
Branch: main
Connects to: .github/workflows/cache-trim.yml

It deletes:
1. caches made for pull requests that are no longer open, and
2. older copies of the same cache on a branch, keeping the newest few.

Run in GitHub Actions with GITHUB_TOKEN (needs `actions: write`) and GITHUB_REPOSITORY.
Pass --dry-run to only print what would be deleted.
"""
import argparse
import json
import os
import re
import sys
import urllib.request

API = "https://api.github.com"
PULL_REF = re.compile(r"^refs/pull/(\d+)/(?:merge|head)$")


def cache_family(key):
    """Name shared by every copy of one cache: the key without its last '-' part (usually a hash)."""
    return key.rsplit("-", 1)[0] if "-" in key else key


def pick_caches_to_delete(caches, open_pull_numbers, keep=2):
    """Return the caches to delete, oldest first. `caches` are GitHub API cache objects."""
    to_delete = []
    newest_first = sorted(caches, key=lambda cache: cache["last_accessed_at"], reverse=True)
    kept = {}
    for cache in newest_first:
        pull = PULL_REF.match(cache["ref"])
        if pull and int(pull.group(1)) not in open_pull_numbers:
            to_delete.append(cache)
            continue
        family = (cache["ref"], cache_family(cache["key"]))
        kept[family] = kept.get(family, 0) + 1
        if kept[family] > keep:
            to_delete.append(cache)
    return sorted(to_delete, key=lambda cache: cache["last_accessed_at"])


def call(method, path, token):
    request = urllib.request.Request(f"{API}{path}", method=method, headers={
        "Accept": "application/vnd.github+json",
        "Authorization": f"Bearer {token}",
        "User-Agent": "learn-create-play-chat-cache-trim",
        "X-GitHub-Api-Version": "2022-11-28",
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        body = response.read()
    return json.loads(body) if body else None


def list_all(path, field, token):
    items, page = [], 1
    while True:
        separator = "&" if "?" in path else "?"
        answer = call("GET", f"{path}{separator}per_page=100&page={page}", token)
        batch = answer[field] if field else answer
        items.extend(batch)
        if len(batch) < 100:
            return items
        page += 1


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--keep", type=int, default=2, help="copies of each cache to keep per branch")
    options = parser.parse_args()
    token = os.environ["GITHUB_TOKEN"]
    repository = os.environ["GITHUB_REPOSITORY"]

    caches = list_all(f"/repos/{repository}/actions/caches", "actions_caches", token)
    open_pulls = {pull["number"] for pull in list_all(f"/repos/{repository}/pulls?state=open", None, token)}
    to_delete = pick_caches_to_delete(caches, open_pulls, keep=options.keep)

    freed = sum(cache["size_in_bytes"] for cache in to_delete)
    total = sum(cache["size_in_bytes"] for cache in caches)
    for cache in to_delete:
        print(f"{'Would delete' if options.dry_run else 'Deleting'} {cache['ref']} {cache['key']} "
              f"({cache['size_in_bytes'] / 1e6:.0f} MB)")
        if not options.dry_run:
            call("DELETE", f"/repos/{repository}/actions/caches/{cache['id']}", token)
    print(f"{len(to_delete)} of {len(caches)} caches, {freed / 1e9:.2f} of {total / 1e9:.2f} GB"
          f"{' would be' if options.dry_run else ''} freed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
