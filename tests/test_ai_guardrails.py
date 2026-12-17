import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class AiGuardrailTests(unittest.TestCase):
    def test_every_ai_entry_file_names_the_approval_rule(self):
        manifest = json.loads((ROOT / "pillars/pillars.json").read_text(encoding="utf-8"))
        for relative_path in manifest["aiEntryFiles"]:
            text = (ROOT / relative_path).read_text(encoding="utf-8")
            if relative_path == ".aider.conf.yml":
                self.assertIn("AGENTS.md", text, "Aider must load AGENTS.md, which holds the rule.")
                continue
            with self.subTest(file=relative_path):
                self.assertIn("Community approval", text)
                self.assertIn("check_pr_description", text)
                self.assertIn("one open pr at a time", text.lower())

    def test_approval_workflow_never_runs_pull_request_code(self):
        workflow = (ROOT / ".github/workflows/community-approval.yml").read_text(encoding="utf-8")
        pull_request_job = workflow[workflow.index("  request-check:"):workflow.index("  approval:")]
        self.assertIn("github.event_name == 'pull_request'", pull_request_job)
        self.assertNotIn("actions/checkout", pull_request_job)
        approval_job = workflow[workflow.index("  approval:"):]
        self.assertIn("github.event_name != 'pull_request'", approval_job)
        self.assertIn("github.ref_name == github.event.repository.default_branch", approval_job)
        self.assertNotIn("pull_request_target", workflow.split("on:", 1)[1])
        self.assertNotIn("github.event.pull_request.head", workflow)

if __name__ == "__main__":
    unittest.main()
