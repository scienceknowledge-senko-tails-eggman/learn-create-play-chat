"""Keeps file headers and guides true, so people and AI tools never follow an old map (AGENTS.md section 7)."""
import collections
import pathlib
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))

import build_hosted_assets  # noqa: E402
import check_guides  # noqa: E402


class GuideTests(unittest.TestCase):
    def test_every_script_has_a_header_and_every_guide_points_to_real_files(self):
        self.assertEqual(check_guides.find_problems(), [], "Run: python3 tools/check_guides.py")

    def test_old_file_names_are_caught_and_built_names_are_understood(self):
        site_names = check_guides.built_site_names()

        def found(reference):
            return check_guides.points_to_a_file(reference, "pillars/play/games.js", site_names)

        for reference in ("./games/puzzles.js", "./api.js", "community/server.py", "../shared/api.js"):
            self.assertTrue(found(reference), reference)
        for reference in ("./no-such-file.js", "community/no_such_file.py"):
            self.assertFalse(found(reference), reference)

    def test_connections_stop_at_the_end_of_the_comment_or_an_empty_line(self):
        for header, expected in (
            ("Connects to: ./one.js */ ./two.js", " ./one.js "),
            ('Connects to: one.py,\n two.py\n"""\nthree.py', " one.py,\n two.py\n"),
            ("Connects to: one.py\n \t \ntwo.py", " one.py"),
            ("Connects to: never ends", ""),
            ("no such part */", ""),
        ):
            self.assertEqual(check_guides.connections_in(header), expected)

    def test_every_pillar_and_shared_core_has_its_own_ai_guide(self):
        for folder in (ROOT / "pillars").iterdir():
            if folder.is_dir():
                self.assertTrue((folder / "AGENTS.md").is_file(), f"Add {folder.name}/AGENTS.md")

    def test_play_guides_list_every_game_in_the_menu(self):
        for guide in ("pillars/play/AGENTS.md", "pillars/play/README.md"):
            text = (ROOT / guide).read_text(encoding="utf-8")
            for address in build_hosted_assets.GAME_NAV_LINKS:
                game = address.removeprefix("games.html")
                self.assertIn(f"`{game}`", text.replace("`games.html#", "`#"), f"{guide} does not mention {game}")

    def test_no_two_pillar_files_share_a_built_name(self):
        # The build puts every pillar in one folder, so a second file with the same name would replace the first.
        owners = collections.defaultdict(list)
        for name in check_guides.tracked_files("pillars"):
            _, folder, *inside = name.split("/")
            built_name = "/".join(inside)
            if built_name and built_name not in ("AGENTS.md", "README.md"):
                owners[built_name].append(folder)
        self.assertEqual({name: folders for name, folders in owners.items() if len(folders) > 1}, {})


if __name__ == "__main__":
    unittest.main()
