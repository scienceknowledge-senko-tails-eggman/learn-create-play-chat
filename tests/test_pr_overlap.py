"""The PR helper says when to update an open PR and when to open a separate one (AGENTS.md section 6)."""
import contextlib
import io
import pathlib
import sys
import unittest
from unittest import mock

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import check_pr_overlap as overlap  # noqa: E402
from check_pr_overlap import Change, OpenPull  # noqa: E402

CHESS = {"pillars/play/games/chess.js": "1", "tests/chess.test.mjs": "2"}


def choices(change, *pulls):
    return [(item.choice, item.number) for item in overlap.advise(change, pulls)]


class PullOverlapTests(unittest.TestCase):
    def test_the_same_files_mean_update_wait_or_duplicate(self):
        mine = Change("Add chess clocks", "mine", {**CHESS, "pillars/play/games/chess.js": "9"})
        for state, expected in (("open", "update"), ("voting", "wait"), ("approved", "wait")):
            with self.subTest(state=state):
                self.assertEqual(choices(mine, OpenPull(5, "Chess", "other", CHESS, state)), [(expected, 5)])
        copy = Change("Another name", "copy", dict(CHESS))
        self.assertEqual(choices(copy, OpenPull(5, "Chess", "other", CHESS, "approved")), [("duplicate", 5)])

    def test_other_files_mean_a_separate_pull_request(self):
        mine = Change("Translate the lesson list", "mine", {"pillars/learn/lessons.js": "1", "prototype/i18n/es.json": "2"})
        other = OpenPull(5, "Chess", "other", {**CHESS, "prototype/i18n/es.json": "3"}, "open")
        self.assertEqual(choices(mine, other), [("separate", 5)])

    def test_alike_titles_with_other_files_ask_for_a_look(self):
        mine = Change("Faster chess computer moves", "mine", {"pillars/play/games/chess-ai.js": "1"})
        self.assertEqual(choices(mine, OpenPull(5, "Make chess computer moves faster", "other", CHESS, "open")), [("look", 5)])

    def test_the_most_important_advice_comes_first(self):
        mine = Change("Chess", "mine", dict(CHESS))
        others = [OpenPull(1, "Radio", "a", {"pillars/chat/radio.js": "1"}, "open"),
                  OpenPull(2, "Clock", "b", {**CHESS, "x.js": "1"}, "open"), OpenPull(3, "Chess", "c", CHESS, "open")]
        self.assertEqual(choices(mine, *others), [("duplicate", 3), ("update", 2), ("separate", 1)])

    def test_approval_files_are_kept_apart_from_site_code(self):
        approval = {"tools/community_approval.py": "1", "tests/test_community_approval.py": "2", "AGENTS.md": "3"}
        self.assertFalse(overlap.should_split(approval))
        self.assertTrue(overlap.should_split({**approval, **CHESS}))
        self.assertFalse(overlap.should_split(CHESS))

    def test_votes_say_how_careful_to_be(self):
        for proposal, state in (
            (None, "open"), ({"approvals": 0, "rejections": 0}, "open"), ({"approvals": 1}, "voting"),
            ({"finalOutcome": "approved", "approvals": 10}, "approved"), ({"ownerDecision": "backup"}, "approved"),
            ({"ownerDecision": "backup", "rejections": 1}, "voting"),
        ):
            with self.subTest(proposal=proposal):
                self.assertEqual(overlap.vote_state(proposal), state)

    def run_check(self, *arguments, pulls=(), change=None):
        with mock.patch.object(overlap, "read_open_pulls", return_value=list(pulls)), \
                mock.patch.object(overlap, "read_local_change", return_value=change), \
                mock.patch.object(sys, "argv", ["check_pr_overlap.py", *arguments]), \
                contextlib.redirect_stdout(io.StringIO()) as printed:
            return overlap.main(), printed.getvalue()

    def test_only_the_newer_copy_fails_on_github(self):
        pulls = [OpenPull(5, "Chess", "first", CHESS, "open"), OpenPull(8, "Chess", "second", dict(CHESS), "open")]
        self.assertEqual(self.run_check("--pull", "5", pulls=pulls)[0], 0)
        code, printed = self.run_check("--pull", "8", pulls=pulls)
        self.assertEqual(code, 1)
        self.assertIn("::warning::DUPLICATE · PR #5", printed)

    def test_a_branch_with_its_own_pull_request_is_not_compared_with_itself(self):
        own = OpenPull(5, "Chess", "mine", CHESS, "approved")
        code, printed = self.run_check(pulls=[own], change=Change("Chess", "mine", dict(CHESS)))
        self.assertEqual(code, 0)
        self.assertIn("already has PR #5. It is approved", printed)
        self.assertNotIn("DUPLICATE", printed)

    def test_nothing_new_needs_no_pull_request(self):
        self.assertIn("NOTHING NEW", self.run_check(change=Change("", "mine", {}))[1])

    def test_github_problems_never_block_a_pull_request(self):
        with mock.patch.object(overlap, "read_open_pulls", side_effect=overlap.urllib.error.URLError("down")), \
                mock.patch.object(sys, "argv", ["check_pr_overlap.py", "--pull", "5"]), mock.patch("builtins.print"):
            self.assertEqual(overlap.main(), 0)

    def test_the_approval_files_exist_and_the_workflow_runs_the_check(self):
        for name in overlap.APPROVAL_FILES:
            self.assertTrue((ROOT / name).is_file(), name)
        workflow = (ROOT / ".github/workflows/tests.yml").read_text(encoding="utf-8")
        self.assertIn('python3 tools/check_pr_overlap.py --pull "$PULL_NUMBER"', workflow)


if __name__ == "__main__":
    unittest.main()
