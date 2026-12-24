"""Pip's small-screen art and the native launch points stay in sync."""
import json
from pathlib import Path
import unittest
import xml.etree.ElementTree as ElementTree


ROOT = Path(__file__).resolve().parents[1]
ANDROID = ROOT / 'native/android/app/src/main'
APPLE = ROOT / 'native/ios'
LEARN = ROOT / 'pillars/learn'


class PipDeviceTests(unittest.TestCase):
    def test_wear_app_keeps_preferences_local_and_only_asks_for_internet(self):
        manifest = ElementTree.parse(ANDROID.parent / 'watch/AndroidManifest.xml')
        application = manifest.find('application')
        android = '{http://schemas.android.com/apk/res/android}'
        self.assertEqual(application.get(android + 'allowBackup'), 'false')
        self.assertEqual(application.get(android + 'usesCleartextTraffic'), 'false')
        permissions = [item.get(android + 'name') for item in manifest.findall('uses-permission')]
        self.assertEqual(permissions, ['android.permission.INTERNET'])
        # The quiz still reads its questions from the app itself, so it works without a connection.
        quiz = (ANDROID.parent / 'watch/java/app/learncreateplaychat/app/PipActivity.kt').read_text()
        self.assertIn('assets.open("lessons.json")', quiz)
        self.assertNotIn('SiteClient', quiz)

    def test_watch_poses_match_the_companion_apps(self):
        styles = (LEARN / 'watch.css').read_text()
        for costume in range(3):
            for pose in ['wave', 'cheer', 'run', 'step']:
                name = f'watch-pip-{costume}-{pose}.png'
                self.assertIn(name, styles)
                self.assertEqual((LEARN / name).read_bytes(), (APPLE / 'PipCompanion' / name).read_bytes())
        self.assertIn('prefers-reduced-motion: no-preference', styles)

    def test_tv_and_watch_quizzes_have_safe_answer_indexes(self):
        for lesson in json.loads((LEARN / 'lessons.json').read_text()):
            self.assertIn(lesson['correct'], range(len(lesson['choices'])))
            for choice in lesson['choices']:
                self.assertGreaterEqual(len(choice), 2)

    def test_android_remote_and_widget_do_not_need_a_touchscreen_or_overlay(self):
        manifest = ElementTree.parse(ANDROID / 'AndroidManifest.xml')
        android = '{http://schemas.android.com/apk/res/android}'
        features = {item.get(android + 'name'): item.get(android + 'required') for item in manifest.findall('uses-feature')}
        self.assertEqual(features['android.hardware.touchscreen'], 'false')
        self.assertEqual(features['android.software.leanback'], 'false')
        categories = {item.get(android + 'name') for item in manifest.findall('.//category')}
        self.assertIn('android.intent.category.LEANBACK_LAUNCHER', categories)
        self.assertIn('android.intent.category.LAUNCHER', categories)
        self.assertNotIn('android.permission.SYSTEM_ALERT_WINDOW', (ANDROID / 'AndroidManifest.xml').read_text())
        widget = ElementTree.parse(ANDROID / 'res/xml/pip_widget.xml')
        self.assertEqual(widget.getroot().get(android + 'updatePeriodMillis'), '0')

    def test_desktop_handoff_has_a_return_path(self):
        for path in [APPLE / 'Mac/DesktopPip.swift', ROOT / 'native/desktop/src/pip.cjs']:
            source = path.read_text()
            self.assertIn('window.pipFrames?.()', source)
            self.assertIn('window.pipAway?.(true)', source)
            self.assertIn('window.pipAway?.(false)', source)

    def test_desktop_pictures_stay_out_of_the_window_address(self):
        desktop = ROOT / 'native/desktop/src'
        launcher = (desktop / 'pip.cjs').read_text()
        renderer = (desktop / 'pip-window.cjs').read_text()
        page = (desktop / 'pip.html').read_text()
        self.assertNotIn('hash:', launcher)
        self.assertNotIn('location.', renderer)
        self.assertNotIn('.src =', renderer)
        self.assertIn("send('pip:pictures', pictures, ", launcher)
        self.assertIn("once('pip:pictures'", renderer)
        self.assertIn('context.drawImage', renderer)
        self.assertIn("default-src 'none'; style-src 'self'", page)
        self.assertNotIn('unsafe-inline', page)
        self.assertNotIn('<script', page)
        self.assertNotIn('<img', page)

    def test_desktop_return_button_has_a_name_and_visible_canvas(self):
        page = (ROOT / 'native/desktop/src/pip.html').read_text()
        self.assertIn('aria-label="Return Pip to the app"', page)
        self.assertNotIn('aria-hidden', page)
