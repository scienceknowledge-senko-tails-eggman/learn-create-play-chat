"""Unit tests for the Cloud Apps session scripts (Windows via Wine, Android 12)."""
import importlib.util
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent
APPS_FOLDER = ROOT / "deploy" / "apps"


def load_module(name, file_name):
    if str(APPS_FOLDER) not in sys.path:
        sys.path.insert(0, str(APPS_FOLDER))
    spec = importlib.util.spec_from_file_location(name, APPS_FOLDER / file_name)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


stream = load_module("cloud_apps_stream", "stream.py")
android_input = load_module("cloud_apps_input", "android_input.py")


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


class CloudAppsStreamTests(unittest.TestCase):
    def test_desktop_is_a_fixed_graphical_launch(self):
        command = stream.desktop_command("linux-desktop")
        self.assertIn("dbus-run-session", command)
        self.assertEqual(command[-2:], ["/usr/bin/python3", "desktop.py"])
        self.assertEqual(stream.desktop_command("windows-7zip"), stream.build_windows_command("windows-7zip"))
        with self.assertRaises(ValueError):
            stream.desktop_command("linux-unknown")

    def test_cloud_apps_belong_to_the_workshop_with_the_existing_editor(self):
        import json
        manifest = json.loads((ROOT / "site/folders.json").read_text())["folders"]
        self.assertIn("computer.html", manifest["workshop"]["pages"])
        self.assertNotIn("computer.html", manifest["rooms"]["pages"])
        page = (ROOT / "site/workshop/computer.html").read_text()
        self.assertIn('value="linux-desktop"', page)
        self.assertIn('data-workspace-view="both"', page)
        self.assertIn('id="cloud-editor"', page)

    def test_documents_return_in_linux_and_wine_on_a_fresh_desktop(self):
        with tempfile.TemporaryDirectory() as folder:
            documents = Path(folder) / "saved"
            documents.mkdir()
            for session in ["first", "second"]:
                home = Path(folder) / session
                wine = home / ".wine"
                (wine / "dosdevices").mkdir(parents=True)
                windows = wine / "drive_c/users/ubuntu/Documents"
                windows.mkdir(parents=True)
                stream.link_documents(home, documents)
                if session == "first":
                    (home / "Documents/example.txt").write_text("Saved")
                else:
                    self.assertEqual((windows / "example.txt").read_text(), "Saved")
                    self.assertEqual((wine / "dosdevices/s:/example.txt").read_text(), "Saved")

    def test_windows_apps_run_under_wine(self):
        self.assertEqual(
            stream.build_windows_command("windows-notepad-plus-plus"),
            ["wine", r"C:\Program Files\Notepad++\notepad++.exe"],
        )
        with self.assertRaises(ValueError):
            stream.build_windows_command("android-notes")

    def test_windows_and_android_lists_do_not_overlap(self):
        self.assertFalse(set(stream.WINDOWS_APPS) & stream.ANDROID_APPS)
        self.assertIn("android-home", stream.ANDROID_APPS)

    def test_check_apk_needs_a_zip_with_a_manifest(self):
        with tempfile.TemporaryDirectory() as temporary_folder:
            good = Path(temporary_folder) / "good.apk"
            with zipfile.ZipFile(good, "w") as archive:
                archive.writestr("AndroidManifest.xml", b"manifest")
            self.assertTrue(stream.check_apk(good))

            no_manifest = Path(temporary_folder) / "no-manifest.apk"
            with zipfile.ZipFile(no_manifest, "w") as archive:
                archive.writestr("classes.dex", b"dex")
            self.assertFalse(stream.check_apk(no_manifest))

            not_zip = Path(temporary_folder) / "text.apk"
            not_zip.write_text("hello", encoding="utf-8")
            self.assertFalse(stream.check_apk(not_zip))

    def test_token_matches_only_the_expected_value(self):
        self.assertTrue(stream.token_matches("secret", b"secret"))
        self.assertFalse(stream.token_matches("wrong", b"secret"))
        self.assertFalse(stream.token_matches("secret", b""))
        self.assertFalse(stream.token_matches(b"secret", b"secret"))


class AndroidInputTests(unittest.TestCase):
    def make_translator(self):
        sent = []
        clock = FakeClock()
        return android_input.InputTranslator(sent.append, clock), sent, clock

    def test_tap_becomes_down_and_up(self):
        translator, sent, _clock = self.make_translator()
        translator.handle_line("Pointer 1 10 20 1")
        translator.handle_line("Pointer 1 15 25 0")
        self.assertEqual(sent, ["cmd input motionevent DOWN 10 20", "cmd input motionevent UP 15 25"])

    def test_typing_text_and_special_keys(self):
        translator, sent, _clock = self.make_translator()
        translator.handle_line("Keysym 1 1 65")
        translator.handle_line("Keysym 1 1 32")
        translator.handle_line("Keysym 1 1 65307")
        self.assertEqual(sent, ["cmd input text 'A'", "cmd input text '%s'", "cmd input keyevent 4"])

    def test_key_release_and_shortcuts_are_not_typed(self):
        translator, sent, _clock = self.make_translator()
        translator.handle_line("Keysym 1 0 65")
        translator.handle_line("Keysym 1 1 65507")
        translator.handle_line("Keysym 1 1 99")
        self.assertEqual(sent, [])

    def test_text_command_escapes_quotes(self):
        self.assertEqual(android_input.text_command("it's"), "cmd input text 'it'\\''s'")


if __name__ == "__main__":
    unittest.main()
