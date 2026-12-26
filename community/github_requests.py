"""
Home — Requests to GitHub
What it does: Sends requests to GitHub, also when the project got a new name there.
Branch: main
Connects to: governance.py, feedback.py
"""
from urllib.request import HTTPRedirectHandler, Request, build_opener

DEFAULT_REPOSITORY = "scienceknowledge-senko-tails-eggman/Life-in-Play"
GITHUB_API = "https://api.github.com/"
# GitHub answers with these when a project moved: "send the same thing to the new address".
MOVED = (307, 308)


class FollowMovedProject(HTTPRedirectHandler):
    """Python follows a move only when reading. Votes and feedback also send things, so this resends them."""

    def redirect_request(self, request, response, code, message, headers, new_address):
        # The request holds the site's secret GitHub key, so it may only go to GitHub.
        if not new_address.startswith(GITHUB_API):
            return None
        if code in MOVED:
            return Request(new_address, data=request.data, headers=request.headers, method=request.get_method())
        return super().redirect_request(request, response, code, message, headers, new_address)


opener = build_opener(FollowMovedProject)


def open_github(request, timeout):
    return opener.open(request, timeout=timeout)
