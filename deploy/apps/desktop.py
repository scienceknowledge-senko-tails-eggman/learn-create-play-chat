"""
Create Pillar — Shared cloud desktop
What it does: Opens Linux, Windows and Android windows on one shared Xfce desktop.
Branch: pillar/create (merges to main)
Connects to: stream.py, android_session.py, android_input.py
"""
import os
from pathlib import Path
import subprocess
import threading

import gi

gi.require_version("Gtk", "3.0")
from gi.repository import Gdk, GdkPixbuf, GLib, Gtk

import android_input
import android_session as phone
from stream import build_windows_command, write_marker

PHONE_WIDTH = 360
PHONE_HEIGHT = 640
FRAME_INTERVAL_MS = 145
WINDOWS = {
    "Notepad++": "windows-notepad-plus-plus",
    "7-Zip": "windows-7zip",
    "SumatraPDF": "windows-sumatra-pdf",
    "WinMerge": "windows-winmerge",
}


class AndroidWindow:
    """Show the existing Android screen at half size and translate touches back to full size."""

    def __init__(self):
        self.window = Gtk.Window(title="Android 12")
        self.window.set_resizable(False)
        self.window.connect("delete-event", self.window.hide_on_delete)
        self.picture = Gtk.Image()
        self.picture.set_size_request(PHONE_WIDTH, PHONE_HEIGHT)
        touch = Gtk.EventBox()
        touch.add(self.picture)
        touch.add_events(Gdk.EventMask.BUTTON1_MOTION_MASK)
        touch.connect("button-press-event", self.pointer, 1)
        touch.connect("motion-notify-event", self.pointer, 1)
        touch.connect("button-release-event", self.pointer, 0)
        self.window.connect("key-press-event", self.key)
        self.window.connect("key-release-event", self.key)
        self.shell = subprocess.Popen(["adb", "-s", phone.ANDROID_ADDRESS, "shell"],
                                      stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, text=True)
        self.controls = android_input.InputTranslator(self.send)
        buttons = Gtk.Box(homogeneous=True)
        for label, code in [("Back", 4), ("Home", 3), ("Recent", 187)]:
            button = Gtk.Button(label=label)
            button.connect("clicked", self.navigate, code)
            buttons.add(button)
        column = Gtk.Box(orientation=Gtk.Orientation.VERTICAL)
        column.add(touch)
        column.add(buttons)
        self.window.add(column)
        self.window.show_all()
        GLib.timeout_add(FRAME_INTERVAL_MS, self.refresh)

    def send(self, command):
        print(command, file=self.shell.stdin, flush=True)

    def navigate(self, _button, code):
        self.send(f"cmd input keyevent {code}")

    def key(self, _window, event):
        self.controls.key(event.keyval, event.type == Gdk.EventType.KEY_PRESS)
        return True

    def pointer(self, _widget, event, mask):
        self.controls.pointer(int(event.x * phone.SCREEN_WIDTH / PHONE_WIDTH),
                              int(event.y * phone.SCREEN_HEIGHT / PHONE_HEIGHT), mask)

    def refresh(self):
        if self.window.get_visible():
            pixels = phone.FRAME_FILE.read_bytes()[phone.SCREENSHOT_HEADER_BYTES:]
            stride = phone.SCREEN_WIDTH * phone.BYTES_PER_PIXEL
            if len(pixels) == stride * phone.SCREEN_HEIGHT:
                image = GdkPixbuf.Pixbuf.new_from_bytes(GLib.Bytes.new(pixels), GdkPixbuf.Colorspace.RGB,
                                                      True, 8, phone.SCREEN_WIDTH, phone.SCREEN_HEIGHT, stride)
                self.picture.set_from_pixbuf(image.scale_simple(PHONE_WIDTH, PHONE_HEIGHT, GdkPixbuf.InterpType.BILINEAR))
        return True


class Launcher:
    def __init__(self):
        self.android = None
        self.window = Gtk.Window(title="Cloud Apps")
        self.window.set_border_width(18)
        self.window.connect("delete-event", self.minimize)
        grid = Gtk.Grid(column_spacing=10, row_spacing=10, column_homogeneous=True)
        self.window.add(grid)
        grid.attach(Gtk.Label(label=f"Ubuntu  ·  Linux {os.uname().release}"), 0, 0, 2, 1)
        programs = {"Files": ["thunar"], "Text editor": ["mousepad"], "Terminal": ["xfce4-terminal"]}
        for label, app in WINDOWS.items():
            programs[label] = build_windows_command(app)
        for i, (label, command) in enumerate(programs.items()):
            button = Gtk.Button(label=label)
            button.set_size_request(148, 46)
            button.connect("clicked", self.launch, command)
            grid.attach(button, i % 2, 1 + i // 2, 1, 1)
        self.mobile = Gtk.Button(label="Android 12")
        self.mobile.connect("clicked", self.open_android)
        grid.attach(self.mobile, 1, 4, 1, 1)
        self.window.show_all()

    def minimize(self, window, _event):
        window.iconify()
        return True

    def launch(self, _button, command):
        subprocess.Popen(command)

    def open_android(self, button):
        if self.android:
            self.android.window.present()
            return
        button.set_sensitive(False)
        button.set_label("Starting Android…")
        threading.Thread(target=self.boot, daemon=True).start()

    def boot(self):
        try:
            phone.start_session("android-home")
        except (OSError, RuntimeError, subprocess.SubprocessError):
            GLib.idle_add(self.mobile.set_label, "Android failed to start")
            return
        GLib.idle_add(self.show_phone)

    def show_phone(self):
        self.android = AndroidWindow()
        self.mobile.set_label("Android 12")
        self.mobile.set_sensitive(True)


if __name__ == "__main__":
    for program in [["xfwm4", "--compositor=off"], ["xfsettingsd"], ["xfdesktop"], ["xfce4-panel"]]:
        subprocess.Popen(program)
    launcher = Launcher()
    write_marker(Path(".desktop-ready"))
    Gtk.main()
