import os
import pathlib
import sys
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))

import community_approval  # noqa: E402
from community_approval import decide, detect_ai  # noqa: E402


def make_commit(message, email="dev@example.com", login="someone"):
    return {"commit": {"message": message, "author": {"name": "Dev", "email": email},
                       "committer": {"name": "Dev", "email": email, "date": "2026-12-16T10:00:00Z"}},
            "author": {"login": login}, "committer": {"login": login}}


def make_pull(body="", title="Change", login="person", labels=()):
    return {"number": 1, "title": title, "body": body, "user": {"login": login},
            "labels": [{"name": name} for name in labels]}


COMMIT_TIME = 1797415200.0  # 2026-12-16T10:00:00Z


class DetectAiTest(unittest.TestCase):
    def test_finds_ai_from_commit_trailer(self):
        commits = [make_commit("Fix\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>")]
        self.assertEqual(detect_ai(make_pull(), commits), "Claude (Claude Code)")

    def test_finds_ai_from_pr_body_credit_and_author_email(self):
        body = "Done.\n\nGenerated with [Claude Code](https://claude.com/claude-code)"
        self.assertEqual(detect_ai(make_pull(body=body), [make_commit("Fix")]), "Claude (Claude Code)")
        made_with = [make_commit("Add tool\n\nMade with Google Antigravity (Gemini).")]
        self.assertEqual(detect_ai(make_pull(), made_with), "Google Antigravity (Gemini)")
        by_email = [make_commit("Tidy", email="81847+claude@users.noreply.github.com")]
        self.assertEqual(detect_ai(make_pull(), by_email), "Claude (Claude Code)")

    def test_finds_ai_bot_authors_and_labels(self):
        self.assertTrue(detect_ai(make_pull(login="Copilot"), []))
        self.assertTrue(detect_ai(make_pull(labels=["ai-made"]), []))

    def test_ordinary_words_do_not_count(self):
        pull = make_pull(title="Fix cursor position in the Gemini lesson", body="Moves the text cursor.")
        commits = [make_commit("Fix cursor position"), make_commit("Bump x", login="dependabot[bot]")]
        self.assertEqual(detect_ai(pull, commits), "")


class DecideTest(unittest.TestCase):
    def test_human_changes_pass(self):
        self.assertEqual(decide("", None, COMMIT_TIME)[0], "success")

    def test_ai_change_waits_for_a_vote(self):
        self.assertEqual(decide("Claude", None, COMMIT_TIME)[0], "pending")
        self.assertEqual(decide("Claude", {"ownerDecision": None}, COMMIT_TIME)[0], "pending")

    def test_owner_or_community_approval_passes(self):
        owner = {"ownerDecision": "approved", "ownerDecidedAt": COMMIT_TIME + 60}
        community = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME + 60}
        self.assertEqual(decide("Claude", owner, COMMIT_TIME)[0], "success")
        self.assertEqual(decide("Claude", community, COMMIT_TIME)[0], "success")

    def test_new_commits_after_approval_need_a_new_approval(self):
        owner = {"ownerDecision": "approved", "ownerDecidedAt": COMMIT_TIME - 60}
        self.assertEqual(decide("Claude", owner, COMMIT_TIME)[0], "pending")

    def test_rejections_fail_and_community_beats_owner(self):
        self.assertEqual(decide("Claude", {"ownerDecision": "denied"}, COMMIT_TIME)[0], "failure")
        self.assertEqual(decide("Claude", {"finalOutcome": "denied", "ownerDecision": "approved"}, COMMIT_TIME)[0], "failure")
        overruled = {"finalOutcome": "approved", "ownerDecision": "denied", "finalizedAt": COMMIT_TIME + 1}
        self.assertEqual(decide("Claude", overruled, COMMIT_TIME)[0], "success")


class MergedPullTest(unittest.TestCase):
    def run_main(self, arguments, pull):
        calls = []

        def fake_call(method, url, token=None, payload=None):
            calls.append((method, url, payload))
            if url.endswith("/commits?per_page=100"):
                return [make_commit("Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>")]
            if "/pulls/" in url:
                return pull
            if "state=open" in url:
                return []
            return {"proposals": [{"githubKind": "pr", "githubNumber": 1, "ownerDecision": "approved",
                                   "ownerDecidedAt": COMMIT_TIME + 60}]}

        environment = {"GITHUB_TOKEN": "test", "GITHUB_REPOSITORY": "owner/repo"}
        with mock.patch.object(community_approval, "call", fake_call), \
                mock.patch.dict(os.environ, environment), \
                mock.patch.object(sys, "argv", ["community_approval.py", *arguments]), \
                mock.patch("builtins.print"):
            community_approval.main()
        return [payload for method, url, payload in calls if method == "POST"]

    def test_named_merged_pull_gets_its_status_updated(self):
        merged = {**make_pull(), "state": "closed", "head": {"sha": "abc"}}
        statuses = self.run_main(["--pull", "1"], merged)
        self.assertEqual([status["state"] for status in statuses], ["success"])

    def test_schedule_only_checks_open_pulls(self):
        self.assertEqual(self.run_main([], {}), [])


if __name__ == "__main__":
    unittest.main()
