"""Guardrails for the native Swift Mac app that replaced the Electron Mac app."""

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NATIVE = ROOT / "native"


def read(relative_path):
    return (ROOT / relative_path).read_text(encoding="utf-8")


class NativeMacAppTests(unittest.TestCase):
    def test_mac_app_keeps_the_electron_name_and_id(self):
        # Same name and ID means the Electron updater swaps the native app in place, and macOS sees one app.
        project = read("native/ios/project.yml")
        electron_config = read("native/desktop/electron-builder.yml")
        electron_id = re.search(r"^appId:\s*(\S+)", electron_config, re.M).group(1)
        electron_name = re.search(r"^productName:\s*(.+)$", electron_config, re.M).group(1).strip()
        mac_target = project.split("LearnCreatePlayChatMac:", 1)[1]
        self.assertIn("platform: macOS", mac_target)
        self.assertIn(f"PRODUCT_BUNDLE_IDENTIFIER: {electron_id}", mac_target)
        self.assertIn(f"PRODUCT_NAME: {electron_name}", mac_target)
        self.assertIn('ARCHS: "arm64 x86_64"', mac_target)

    def test_mac_app_shares_rules_with_the_ios_app(self):
        project = read("native/ios/project.yml")
        # The watch and TV only import AppLinks.swift. Check each full app separately.
        for target in ("LearnCreatePlayChat", "LearnCreatePlayChatMac"):
            section = project.split(f"\n  {target}:\n", 1)[1]
            # The next two-space heading starts another build target.
            settings = re.split(r"^  [A-Za-z]+:", section, maxsplit=1, flags=re.MULTILINE)[0]
            self.assertIn("      - path: Shared", settings.splitlines(), target)
        for swift_file in ("native/ios/App/PlaygroundWebView.swift", "native/ios/Mac/MacWebViewHandler.swift"):
            self.assertIn("AppLinks.opensInApp(", read(swift_file))

    def test_mac_bridge_matches_the_electron_bridge(self):
        # The site reads window.lcpcNative, so the Mac app must offer everything Electron offered.
        preload = read("native/desktop/src/preload.cjs")
        bridge = read("native/ios/Mac/BrowserModel.swift")
        electron_keys = set(re.findall(r"^\s{2}(\w+):", preload.split("exposeInMainWorld", 1)[1], re.M))
        self.assertTrue({"platform", "checkForUpdates", "retryConnection", "onUpdateStatus"} <= electron_keys)
        for key in electron_keys:
            self.assertRegex(bridge, rf"\b{key}:", f"Mac bridge is missing lcpcNative.{key}")
        self.assertIn("platform: 'darwin'", bridge)

    def test_mac_app_handles_what_web_views_drop_by_default(self):
        handler = read("native/ios/Mac/MacWebViewHandler.swift")
        for needed in (
            "runOpenPanelWith",  # file uploads
            "runJavaScriptConfirmPanelWithMessage",  # delete and rename buttons
            "requestMediaCapturePermissionFor",  # camera and microphone
            "decideDestinationUsing",  # downloads
        ):
            self.assertIn(needed, handler)
        info = read("native/ios/project.yml").split("LearnCreatePlayChatMac:", 1)[1]
        # Without these, WebKit hides navigator.mediaDevices completely (no camera and no screen sharing).
        self.assertIn("NSCameraUsageDescription", info)
        self.assertIn("NSMicrophoneUsageDescription", info)

    def test_apple_apps_wait_for_the_leave_message_before_closing(self):
        self.assertIn("window.lcpcLeavePage = async", read("pillars/chat/presence.js"))
        self.assertIn("window.lcpcLeavePage?.()", read("native/ios/Shared/AppLinks.swift"))
        mac_app = read("native/ios/Mac/MacApp.swift")
        self.assertIn("AppLinks.leavePageScript", mac_app)
        self.assertIn(".terminateLater", mac_app)
        iphone_app = read("native/ios/App/PlaygroundWebView.swift")
        self.assertIn("AppLinks.leavePageScript", iphone_app)
        self.assertIn("beginBackgroundTask", iphone_app)

    def test_mac_app_uses_only_public_apple_features(self):
        for swift_file in (NATIVE / "ios" / "Mac").glob("*.swift"):
            text = swift_file.read_text(encoding="utf-8")
            self.assertNotRegex(text, r'forKey:\s*"_?[a-z]+Enabled"', f"{swift_file.name} sets a private WebKit setting")

    def test_release_builds_the_native_mac_app_not_electron(self):
        workflow = read(".github/workflows/release-apps.yml")
        mac_job = workflow.split("  desktop-macos:", 1)[1].split("\n  desktop-linux:", 1)[0]
        self.assertIn("-scheme LearnCreatePlayChatMac", mac_job)
        self.assertNotIn("electron-builder", mac_job)
        self.assertIn("native/scripts/package-mac.sh", mac_job)
        package_script = read("native/scripts/package-mac.sh")
        for file_name in ("LCPC-mac-arm64.zip", "LCPC-mac-x64.zip", "LCPC-mac-arm64.dmg", "LCPC-mac-x64.dmg"):
            self.assertIn(file_name, package_script, "Keep the old file names so links and updaters keep working")
        self.assertIn("ditto -c -k --keepParent", package_script)

    def test_update_swap_passes_paths_as_arguments(self):
        updater = read("native/ios/Mac/MacUpdater.swift")
        script = updater.split("private static let swapScript", 1)[1].split('"""', 2)[1]
        self.assertNotIn("\\(", script, "Never paste paths into the shell script text")
        self.assertIn('app_process_id="$1"', script)


if __name__ == "__main__":
    unittest.main()
