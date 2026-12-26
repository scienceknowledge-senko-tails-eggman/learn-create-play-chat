"""Keep the app launch address in sync with the site so iOS stays in the app."""
import json
import plistlib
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
        for source in Path("native").rglob("*"):
            if source.is_file() and not {"node_modules", ".gradle", "dist"}.intersection(source.parts):
                self.assertNotIn(b"learn-create-play-chat.vercel.app", source.read_bytes(), str(source))
