"""Unit tests for Shared Apps runner and Vercel asset packaging."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parent.parent


def load_stream_module():
    spec = importlib.util.spec_from_file_location("shared_apps_stream", ROOT / "deploy" / "apps" / "stream.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


stream = load_stream_module()


class SharedAppsStreamTests(unittest.TestCase):
    def test_network_enabled_flag(self):
        self.assertFalse(stream.network_enabled("offline"))
        self.assertFalse(stream.network_enabled(""))
        self.assertTrue(stream.network_enabled("allowlist"))
        self.assertTrue(stream.network_enabled("online"))

    def test_linux_and_windows_network_commands(self):
        fake_which = lambda name: "/usr/bin/netsurf-gtk" if name == "netsurf-gtk" else None
        self.assertEqual(
            stream.build_app_command("linux-browser", "allowlist", which=fake_which),
            ["netsurf-gtk", stream.DEFAULT_START_URL],
        )
        self.assertEqual(
            stream.build_app_command("win-browser", "allowlist"),
            ["wine", "iexplore", stream.DEFAULT_START_URL],
        )
        with self.assertRaises(RuntimeError):
            stream.build_app_command("linux-browser", "allowlist", which=lambda _: None)

    def test_android_modes_forward_network_property(self):
        sketch = stream.build_app_command("android", "offline")
        self.assertIn("-Dshared.mode=sketchpad", sketch)
        self.assertIn("-Dshared.network=false", sketch)

        reader = stream.build_app_command("android-reader", "online")
        self.assertIn("-Dshared.mode=reader", reader)
        self.assertIn("-Dshared.network=true", reader)

    def test_validate_apk_archive_accepts_single_and_multidex(self):
        with tempfile.TemporaryDirectory() as temporary_folder:
            single = Path(temporary_folder) / "single.apk"
            with zipfile.ZipFile(single, "w") as archive:
                archive.writestr("AndroidManifest.xml", b"manifest")
                archive.writestr("classes.dex", b"dex1")
            self.assertEqual(stream.validate_apk_archive(single), ["classes.dex"])

            multi = Path(temporary_folder) / "multi.apk"
            with zipfile.ZipFile(multi, "w") as archive:
                archive.writestr("AndroidManifest.xml", b"manifest")
                archive.writestr("classes.dex", b"dex1")
                archive.writestr("classes2.dex", b"dex2")
                archive.writestr("classes3.dex", b"dex3")
            self.assertEqual(
                stream.validate_apk_archive(multi),
                ["classes.dex", "classes2.dex", "classes3.dex"],
            )

    def test_validate_apk_archive_rejects_invalid_and_excessive_dex(self):
        with tempfile.TemporaryDirectory() as temporary_folder:
            missing_dex = Path(temporary_folder) / "no-dex.apk"
            with zipfile.ZipFile(missing_dex, "w") as archive:
                archive.writestr("AndroidManifest.xml", b"manifest")
            with self.assertRaises(ValueError):
                stream.validate_apk_archive(missing_dex)

            too_many = Path(temporary_folder) / "too-many.apk"
            with zipfile.ZipFile(too_many, "w") as archive:
                archive.writestr("AndroidManifest.xml", b"manifest")
                archive.writestr("classes.dex", b"dex1")
                for number in range(2, stream.MAX_DEX_FILES + 3):
                    archive.writestr(f"classes{number}.dex", b"dex")
            with self.assertRaises(ValueError):
                stream.validate_apk_archive(too_many)


if __name__ == "__main__":
    unittest.main()
