"""Turn shared-screen mouse and keyboard events into Android touches and keys.

What it does: x11vnc (-pipeinput) writes one line per event to this script's input.
The script keeps one Android shell open and sends each event as a quick `cmd input`
command, so a tap reaches the app in a few milliseconds.
Branch: pillar/chat (merges to main)
Connects to: android_session.py, stream.py
"""
import subprocess
import sys
import time

ANDROID_ADDRESS = "127.0.0.1:5555"
SCREEN_WIDTH = 720
SCREEN_HEIGHT = 1280
LEFT_MOUSE_BIT = 1
WHEEL_UP_BIT = 8
WHEEL_DOWN_BIT = 16
SCROLL_DISTANCE = 260
SCROLL_MILLISECONDS = 120
# Send at most one drag move every 33 ms (about 30 a second) so Android keeps up.
MOVE_INTERVAL_SECONDS = 0.033

# X11 key names (keysyms) mapped to Android key codes. Escape works as Back.
SPECIAL_KEYS = {
    0xFF1B: 4,    # Escape -> Back
    0xFFBE: 3,    # F1 -> Home
    0xFFBF: 187,  # F2 -> Recent apps
    0xFF0D: 66,   # Enter
    0xFF08: 67,   # Backspace
    0xFF09: 61,   # Tab
    0xFFFF: 112,  # Delete
    0xFF51: 21,   # Left arrow
    0xFF52: 19,   # Up arrow
    0xFF53: 22,   # Right arrow
    0xFF54: 20,   # Down arrow
    0xFF50: 122,  # Home key -> start of line
    0xFF57: 123,  # End key -> end of line
}
FIRST_PRINTABLE = 0x20
LAST_LATIN1 = 0xFF
UNICODE_KEYSYM_BASE = 0x01000000
SHIFT_KEYS = {0xFFE1, 0xFFE2}
# Ctrl and Alt: while held, letters are shortcuts, not text, so they are not typed.
SHORTCUT_KEYS = {0xFFE3, 0xFFE4, 0xFFE9, 0xFFEA}
# The browser sends Shift and the plain key separately, so the script adds the shifted character.
SHIFTED_CHARACTERS = dict(zip("1234567890-=[]\\;',./`", '!@#$%^&*()_+{}|:"<>?~'))


def keysym_text(keysym):
    """Return the character a keysym types, or an empty string for non-text keys."""
    if FIRST_PRINTABLE <= keysym <= LAST_LATIN1:
        return chr(keysym)
    if keysym & 0xFF000000 == UNICODE_KEYSYM_BASE:
        return chr(keysym & 0x00FFFFFF)
    return ""


def text_command(text):
    """Build `cmd input text`; Android reads %s as a space, and single quotes need escaping."""
    safe = text.replace("%", "\\%").replace(" ", "%s").replace("'", "'\\''")
    return f"cmd input text '{safe}'"


class InputTranslator:
    """Remembers whether the finger is down so mouse moves become drags."""

    def __init__(self, send, clock=time.monotonic):
        self.send = send
        self.clock = clock
        self.finger_down = False
        self.last_move = 0.0
        self.shift_held = False
        self.shortcut_held = False

    def pointer(self, x, y, mask):
        x = max(0, min(SCREEN_WIDTH - 1, x))
        y = max(0, min(SCREEN_HEIGHT - 1, y))
        if mask & WHEEL_UP_BIT:
            self.send(f"cmd input swipe {x} {y} {x} {min(SCREEN_HEIGHT - 1, y + SCROLL_DISTANCE)} {SCROLL_MILLISECONDS}")
        if mask & WHEEL_DOWN_BIT:
            self.send(f"cmd input swipe {x} {y} {x} {max(0, y - SCROLL_DISTANCE)} {SCROLL_MILLISECONDS}")
        pressed = bool(mask & LEFT_MOUSE_BIT)
        if pressed and not self.finger_down:
            self.send(f"cmd input motionevent DOWN {x} {y}")
            self.last_move = self.clock()
        elif pressed and self.clock() - self.last_move >= MOVE_INTERVAL_SECONDS:
            self.send(f"cmd input motionevent MOVE {x} {y}")
            self.last_move = self.clock()
        elif not pressed and self.finger_down:
            self.send(f"cmd input motionevent UP {x} {y}")
        self.finger_down = pressed

    def key(self, keysym, down):
        if keysym in SHIFT_KEYS:
            self.shift_held = down
            return
        if keysym in SHORTCUT_KEYS:
            self.shortcut_held = down
            return
        if not down:
            return
        if keysym in SPECIAL_KEYS:
            self.send(f"cmd input keyevent {SPECIAL_KEYS[keysym]}")
            return
        text = keysym_text(keysym)
        if not text or self.shortcut_held:
            return
        if self.shift_held:
            text = SHIFTED_CHARACTERS.get(text, text.upper())
        self.send(text_command(text))

    def handle_line(self, line):
        """Read one x11vnc line: 'Pointer id x y mask ...' or 'Keysym id down keysym ...'."""
        parts = line.split()
        if len(parts) >= 5 and parts[0] == "Pointer":
            self.pointer(int(parts[2]), int(parts[3]), int(parts[4]))
        elif len(parts) >= 4 and parts[0] == "Keysym":
            self.key(int(parts[3]), parts[2] == "1")


def main():
    shell = subprocess.Popen(["adb", "-s", ANDROID_ADDRESS, "shell"], stdin=subprocess.PIPE,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, text=True)

    def send(command):
        shell.stdin.write(command + "\n")
        shell.stdin.flush()

    translator = InputTranslator(send)
    for line in sys.stdin:
        try:
            translator.handle_line(line)
        except (ValueError, OSError):
            continue


if __name__ == "__main__":
    main()
