"""Automated security, accessibility, performance, and documentation guardrails."""
from pathlib import Path
import re
import sqlite3
import unittest

import people
import practice
import server
import study

ROOT = Path(__file__).resolve().parents[1]


class SiteGuardrailTests(unittest.TestCase):
    def test_markdown_docs_have_no_broken_relative_links(self):
        docs = sorted(
            [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md"), *(ROOT / "pillars").glob("*/*.md")]
        )
        broken = []
        for path in docs:
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"\[[^\]]+\]\(([^)#]+)", text):
                href = match.group(1).strip()
                if href.startswith(("http://", "https://", "mailto:", "#")):
                    continue
                target = (path.parent / href).resolve()
                if not target.exists():
                    broken.append((str(path.relative_to(ROOT)), href))
        self.assertEqual(broken, [], f"Broken markdown links found: {broken}")

    def test_html_buttons_always_declare_type(self):
        missing = []
        for html in sorted((ROOT / "pillars").rglob("*.html")):
            text = html.read_text(encoding="utf-8")
            for tag in re.findall(r"<button\b[^>]*>", text):
                if "type=" not in tag:
                    missing.append((str(html.relative_to(ROOT)), tag))
        self.assertEqual(missing, [], f"Buttons missing explicit type=: {missing}")

    def test_external_target_blank_links_include_noopener(self):
        unsafe = []
        for path in sorted((ROOT / "pillars").rglob("*.html")):
            text = path.read_text(encoding="utf-8")
            for tag in re.findall(r"<a\b[^>]*target=\"_blank\"[^>]*>", text):
                if "noopener" not in tag:
                    unsafe.append((str(path.relative_to(ROOT)), tag))
        self.assertEqual(unsafe, [], f"External links missing noopener: {unsafe}")

    def test_no_translated_strings_interpolated_into_inner_html(self):
        risky = []
        for path in sorted((ROOT / "pillars").rglob("*.js")):
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"\.innerHTML\s*=\s*`([^`]*)`", text, flags=re.S):
                if "${t(" in match.group(1):
                    risky.append(str(path.relative_to(ROOT)))
        self.assertEqual(risky, [], f"Translated values interpolated into innerHTML: {risky}")

    def test_shared_app_launcher_enforces_security_headers_and_timing_safe_compare(self):
        source = (ROOT / "api" / "launch.mjs").read_text(encoding="utf-8")
        self.assertIn("X-Content-Type-Options", source)
        self.assertIn("nosniff", source)
        self.assertIn("Referrer-Policy", source)
        self.assertIn("timingSafeEqual", source)

    def test_database_schemas_create_hot_lookup_indexes(self):
        db = sqlite3.connect(":memory:")
        try:
            for script in (server.SCHEMA, people.SCHEMA, practice.SCHEMA, study.SCHEMA):
                db.executescript(script)
            indexes = {
                row[0]
                for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")
            }
            for required in (
                "connected_accounts_user",
                "members_user",
                "learning_players_user",
                "study_members_user",
                "presence_seen",
                "messages_room",
            ):
                self.assertIn(required, indexes)
        finally:
            db.close()

    def test_work_together_has_no_tdz_crash_and_lives_in_community_chat(self):
        activity = (ROOT / "deploy" / "vercel" / "activity.js").read_text(encoding="utf-8")
        get_decl = activity.find("const get =")
        first_get_call = re.search(r"(?<![.\w])get\(", activity).start()
        self.assertGreater(get_decl, 0)
        self.assertLess(get_decl, first_get_call, "const get must be declared before its first call")

        community_html = (ROOT / "pillars" / "chat" / "community.html").read_text(encoding="utf-8")
        self.assertIn('id="work-together"', community_html)
        self.assertIn("data-activity-launch", community_html)

        builder = (ROOT / "tools" / "build_hosted_assets.py").read_text(encoding="utf-8")
        self.assertNotIn('<details class="shell activity-panel" data-activity-launch>', builder)


if __name__ == "__main__":
    unittest.main()
