"""Keep the app launch address in sync with the site so iOS stays in the app."""
import json
import plistlib
import subprocess
import unittest
from pathlib import Path


class NativeLaunchTest(unittest.TestCase):
    def test_launch_and_update_hosts(self):
        base = "https://life-in-play.vercel.app"
        config = json.loads(Path("native/app-config.json").read_text())
        self.assertEqual(config["siteUrl"], base)
        links = Path("native/ios/Shared/AppLinks.swift").read_text()
        self.assertIn(f'siteBaseURL = URL(string: "{base}")', links)
        self.assertIn("host == siteBaseURL.host", links)
        for path in ["native/ios/App/PlaygroundWebView.swift", "native/ios/App/UpdateChecker.swift",
                     "native/android/app/build.gradle.kts", "native/desktop/src/main.cjs", "api/_releases.mjs"]:
            self.assertNotIn("learn-create-play-chat.vercel.app", Path(path).read_text())
        info = plistlib.loads(Path("native/ios/App/Info.plist").read_bytes())
        self.assertEqual(info["CFBundleDisplayName"], "Life in Play")

    def test_all_native_targets_avoid_retired_domain(self):
        # Only files that Git keeps. Old build output on one computer does not matter.
        tracked = subprocess.run(["git", "ls-files", "-z", "native"], capture_output=True, check=True, text=True).stdout
        sources = [Path(name) for name in tracked.split("\0") if name]
        self.assertTrue(sources)
        for source in sources:
            if source.is_file():
                self.assertNotIn(b"learn-create-play-chat.vercel.app", source.read_bytes(), str(source))

    def test_device_and_installer_names(self):
        name = "Life in Play"
        desktop = json.loads(Path("native/desktop/package.json").read_text())
        self.assertEqual(desktop["productName"], name)
        builder = Path("native/desktop/electron-builder.yml").read_text()
        for field in ("productName", "shortcutName", "uninstallDisplayName"):
            self.assertIn(f"{field}: {name}\n", builder)
        android = Path("native/android/app/src")
        self.assertIn(f'android:label="{name}"', (android / "watch/AndroidManifest.xml").read_text())
        self.assertIn(f'<string name="app_name">{name}</string>', (android / "main/res/values/strings.xml").read_text())
        project = Path("native/ios/project.yml").read_text()
        self.assertEqual(project.count(f"CFBundleDisplayName: {name}\n"), 4)
        self.assertIn(f"PRODUCT_NAME: {name}\n", project)
        workflow = Path(".github/workflows/release-apps.yml").read_text()
        self.assertIn(f"Release/{name}.app", workflow)
        self.assertIn("Life in Play - win-arm64.exe", workflow)
        self.assertIn("/LCPC-win-arm64.exe", workflow)
