"""The branch cleanup workflow must never delete main or pillar branches, or run PR code."""
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
WORKFLOW = (ROOT / ".github/workflows/branch-cleanup.yml").read_text(encoding="utf-8")


class BranchCleanupTest(unittest.TestCase):
    def test_only_closed_unmerged_branches_from_this_repo(self):
        self.assertIn("types: [closed]", WORKFLOW)
        self.assertIn("github.event.pull_request.merged == false", WORKFLOW)
        self.assertIn("head.repo.full_name == github.repository", WORKFLOW)

    def test_main_and_pillar_branches_are_never_deleted(self):
        self.assertIn("github.event.pull_request.head.ref != 'main'", WORKFLOW)
        self.assertIn("!startsWith(github.event.pull_request.head.ref, 'pillar/')", WORKFLOW)

    def test_never_runs_code_from_the_pull_request(self):
        self.assertNotIn("actions/checkout", WORKFLOW)
        self.assertNotIn("pull_request_target", WORKFLOW)
        # The branch name reaches the shell only through an environment variable.
        run_block = WORKFLOW.split("run: |", 1)[1]
        self.assertNotIn("${{", run_block)


if __name__ == "__main__":
    unittest.main()
