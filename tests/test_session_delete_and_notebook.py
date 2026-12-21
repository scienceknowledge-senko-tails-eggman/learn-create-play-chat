import json
import pathlib
import sqlite3
import unittest

from api_validation import ApiError
import practice
import server
import study

ROOT = pathlib.Path(__file__).resolve().parent.parent


class SessionDeleteAndNotebookTest(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.row_factory = sqlite3.Row
        self.db.executescript(server.SCHEMA)
        self.db.executescript(practice.SCHEMA)
        self.db.executescript(study.SCHEMA)
        self.db.execute("INSERT INTO sessions VALUES ('host', 'Host')")
        self.db.execute("INSERT INTO sessions VALUES ('guest', 'Guest')")

    def tearDown(self):
        self.db.close()

    def test_host_can_delete_casual_and_competitive_sessions_and_guest_cannot(self):
        for mode in ("casual", "competitive"):
            with self.subTest(mode=mode):
                created = practice.create(self.db, "host", {"mode": mode, "capacity": 4, "level": "easy"})
                game_id = created["game"]
                practice.join(self.db, "guest", {"invite": created["invite"]})

                host_list = practice.list_games(self.db, "host", {})["sessions"]
                guest_list = practice.list_games(self.db, "guest", {})["sessions"]
                self.assertTrue(any(item["id"] == game_id and item["owned"] for item in host_list))
                self.assertTrue(any(item["id"] == game_id and not item["owned"] for item in guest_list))

                with self.assertRaises(ApiError) as denied:
                    practice.delete_session(self.db, "guest", {"game": game_id})
                self.assertEqual(denied.exception.status, 403)

                deleted = practice.delete_session(self.db, "host", {"game": game_id})
                self.assertEqual(deleted, {"deleted": game_id})

                with self.assertRaises(ApiError) as missing:
                    practice.state(self.db, "host", {"game": game_id})
                self.assertEqual(missing.exception.status, 404)

    def test_notebook_supports_templates_and_10000_char_limit(self):
        doc = study.create(self.db, "host", {"kind": "notebook", "name": "Flexible Notes"})
        doc_id = doc["doc"]
        template_text = "## Daily plan\n\n- [ ] Read chapter 1\n- [ ] Write summary"
        added = study.new_item(self.db, "host", {"doc": doc_id, "body": template_text})
        item = next(entry for entry in added["items"] if entry["id"] == added["added"])
        self.assertEqual(item["body"], template_text)

        long_body = "a" * 10000
        study.update(self.db, "host", {"doc": doc_id, "item": item["id"], "revision": 1, "body": long_body})
        current = study.state(self.db, "host", {"doc": doc_id})
        saved = next(entry for entry in current["items"] if entry["id"] == item["id"])
        self.assertEqual(len(saved["body"]), 10000)

        with self.assertRaises(ApiError) as too_long:
            study.update(self.db, "host", {"doc": doc_id, "item": item["id"], "revision": 2, "body": "a" * 10001})
        self.assertEqual(too_long.exception.status, 400)

        board = study.create(self.db, "host", {"kind": "whiteboard", "name": "Board"})
        with self.assertRaises(ApiError) as board_limit:
            study.new_item(self.db, "host", {"doc": board["doc"], "body": "b" * 4001})
        self.assertEqual(board_limit.exception.status, 400)

    def test_vercel_csp_allows_media_dashboard_and_game_embeds(self):
        config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        csp_by_source = {}
        for rule in config.get("headers", []):
            for header in rule.get("headers", []):
                if header.get("key") == "Content-Security-Policy":
                    csp_by_source[rule["source"]] = header["value"]

        media_csp = csp_by_source.get("/media.html", "")
        for origin in ("https://sketch.io", "https://www.photopea.com", "https://omniclip.app", "https://ultraabox.github.io"):
            self.assertIn(origin, media_csp)
        self.assertNotIn("beepbox.co", media_csp)
        self.assertNotIn("audiomass.co", media_csp)

        dash_csp = csp_by_source.get("/dashboards.html", "")
        for origin in ("https://app.rawgraphs.io", "https://www.desmos.com", "https://mermaid.live", "https://excalidraw.com", "https://vega.github.io"):
            self.assertIn(origin, dash_csp)

        games_csp = csp_by_source.get("/games.html", "")
        for origin in ("https://web.libretro.com", "https://ruffle.rs", "https://itch.io", "https://*.itch.zone"):
            self.assertIn(origin, games_csp)

    def test_create_tab_and_merged_terminal_ai_and_media_studio(self):
        media_html = (ROOT / "pillars" / "create" / "media.html").read_text(encoding="utf-8")
        self.assertIn('data-creative-app="drawing"', media_html)
        self.assertIn('data-creative-app="soundmusic"', media_html)
        self.assertNotIn('id="media-studio"', media_html)
        self.assertNotIn('data-creative-app="beepbox"', media_html)
        self.assertNotIn('data-creative-app="audiomass"', media_html)

        dash_html = (ROOT / "pillars" / "create" / "dashboards.html").read_text(encoding="utf-8")
        self.assertIn('data-dashboard-app="rawgraphs"', dash_html)
        self.assertIn('data-dashboard-app="desmos"', dash_html)
        self.assertIn('data-dashboard-app="mermaid"', dash_html)

        term_html = (ROOT / "pillars" / "create" / "terminal.html").read_text(encoding="utf-8")
        self.assertIn('id="terminal-form"', term_html)
        self.assertIn('id="task-form"', term_html)
        self.assertIn('id="ai-provider"', term_html)
        self.assertIn('id="reply-card"', term_html)
        self.assertIn('data-terminal-view="all"', term_html)
        self.assertIn('data-terminal-view="code"', term_html)
        self.assertIn("data-code-studio", term_html)
        self.assertIn("data-open-activity", term_html)

        build_src = (ROOT / "tools" / "build_hosted_assets.py").read_text(encoding="utf-8")
        create_group = build_src[build_src.index('("create", "Create"'):build_src.index('("play", "Play"')]
        self.assertNotIn("games/godot/index.html", create_group)
        self.assertNotIn("task.html", create_group)
        self.assertIn("terminal.html", create_group)

    def test_merged_pillars_and_reorganized_bars(self):
        community_html = (ROOT / "pillars" / "chat" / "community.html").read_text(encoding="utf-8")
        self.assertIn('id="community-world-section"', community_html)
        self.assertIn('id="commons-canvas"', community_html)
        self.assertIn('./commons.js', community_html)

        sessions_html = (ROOT / "pillars" / "learn" / "sessions.html").read_text(encoding="utf-8")
        self.assertIn('id="subjects-tab-panel"', sessions_html)
        self.assertIn('id="sessions-tab-panel"', sessions_html)
        self.assertIn('./library.js', sessions_html)

        study_html = (ROOT / "pillars" / "learn" / "study.html").read_text(encoding="utf-8")
        self.assertIn('id="books-tab-panel"', study_html)
        self.assertIn('id="book-reader"', study_html)
        self.assertIn('./books.js', study_html)

        uploads_html = (ROOT / "pillars" / "learn" / "uploads.html").read_text(encoding="utf-8")
        self.assertIn('id="languages-tab-panel"', uploads_html)
        self.assertIn('id="religion-tab-panel"', uploads_html)
        self.assertIn('./languages.js', uploads_html)
        self.assertIn('./religion.js', uploads_html)

        home_html = (ROOT / "pillars" / "home" / "index.html").read_text(encoding="utf-8")
        self.assertNotIn('id="subjects"', home_html)
        self.assertNotIn('id="native-apps"', home_html)

        build_src = (ROOT / "tools" / "build_hosted_assets.py").read_text(encoding="utf-8")
        self.assertLess(build_src.index('("home", "Home"'), build_src.index('("learn", "Learn"'))
        self.assertIn('workspace-apps-btn', build_src)
        self.assertNotIn('dock-apps-btn', build_src)


if __name__ == "__main__":
    unittest.main()
