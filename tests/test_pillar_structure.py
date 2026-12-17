import json
import pathlib
import re
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pillars" / "pillars.json"
EXPECTED_PILLARS = ("home", "learn", "create", "play", "chat")
CDN_PREFIXES = ("media/", "i18n/", "vendor/", "games/godot/editor/")
GENERATED_ASSETS = {"computer-live.js"}


class PillarStructureTest(unittest.TestCase):
    def test_manifest_lists_all_five_pillars(self):
        self.assertTrue(MANIFEST_PATH.is_file(), "Missing pillars/pillars.json")
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        self.assertEqual(manifest.get("mainBranch"), "main")
        self.assertEqual(manifest.get("sharedFolder"), "pillars/shared")
        pillars = manifest.get("pillars", {})
        self.assertEqual(tuple(pillars.keys()), EXPECTED_PILLARS)

    def test_root_and_shared_guides_exist(self):
        for relative_path in ("README.md", "AGENTS.md", "docs/STYLE_GUIDE.md", "pillars/shared/README.md"):
            self.assertTrue((ROOT / relative_path).is_file(), f"Missing guide: {relative_path}")

    def test_universal_ai_auto_detection_files_stay_concise(self):
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        ai_files = manifest.get("aiEntryFiles", [])
        self.assertGreaterEqual(len(ai_files), 5)
        for relative_path in ai_files:
            path = ROOT / relative_path
            with self.subTest(ai_file=relative_path):
                self.assertTrue(path.is_file(), f"Missing AI instruction file: {relative_path}")
                text = path.read_text(encoding="utf-8")
                line_count = len(text.splitlines())
                if relative_path == "AGENTS.md":
                    self.assertLessEqual(line_count, 85, "Keep AGENTS.md concise and readable.")
                else:
                    self.assertIn("AGENTS.md", text)
                    self.assertLessEqual(line_count, 35, f"Keep {relative_path} as a short pointer card.")
        self.assertTrue((ROOT / ".github" / "pull_request_template.md").is_file())

    def test_every_pillar_has_guides_pages_and_backend_modules(self):
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        for pillar_id, config in manifest["pillars"].items():
            folder = ROOT / config["folder"]
            with self.subTest(pillar=pillar_id):
                self.assertTrue(folder.is_dir(), f"Missing folder {config['folder']}")
                self.assertTrue((folder / "README.md").is_file(), f"Missing {config['folder']}/README.md")
                self.assertTrue((folder / "AGENTS.md").is_file(), f"Missing {config['folder']}/AGENTS.md")
                for page in config["pages"]:
                    self.assertTrue((folder / page).is_file(), f"Missing page {config['folder']}/{page}")
                for module in config["backendModules"]:
                    self.assertTrue((ROOT / module).is_file(), f"Missing backend module {module}")

    def test_cross_pillar_html_links_resolve_to_existing_files(self):
        known_assets = set(GENERATED_ASSETS)
        for folder in ("home", "learn", "create", "play", "chat", "shared"):
            base = ROOT / "pillars" / folder
            for item in base.rglob("*"):
                if item.is_file():
                    known_assets.add(item.relative_to(base).as_posix())
        for item in (ROOT / "deploy" / "vercel").glob("*"):
            if item.is_file():
                known_assets.add(item.name)

        for html_file in sorted((ROOT / "pillars").rglob("*.html")):
            if html_file.parent.name == "godot":
                continue
            text = html_file.read_text(encoding="utf-8")
            for _, ref in re.findall(r'(href|src)="(\./[^"#?]+)', text):
                relative_path = ref[2:].rstrip("/")
                if not relative_path or relative_path.startswith(CDN_PREFIXES):
                    continue
                if relative_path == "games/godot":
                    relative_path = "games/godot/index.html"
                with self.subTest(page=str(html_file.relative_to(ROOT)), ref=ref):
                    self.assertIn(relative_path, known_assets, f"Broken local reference {ref} in {html_file}")

    def test_cdn_assets_folder_stays_intact(self):
        for relative_folder in ("prototype/media", "prototype/i18n", "prototype/games/godot/editor"):
            self.assertTrue((ROOT / relative_folder).is_dir(), f"Missing CDN asset folder {relative_folder}")


if __name__ == "__main__":
    unittest.main()
