import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class AiGuardrailTests(unittest.TestCase):
    def test_every_ai_entry_file_names_the_approval_rule(self):
        manifest = json.loads((ROOT / "pillars/pillars.json").read_text(encoding="utf-8"))
        for rel_path in manifest["aiEntryFiles"]:
            text = (ROOT / rel_path).read_text(encoding="utf-8")
            if rel_path == ".aider.conf.yml":
                self.assertIn("AGENTS.md", text, "Aider must load AGENTS.md, which holds the rule.")
                continue
            with self.subTest(file=rel_path):
                self.assertIn("Community approval", text)

    def test_approval_workflow_never_runs_pull_request_code(self):
        workflow = (ROOT / ".github/workflows/community-approval.yml").read_text(encoding="utf-8")
        self.assertIn("pull_request_target", workflow)
        self.assertIn("ref: ${{ github.event.repository.default_branch }}", workflow)
        self.assertNotIn("github.event.pull_request.head", workflow)


if __name__ == "__main__":
    unittest.main()
