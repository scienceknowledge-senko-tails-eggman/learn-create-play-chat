import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
MANIFEST_PATH = ROOT / "pillars" / "pillars.json"
EXPECTED_PILLARS = ("home", "learn", "create", "play", "chat")


class PillarStructureTest(unittest.TestCase):
    def test_manifest_lists_all_five_pillars(self):
        self.assertTrue(MANIFEST_PATH.is_file(), "Missing pillars/pillars.json")
        manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        self.assertEqual(manifest.get("mainBranch"), "main")
        self.assertEqual(manifest.get("sharedFolder"), "pillars/shared")
        pillars = manifest.get("pillars", {})
        self.assertEqual(tuple(pillars.keys()), EXPECTED_PILLARS)

    def test_root_and_shared_guides_exist(self):
        for rel_path in ("README.md", "AGENTS.md", "docs/STYLE_GUIDE.md", "pillars/shared/README.md"):
            self.assertTrue((ROOT / rel_path).is_file(), f"Missing guide: {rel_path}")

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

    def test_cdn_assets_folder_stays_intact(self):
        for rel_dir in ("prototype/media", "prototype/i18n", "prototype/games/godot/editor"):
            self.assertTrue((ROOT / rel_dir).is_dir(), f"Missing CDN asset folder {rel_dir}")


if __name__ == "__main__":
    unittest.main()
