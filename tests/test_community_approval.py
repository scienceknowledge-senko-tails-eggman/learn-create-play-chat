import os
import pathlib
import sys
import time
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
        made_with = [make_commit("Add tool\n\nMade with Google Antigravity.")]
        self.assertEqual(detect_ai(make_pull(), made_with), "Google Antigravity")
        by_email = [make_commit("Tidy", email="81847+claude@users.noreply.github.com")]
        self.assertEqual(detect_ai(make_pull(), by_email), "Claude (Claude Code)")

    def test_finds_ai_credits_after_a_bullet_or_an_emoji(self):
        for body in ("- Made by: Claude Code", "🤖 Generated with [Claude Code](https://claude.com/claude-code)", "* **Made by:** Claude Code"):
            with self.subTest(body=body):
                self.assertEqual(detect_ai(make_pull(body=body), []), "Claude (Claude Code)")

    def test_a_steward_hold_stops_the_merge_until_it_ends(self):
        approved = {"finalOutcome": None, "ownerDecision": "backup", "rejections": 0,
                    "stewardHold": {"by": "@sam", "reason": "Ten votes in one minute"}}
        self.assertEqual(decide("Claude", approved, None), ("failure", "On hold by a steward: Ten votes in one minute"))
        self.assertEqual(decide("Claude", {**approved, "stewardHold": None}, None)[0], "success")

    def test_the_hint_in_the_template_does_not_count(self):
        template = (pathlib.Path(__file__).resolve().parents[1] / ".github/pull_request_template.md").read_text(encoding="utf-8")
        self.assertIn("Made by:", template)
        self.assertEqual(detect_ai(make_pull(body=template), []), "")
        self.assertEqual(detect_ai(make_pull(body=template.replace("Made by:", "Made by: Sam")), []), "")

    def test_huge_strange_text_is_read_quickly(self):
        started = time.perf_counter()
        for body in ("\n" * 65000, "<!--" * 16000, "- " * 32000):
            self.assertEqual(detect_ai(make_pull(body=body), []), "")
        self.assertLess(time.perf_counter() - started, 2)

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

    def test_community_approval_passes(self):
        community = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME + 60}
        self.assertEqual(decide("Claude", community, COMMIT_TIME)[0], "success")

    def test_old_owner_approvals_no_longer_pass(self):
        owner = {"ownerDecision": "approved", "ownerDecidedAt": COMMIT_TIME + 60}
        self.assertEqual(decide("Claude", owner, COMMIT_TIME)[0], "pending")

    def test_owner_backup_passes_only_without_community_rejections(self):
        backup = {"ownerDecision": "backup", "ownerDecidedAt": COMMIT_TIME + 60, "rejections": 0}
        self.assertEqual(decide("Claude", backup, COMMIT_TIME)[0], "success")
        rejected = {**backup, "rejections": 1}
        self.assertEqual(decide("Claude", rejected, COMMIT_TIME)[0], "pending")
        stale = {**backup, "ownerDecidedAt": COMMIT_TIME - 60}
        self.assertEqual(decide("Claude", stale, COMMIT_TIME)[0], "pending")
        self.assertEqual(decide("Claude", stale, COMMIT_TIME, same_changes=True)[0], "success")
        denied = {**backup, "finalOutcome": "denied"}
        self.assertEqual(decide("Claude", denied, COMMIT_TIME)[0], "failure")

    def test_new_commits_after_approval_need_a_new_approval(self):
        community = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME - 60}
        self.assertEqual(decide("Claude", community, COMMIT_TIME)[0], "pending")

    def test_an_old_date_on_a_new_commit_does_not_keep_the_approval(self):
        for approval in (
            {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME + 60},
            {"ownerDecision": "backup", "ownerDecidedAt": COMMIT_TIME + 60, "rejections": 0},
        ):
            with self.subTest(approval=approval):
                approval["approvedHeadSha"] = "approved"
                self.assertEqual(decide("Claude", approval, COMMIT_TIME, current_commit="sneaky")[0], "pending")
                self.assertEqual(decide("Claude", approval, COMMIT_TIME, current_commit="approved")[0], "success")
                only_main = decide("Claude", approval, COMMIT_TIME, same_changes=True, current_commit="sneaky")
                self.assertEqual(only_main[0], "success")

    def test_rejections_and_safety_pauses_fail(self):
        self.assertEqual(decide("Claude", {"finalOutcome": "denied"}, COMMIT_TIME)[0], "failure")
        paused = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME + 1,
                  "ownerDecision": "paused", "pauseReason": "Leaked key"}
        state, description = decide("Claude", paused, COMMIT_TIME)
        self.assertEqual(state, "failure")
        self.assertIn("Leaked key", description)


class SameChangesTest(unittest.TestCase):
    """Bringing main into an approved PR keeps the approval only if the PR's own changes match."""

    APPROVED = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME - 60, "approvedHeadSha": "approved"}
    PULL = {"number": 1, "head": {"sha": "current"}, "base": {"ref": "main"}}

    def compare_files(self, by_head):
        def fake_call(method, url, token=None, payload=None):
            head = url.rsplit("...", 1)[1]
            return {"files": by_head[head]}
        return mock.patch.object(community_approval, "call", fake_call)

    def test_decide_keeps_approval_only_when_changes_match(self):
        self.assertEqual(decide("Claude", self.APPROVED, COMMIT_TIME, same_changes=True)[0], "success")
        self.assertEqual(decide("Claude", self.APPROVED, COMMIT_TIME, same_changes=False)[0], "pending")
        community = {"finalOutcome": "approved", "finalizedAt": COMMIT_TIME - 60}
        self.assertEqual(decide("Claude", community, COMMIT_TIME, same_changes=True)[0], "success")

    def test_only_main_brought_in_keeps_the_approval(self):
        files = [{"filename": "README.md", "status": "modified", "sha": "blob-1"}]
        with self.compare_files({"approved": files, "current": list(files)}):
            self.assertTrue(community_approval.has_same_changes("o/r", "t", self.PULL, self.APPROVED))

    def test_any_changed_file_content_needs_a_new_approval(self):
        before = [{"filename": "README.md", "status": "modified", "sha": "blob-1"}]
        edited = [{"filename": "README.md", "status": "modified", "sha": "blob-2"}]
        added = before + [{"filename": "extra.js", "status": "added", "sha": "blob-3"}]
        for after in (edited, added, []):
            with self.subTest(after=after), self.compare_files({"approved": before, "current": after}):
                self.assertFalse(community_approval.has_same_changes("o/r", "t", self.PULL, self.APPROVED))

    def test_unknown_or_too_big_changes_need_a_new_approval(self):
        self.assertFalse(community_approval.has_same_changes("o/r", "t", self.PULL, {"ownerDecision": "approved"}))
        huge = [{"filename": str(index), "status": "added", "sha": "x"} for index in range(300)]
        with self.compare_files({"approved": huge, "current": huge}):
            self.assertFalse(community_approval.has_same_changes("o/r", "t", self.PULL, self.APPROVED))
        error = community_approval.urllib.error.URLError("down")
        with mock.patch.object(community_approval, "call", side_effect=error):
            self.assertFalse(community_approval.has_same_changes("o/r", "t", self.PULL, self.APPROVED))


class MergedPullTest(unittest.TestCase):
    def run_main(self, arguments, pull):
        calls = []

        def fake_call(method, url, token=None, payload=None):
            calls.append((method, url, payload))
            if url.endswith("/commits?per_page=100&page=1"):
                return [make_commit("Fix\n\nCo-Authored-By: Claude <noreply@anthropic.com>")]
            if "/pulls/" in url:
                return pull
            if "state=open" in url:
                return []
            return {"proposals": [{"githubKind": "pr", "githubNumber": 1, "finalOutcome": "approved",
                                   "finalizedAt": COMMIT_TIME + 60}]}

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

    def test_one_failing_pull_does_not_stop_the_others(self):
        pulls = [{**make_pull(), "number": number, "state": "open", "head": {"sha": f"head-{number}"}} for number in (1, 2)]
        statuses = []

        def fake_call(method, url, token=None, payload=None):
            if "/pulls/1/commits" in url:
                raise community_approval.urllib.error.URLError("down")
            if method == "POST":
                statuses.append(url)
            if "state=open" in url:
                return pulls
            return {"proposals": []} if "/api/governance" in url else []

        environment = {"GITHUB_TOKEN": "test", "GITHUB_REPOSITORY": "owner/repo"}
        with mock.patch.object(community_approval, "call", fake_call), mock.patch.dict(os.environ, environment), \
                mock.patch.object(sys, "argv", ["community_approval.py"]), mock.patch("builtins.print"):
            self.assertEqual(community_approval.main(), 1)
        self.assertEqual([url.rsplit("/", 1)[1] for url in statuses], ["head-2"])

    def test_long_lists_are_read_to_the_end(self):
        pages = {1: list(range(100)), 2: [100]}
        with mock.patch.object(community_approval, "call", lambda method, url, token: pages[int(url.rsplit("=", 1)[1])]):
            self.assertEqual(community_approval.call_every_page("https://example.org/list?state=open", "t"), list(range(101)))


if __name__ == "__main__":
    unittest.main()
