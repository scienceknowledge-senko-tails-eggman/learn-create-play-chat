"""Every PR description says which folder it changed and that AGENTS.md was followed."""
import pathlib
import sys
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import check_pr_description as check  # noqa: E402

TEMPLATE = (ROOT / ".github/pull_request_template.md").read_text(encoding="utf-8")


def filled_in(template):
    return (template.replace("- [ ] Home", "- [x] Home")
            .replace("- [ ] Read `AGENTS.md`", "- [x] Read `AGENTS.md`"))


class PullRequestDescriptionTests(unittest.TestCase):
    def test_filled_in_template_passes(self):
        self.assertEqual(check.problems_with(filled_in(TEMPLATE)), [])

    def test_untouched_template_fails(self):
        problems = check.problems_with(TEMPLATE)
        self.assertEqual(len(problems), 2)

    def test_short_description_without_the_template_fails(self):
        self.assertEqual(len(check.problems_with("Fixed the layout. All tests passed.")), 2)
        self.assertEqual(len(check.problems_with(None)), 2)

    def test_plain_words_come_in_every_language_or_not_at_all(self):
        everyone = TEMPLATE
        for language in check.LANGUAGES:
            everyone = everyone.replace(f"- {language}:\n", f"- {language}: Title | Easy words.\n")
        self.assertEqual(check.problems_with(filled_in(everyone)), [])
        half = filled_in(everyone).replace("- hi: Title | Easy words.", "- hi: Title").replace("- zh: Title | Easy words.", "- zh:")
        self.assertEqual(check.problems_with(half), ['"## In plain words" needs a title | text in: hi, zh.'])

    def test_ticking_a_box_in_the_wrong_section_does_not_count(self):
        description = TEMPLATE.replace("- [ ] Read `AGENTS.md`", "- [x] Read `AGENTS.md`").replace(
            "- [ ] Verified locally", "- [x] Verified locally")
        self.assertEqual(check.problems_with(description), ["Tick at least one folder, like - [x] Home."])

    def test_a_huge_empty_description_is_read_quickly(self):
        started = time.perf_counter()
        check.problems_with(f"{check.FOLDER_HEADING}{chr(10) * 60000}{check.GUIDELINES_HEADING}{chr(10) * 60000}")
        self.assertLess(time.perf_counter() - started, 2)

    def test_workflow_runs_the_check_without_pasting_the_description_into_a_script(self):
        workflow = (ROOT / ".github/workflows/tests.yml").read_text(encoding="utf-8")
        self.assertIn("python3 tools/check_pr_description.py", workflow)
        self.assertIn("PR_BODY: ${{ github.event.pull_request.body }}", workflow)
        self.assertIn("edited", workflow)
        step = workflow.split("Check the PR description", 1)[1]
        self.assertNotIn("${{", step.split("run:", 1)[1])


if __name__ == "__main__":
    unittest.main()
