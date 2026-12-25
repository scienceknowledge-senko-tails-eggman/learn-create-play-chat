"""Automated security, accessibility, performance, and documentation guardrails."""
import json
from pathlib import Path
import re
import sqlite3
import sys
import unittest

import people
import practice
import server
import study

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import build_hosted_assets

ROOT = Path(__file__).resolve().parents[1]


def csp_frame_sources_for(route_source):
    """Return the space-separated frame-src hosts for a route header block in vercel.json."""
    config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
    for rule in config.get("headers", []):
        if rule.get("source") != route_source:
            continue
        for header in rule.get("headers", []):
            if header.get("key", "").lower() == "content-security-policy":
                # Match the frame-src directive up to the next semicolon.
                match = re.search(r"frame-src\s+([^;]+)", header["value"])
                return set(match.group(1).split()) if match else set()
    return set()


def theme_presets_in(relative_path, list_start):
    """Return {theme id: {color name: hex}} for one copy of the theme presets."""
    source = (ROOT / relative_path).read_text(encoding="utf-8")
    start = source.index(list_start)
    block = source[start:source.index("\n  };", start) if "PRESETS" in list_start else source.index("\n};", start)]
    presets = {}
    # Match one preset line: its id (quoted or bare) and everything inside its braces.
    for theme_id, body in re.findall(r"^\s*'?([a-z0-9-]+)'?: \{([^}]*)\}", block, re.MULTILINE):
        # Match each "name: '#rrggbb'" color pair inside the braces.
        presets[theme_id] = dict(re.findall(r"(\w+): '(#[0-9a-f]{6})'", body))
    return presets


def relative_luminance(hex_color):
    """Return the WCAG brightness of a #rrggbb color, from 0 (black) to 1 (white)."""
    channels = []
    for offset in (1, 3, 5):
        value = int(hex_color[offset:offset + 2], 16) / 255
        channels.append(value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4)
    return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722


def best_text_contrast(hex_color):
    """Return the contrast of the better of dark or light text on this color, like paintTheme picks."""
    background = relative_luminance(hex_color)
    dark_text, light_text = relative_luminance("#141418"), relative_luminance("#f7f7fa")
    return max((max(background, ink) + 0.05) / (min(background, ink) + 0.05) for ink in (dark_text, light_text))


class SiteGuardrailTests(unittest.TestCase):
    def test_markdown_docs_have_no_broken_relative_links(self):
        docs = sorted(
            [*ROOT.glob("*.md"), *(ROOT / "docs").glob("*.md"), *(ROOT / "pillars").glob("*/*.md")]
        )
        broken = []
        for path in docs:
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"\[[^\]]+\]\(([^)#]+)", text):
                href = match.group(1).strip()
                if href.startswith(("http://", "https://", "mailto:", "#")):
                    continue
                target = (path.parent / href).resolve()
                if not target.exists():
                    broken.append((str(path.relative_to(ROOT)), href))
        self.assertEqual(broken, [], f"Broken markdown links found: {broken}")

    def test_scripts_use_the_shared_motion_check(self):
        # Checking only one setting made 3D scenes keep moving after "Motion: Off".
        sets_the_preference = {"motion.js", "accessibility.js", "boot-appearance.js", "custom-look.js", "workspace.js"}
        own_checks = []
        for path in sorted((ROOT / "pillars").rglob("*.js")):
            if path.name in sets_the_preference or "chess-engine" in path.name:
                continue
            text = path.read_text(encoding="utf-8")
            if re.search(r"prefers-reduced-motion|hasAttribute\(['\"]data-reduced-motion|siteMotion", text):
                own_checks.append(str(path.relative_to(ROOT)))
        self.assertEqual(own_checks, [], "Use motionIsReduced() from motion.js instead.")

    def test_html_buttons_always_declare_type(self):
        missing = []
        for html in sorted((ROOT / "pillars").rglob("*.html")):
            text = html.read_text(encoding="utf-8")
            for tag in re.findall(r"<button\b[^>]*>", text):
                if "type=" not in tag:
                    missing.append((str(html.relative_to(ROOT)), tag))
        self.assertEqual(missing, [], f"Buttons missing explicit type=: {missing}")

    def test_external_target_blank_links_include_noopener(self):
        unsafe = []
        for path in sorted((ROOT / "pillars").rglob("*.html")):
            text = path.read_text(encoding="utf-8")
            for tag in re.findall(r"<a\b[^>]*target=\"_blank\"[^>]*>", text):
                if "noopener" not in tag:
                    unsafe.append((str(path.relative_to(ROOT)), tag))
        self.assertEqual(unsafe, [], f"External links missing noopener: {unsafe}")

    def test_no_translated_strings_interpolated_into_inner_html(self):
        risky = []
        for path in sorted((ROOT / "pillars").rglob("*.js")):
            text = path.read_text(encoding="utf-8")
            for match in re.finditer(r"\.innerHTML\s*=\s*`([^`]*)`", text, flags=re.S):
                if "${t(" in match.group(1):
                    risky.append(str(path.relative_to(ROOT)))
        self.assertEqual(risky, [], f"Translated values interpolated into innerHTML: {risky}")

    def test_shared_app_launcher_enforces_security_headers_and_timing_safe_compare(self):
        source = (ROOT / "api" / "launch.mjs").read_text(encoding="utf-8")
        self.assertIn("X-Content-Type-Options", source)
        self.assertIn("nosniff", source)
        self.assertIn("Referrer-Policy", source)
        self.assertIn("timingSafeEqual", source)

    def test_database_schemas_create_hot_lookup_indexes(self):
        db = sqlite3.connect(":memory:")
        try:
            for script in (server.SCHEMA, people.SCHEMA, practice.SCHEMA, study.SCHEMA):
                db.executescript(script)
            indexes = {
                row[0]
                for row in db.execute("SELECT name FROM sqlite_master WHERE type = 'index'")
            }
            for required in (
                "connected_accounts_user",
                "members_user",
                "learning_players_user",
                "study_members_user",
                "presence_session_user",
                "messages_room",
            ):
                self.assertIn(required, indexes)
        finally:
            db.close()

    def test_work_together_has_no_tdz_crash_and_lives_in_community_chat(self):
        activity = (ROOT / "deploy" / "vercel" / "activity.js").read_text(encoding="utf-8")
        get_decl = activity.find("const get =")
        first_get_call = re.search(r"(?<![.\w])get\(", activity).start()
        self.assertGreater(get_decl, 0)
        self.assertLess(get_decl, first_get_call, "const get must be declared before its first call")

        community_html = (ROOT / "pillars" / "chat" / "community.html").read_text(encoding="utf-8")
        self.assertIn('id="work-together"', community_html)
        self.assertIn("data-activity-launch", community_html)

        builder = (ROOT / "tools" / "build_hosted_assets.py").read_text(encoding="utf-8")
        self.assertNotIn('<details class="shell activity-panel" data-activity-launch>', builder)

    def test_vercel_csp_allows_every_embedded_iframe_host(self):
        # Music embeds can open from the site header on any page as well as /music.html.
        music_hosts = {
            "https://open.spotify.com",
            "https://embed.music.apple.com",
            "https://w.soundcloud.com",
        }
        expected_by_route = {
            "/(.*)": {"https://www.youtube-nocookie.com", "https://www.youtube.com", *music_hosts},
            "/games.html": {
                "https://web.libretro.com",
                "https://ruffle.rs",
                "https://itch.io",
                "https://*.itch.zone",
                *music_hosts,
            },
        }
        for route_source, required_hosts in expected_by_route.items():
            allowed_hosts = csp_frame_sources_for(route_source)
            missing = sorted(required_hosts - allowed_hosts)
            self.assertEqual(missing, [], f"vercel.json CSP for {route_source} is missing frame-src hosts: {missing}")

    def test_hidden_home_picture_is_not_downloaded_early(self):
        page = (ROOT / "pillars" / "home" / "index.html").read_text(encoding="utf-8")
        picture = re.search(r'<img[^>]*id="hero-image"[^>]*>', page).group(0)
        self.assertIn('loading="lazy"', picture)
        self.assertNotIn("fetchpriority", picture)

    def test_code_studio_words_are_easy_to_read(self):
        def brightness(colour):
            digits = colour.lstrip("#")
            if len(digits) == 3:
                digits = "".join(digit * 2 for digit in digits)
            channels = [int(digits[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            red, green, blue = (value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in channels)
            return 0.2126 * red + 0.7152 * green + 0.0722 * blue

        styles = (ROOT / "pillars" / "create" / "code-studio.css").read_text(encoding="utf-8")
        hard_to_read = []
        # Every block of rules that sets its own background for the code page.
        for block in re.findall(r"\{([^}]*--code-background: #[^}]*)\}", styles):
            # Each colour name and its value, for example "--code-text: #ffd84d".
            colours = dict(re.findall(r"--code-([\w-]+):\s*(#\w+)", block))
            background = brightness(colours.pop("background"))
            for name, colour in colours.items():
                light, dark = sorted((brightness(colour), background), reverse=True)
                if (light + 0.05) / (dark + 0.05) < 4.5:
                    hard_to_read.append(f"{name} {colour}")
        self.assertEqual(hard_to_read, [])

    def test_css_animations_respect_reduced_motion(self):
        missing = []
        for stylesheet in sorted((ROOT / "pillars").rglob("*.css")):
            text = stylesheet.read_text(encoding="utf-8")
            if "@keyframes" in text and "prefers-reduced-motion" not in text:
                missing.append(str(stylesheet.relative_to(ROOT)))
        self.assertEqual(missing, [], f"CSS files with @keyframes missing prefers-reduced-motion: {missing}")

    def test_html_has_no_duplicate_ids_and_valid_accessibility_markup(self):
        problems = []
        for page in sorted((ROOT / "pillars").rglob("*.html")):
            relative = str(page.relative_to(ROOT))
            text = page.read_text(encoding="utf-8")
            # Match every id="..." attribute to detect duplicate IDs on the same page.
            seen_ids = set()
            for element_id in re.findall(r'\bid="([^"]+)"', text):
                if element_id in seen_ids:
                    problems.append((relative, f"duplicate id={element_id}"))
                seen_ids.add(element_id)
            # Match <img>, <iframe>, and <dialog> opening tags for required labels.
            for image_tag in re.findall(r"<img\b[^>]*>", text):
                if "alt=" not in image_tag:
                    problems.append((relative, f"img missing alt: {image_tag[:80]}"))
            for frame_tag in re.findall(r"<iframe\b[^>]*>", text):
                if "title=" not in frame_tag:
                    problems.append((relative, f"iframe missing title: {frame_tag[:80]}"))
            for dialog_tag in re.findall(r"<dialog\b[^>]*>", text):
                if "aria-label" not in dialog_tag and "aria-labelledby" not in dialog_tag:
                    problems.append((relative, f"dialog missing aria label: {dialog_tag[:80]}"))
        self.assertEqual(problems, [], f"HTML accessibility issues found: {problems}")

    def test_wallpaper_layer_keeps_top_level_landmarks_above_background(self):
        custom_look = (ROOT / "pillars" / "shared" / "custom-look.css").read_text(encoding="utf-8")
        # Match the z-index: 1 landmark elevation block above .site-wallpaper-layer.
        match = re.search(
            r'html\[data-site-wallpaper\]:not\(\[data-site-wallpaper="none"\]\):not\(\[data-high-contrast\]\)\s*:is\(([^)]+)\)',
            custom_look,
            flags=re.S,
        )
        self.assertIsNotNone(match, "Wallpaper landmark stacking rule missing in custom-look.css")
        elevated = match.group(1)
        for landmark in (".site-header", "main", ".usage-meter", ".site-footer"):
            self.assertIn(landmark, elevated)

    def test_dark_themes_cover_interactive_cards_and_buttons(self):
        theme_css = (ROOT / "pillars" / "shared" / "theme.css").read_text(encoding="utf-8")
        for selector in (
            ".vote-btn",
            ".download-link",
            ".usage-meter",
            ".tabletop-panel",
            ".listening-track",
            ".religion-header",
        ):
            self.assertIn(selector, theme_css, f"Dark theme surface/button rule missing for {selector}")

    def test_error_status_styles_stay_readable_in_dark_themes(self):
        feedback_css = (ROOT / "pillars" / "home" / "feedback.css").read_text(encoding="utf-8")
        # An ID selector with a hardcoded dark red beats theme.css and makes error text unreadable in dark themes.
        self.assertNotIn("#submit-status[data-error]", feedback_css)
        self.assertNotIn("#list-status[data-error]", feedback_css)
        theme_css = (ROOT / "pillars" / "shared" / "theme.css").read_text(encoding="utf-8")
        for selector in (".tool-status[data-error]", ".session-status.session-error"):
            self.assertIn(selector, theme_css, f"Dark theme error color missing for {selector}")

    def test_tool_form_input_styles_do_not_style_checkboxes_or_radios(self):
        language_tools_css = (ROOT / "pillars" / "learn" / "language-tools.css").read_text(encoding="utf-8")
        self.assertNotIn(".tool-form :is(input, select)", language_tools_css)
        self.assertNotIn(".tool-card input,", language_tools_css)
        # :where() keeps the old selector weight, so page-specific input styles are not overridden.
        self.assertIn('input:where(:not([type="checkbox"], [type="radio"]', language_tools_css)
        self.assertNotIn('input:not([type="checkbox"]', language_tools_css)

    def test_serverless_upstream_fetches_set_timeouts(self):
        for api_file in ("plan-usage.mjs", "releases.mjs"):
            source = (ROOT / "api" / api_file).read_text(encoding="utf-8")
            self.assertIn("AbortSignal.timeout", source, f"api/{api_file} must set an upstream fetch timeout")

    def test_books_lesson_fetch_checks_response_ok(self):
        books_source = (ROOT / "pillars" / "learn" / "books.js").read_text(encoding="utf-8")
        self.assertIn("if (!response.ok)", books_source)

    def test_github_workflows_keep_checkout_and_storage_optimizations(self):
        governance = (ROOT / ".github" / "workflows" / "community-governance.yml").read_text(encoding="utf-8")
        self.assertNotIn("actions/checkout", governance)
        for workflow_name in ("cache-trim.yml", "vercel-cleanup.yml", "native-scan.yml", "release-apps.yml"):
            text = (ROOT / ".github" / "workflows" / workflow_name).read_text(encoding="utf-8")
            self.assertIn("sparse-checkout:", text, f"{workflow_name} should keep sparse-checkout optimization")
        release_workflow = (ROOT / ".github" / "workflows" / "release-apps.yml").read_text(encoding="utf-8")
        self.assertIn("concurrency:", release_workflow)
        self.assertIn("retention-days: 7", release_workflow)
        self.assertIn('HOMEBREW_NO_AUTO_UPDATE: "1"', release_workflow)
        self.assertIn("GH_REPO: ${{ github.repository }}", release_workflow)

    def test_vercel_caching_and_ignore_optimizations(self):
        config = json.loads((ROOT / "vercel.json").read_text(encoding="utf-8"))
        cache_by_source = {}
        for rule in config.get("headers", []):
            for header in rule.get("headers", []):
                if header.get("key") == "Cache-Control":
                    cache_by_source[rule["source"]] = header["value"]
        self.assertEqual(cache_by_source.get("/offline-worker.js"), "no-cache")
        self.assertIn("immutable", cache_by_source.get("/vendor/:path*", ""))
        self.assertIn("immutable", cache_by_source.get("/chunks/:path*", ""))
        self.assertIn("stale-while-revalidate", cache_by_source.get("/(.*)\\.(js|mjs|css|json|webmanifest)", ""))
        versioned = [rule for rule in config["headers"] if rule.get("has") == [{"type": "query", "key": "v"}]]
        self.assertEqual(len(versioned), 1, "Files with a version in their address can be kept forever")
        self.assertIn("immutable", versioned[0]["headers"][0]["value"])
        # Pictures in /media/ come from another server that can lag behind, so their own rule must win by coming later.
        sources = [rule["source"] for rule in config["headers"]]
        self.assertLess(sources.index(versioned[0]["source"]), sources.index("/(media|i18n)/:path*"))
        vercelignore = (ROOT / ".vercelignore").read_text(encoding="utf-8")
        self.assertIn("dist/", vercelignore)
        self.assertIn("prototype/games/godot/editor/godot.editor.wasm.gz", vercelignore)

    def test_retro_arcade_skin_and_themes_stay_synced_and_accessible(self):
        arcade_themes = ("arcade-night", "pixel-day", "handheld-green", "crt-synth")
        for relative_path in (
            "pillars/shared/boot-appearance.js",
            "pillars/shared/theme.js",
            "pillars/shared/workspace.js",
            "pillars/shared/theme.css",
        ):
            text = (ROOT / relative_path).read_text(encoding="utf-8")
            for theme_id in arcade_themes:
                self.assertIn(theme_id, text, f"{relative_path} is missing arcade theme {theme_id}")
        custom_look_js = (ROOT / "pillars" / "shared" / "custom-look.js").read_text(encoding="utf-8")
        self.assertIn("{ id: 'arcade', name: 'Retro Arcade'", custom_look_js)
        custom_look_css = (ROOT / "pillars" / "shared" / "custom-look.css").read_text(encoding="utf-8")
        self.assertIn('html[data-site-skin="arcade"]:not([data-high-contrast])', custom_look_css)
        self.assertIn('html[data-site-skin="arcade"]:not([data-high-contrast]):not([data-readable-font])', custom_look_css)
        self.assertIn('html[data-site-skin="arcade"]:is([data-reduced-motion], [data-site-motion="off"])', custom_look_css)

    def test_game_world_is_the_starting_look_everywhere(self):
        custom_look_js = (ROOT / "pillars" / "shared" / "custom-look.js").read_text(encoding="utf-8")
        boot_script = (ROOT / "pillars" / "shared" / "boot-appearance.js").read_text(encoding="utf-8")
        self.assertIn("wallpaper: 'living',\n  skin: 'world',", custom_look_js)
        self.assertIn("customLook.wallpaper : 'living';", boot_script)
        self.assertIn("customLook.skin : 'world';", boot_script)
        version = re.search(r"LOOK_VERSION = (\d+);", custom_look_js).group(1)
        self.assertIn(f"customLook.version !== {version}", boot_script, "both scripts must agree on the saved look version")
        for name in ("WALLPAPERS", "SKINS"):
            block = custom_look_js.split(f"export const {name} = [")[1].split("];")[0]
            for choice in re.findall(r"id: '([a-z-]+)'", block):
                self.assertIn(f"'{choice}'", boot_script, f"boot-appearance.js does not know {choice}")

    def test_every_page_has_its_area_places_and_real_icons(self):
        icons = set(re.findall(r'<symbol id="([a-z]+)"', (ROOT / "pillars" / "shared" / "game-icons.svg").read_text(encoding="utf-8")))
        for name in build_hosted_assets.PUBLIC_PAGES:
            if "/" in name:
                continue
            with self.subTest(page=name):
                page = build_hosted_assets.render_vercel(name)
                self.assertRegex(page, r'<html data-area="(home|learn|create|play|chat)"')
                self.assertEqual(page.count('class="area-banner"'), 0 if name == "index.html" else 1)
                self.assertEqual(page.count('id="world-map"'), 1 if name == "index.html" else 0)
                self.assertLessEqual(set(re.findall(r"game-icons\.svg#([a-z]+)", page)), icons)

    def test_white_words_stay_readable_on_every_area_colour(self):
        game_look = (ROOT / "pillars" / "shared" / "game-look.css").read_text(encoding="utf-8")
        area_colours = re.findall(r"--area: (#[0-9a-f]{6});", game_look)
        self.assertEqual(len(area_colours), 5)
        for colour in area_colours:
            channels = [int(colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
            light = [value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4 for value in channels]
            luminance = light[0] * 0.2126 + light[1] * 0.7152 + light[2] * 0.0722
            self.assertGreaterEqual(1.05 / (luminance + 0.05), 4.5, f"white on {colour} would be hard to read")

    def test_theme_preset_copies_match_everywhere(self):
        theme_script = theme_presets_in("pillars/shared/theme.js", "const presets = {")
        boot_script = theme_presets_in("pillars/shared/boot-appearance.js", "const PRESETS = {")
        self.assertEqual(boot_script, theme_script, "boot-appearance.js colors must match theme.js")
        workspace = (ROOT / "pillars" / "shared" / "workspace.js").read_text(encoding="utf-8")
        # Match each Look Studio swatch: its id, group, and color list.
        swatches = re.findall(r"\{ id: '([a-z0-9-]+)', group: '([^']+)', .*?colors: \[([^\]]+)\] \}", workspace)
        self.assertEqual([swatch[0] for swatch in swatches], list(theme_script), "Look Studio must list every preset in order")
        theme_source = (ROOT / "pillars" / "shared" / "theme.js").read_text(encoding="utf-8")
        for theme_id, group, color_list in swatches:
            colors = theme_script[theme_id]
            expected = [colors["canvas"], colors["surface"], colors["accent"]] + ([colors["secondary"]] if "secondary" in colors else [])
            self.assertEqual(re.findall(r"#[0-9a-f]{6}", color_list), expected, f"{theme_id} swatch colors are out of date")
            self.assertIn(f"group: '{group}'", theme_source)

    def test_game_console_and_hero_themes_exist_and_stay_readable(self):
        presets = theme_presets_in("pillars/shared/theme.js", "const presets = {")
        game_themes = (
            "ps1", "ps2", "ps3", "ps4", "ps5", "xbox", "xbox-360", "xbox-one", "xbox-series",
            "gamecube", "wii", "wii-u", "switch", "genesis", "saturn", "dreamcast",
            "sonic", "mario", "master-chief", "samus", "metroid",
        )
        for theme_id in game_themes:
            self.assertIn(theme_id, presets, f"missing game theme {theme_id}")
        for theme_id, colors in presets.items():
            for color_name in ("canvas", "surface", "accent"):
                # Text and button labels on these colors must reach WCAG AA (4.5:1).
                self.assertGreaterEqual(best_text_contrast(colors[color_name]), 4.5, f"{theme_id} {color_name} text would be hard to read")

    def test_arcade_top_bar_keeps_names_short_and_current_page_readable(self):
        custom_look_css = (ROOT / "pillars" / "shared" / "custom-look.css").read_text(encoding="utf-8")
        location_rule = re.search(r'\.workspace-location \{([^}]*)\}', custom_look_css).group(1)
        self.assertNotIn("flex-shrink: 0", location_rule, "a long page name must shrink instead of covering Menu")
        self.assertIn('.workspace-control:not([aria-current="page"])', custom_look_css)

    def test_downloads_page_hides_raw_browser_errors(self):
        downloads = (ROOT / "pillars" / "home" / "downloads.js").read_text(encoding="utf-8")
        self.assertNotIn("error?.message ||", downloads)
        self.assertIn("serverError ||", downloads)

if __name__ == "__main__":
    unittest.main()
