"""Render original lesson diagrams, captioned clips, and optional audio."""
import json
import math
import subprocess
import wave
from array import array
from pathlib import Path
from tempfile import TemporaryDirectory

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "prototype"
LESSONS_FILE = Path(__file__).resolve().parents[1] / "pillars" / "learn" / "lessons.json"
MEDIA = ROOT / "media"
WIDTH, HEIGHT = 768, 432
FRAME_RATE = 12
SECONDS_PER_SCENE = 5
INK = "#35284c"
WHITE = "#fffdf8"
PALETTES = {
    "color-vision": ("#fff0cc", "#b85b67", "#63a986", "#7460b1"),
    "hearing-access": ("#deedff", "#79abc8", "#9775db", "#65ac89"),
    "vision-access": ("#ede3ff", "#986cdd", "#f4ad67", "#8ccab3"),
    "autism": ("#ede3ff", "#986cdd", "#f4ad67", "#8ccab3"),
    "adhd": ("#ffe5d7", "#e1997a", "#6c4ead", "#88c9a9"),
    "technology": ("#deedff", "#79abc8", "#9775db", "#f3bc71"),
    "robotics": ("#ddf0e5", "#8a68d4", "#69af91", "#ffb674"),
    "healthcare": ("#deedff", "#79abc8", "#9775db", "#f3bc71"),
    "philosophy": ("#ede3ff", "#986cdd", "#f4ad67", "#8ccab3"),
    "education": ("#ffe5d7", "#e1997a", "#6c4ead", "#88c9a9"),
    "farming": ("#fff0cc", "#d99c52", "#76aa71", "#6ca6d8"),
    "engineering": ("#fff0cc", "#bd7440", "#9673cc", "#70b78b"),
    "math": ("#fce2ee", "#a45491", "#ba8add", "#fab995"),
    "science": ("#e2eaff", "#749adf", "#7460c6", "#8bcac5"),
}
FONT = ImageFont.truetype("DejaVuSans-Bold.ttf", 24)
SMALL = ImageFont.truetype("DejaVuSans.ttf", 19)


def center_text(draw, x, y, text, font=FONT, fill=INK):
    draw.text((x, y), text, font=font, fill=fill, anchor="mm")


def line(draw, points, fill=INK, width=5):
    draw.line(points, fill=fill, width=width, joint="curve")


def arrow(draw, start_x, end_x, y):
    line(draw, [(start_x, y), (end_x, y)])
    line(draw, [(end_x - 11, y - 9), (end_x, y), (end_x - 11, y + 9)])


def robot(draw, x, y, color):
    draw.rounded_rectangle((x, y + 29, x + 125, y + 87), 14, fill=color, outline=INK, width=4)
    draw.rounded_rectangle((x + 61, y + 4, x + 115, y + 41), 10, fill=WHITE, outline=INK, width=4)
    draw.ellipse((x + 96, y + 15, x + 106, y + 25), fill=INK)
    for position in (x + 24, x + 98):
        draw.ellipse((position - 14, y + 73, position + 14, y + 101), fill=INK)
        draw.ellipse((position - 5, y + 82, position + 5, y + 92), fill=WHITE)


def panel(draw, x, title, active, accent):
    draw.rounded_rectangle((x - 84, 105, x + 84, 303), 21, fill=WHITE, outline=accent if active else None, width=4)
    center_text(draw, x, 272, title, SMALL)


def autism(draw, colors, scene, moment):
    for index, (x, name, accent) in enumerate(zip((190, 384, 578), ("Light", "Sound", "Texture"), colors)):
        panel(draw, x, name, scene in (-1, index), accent)
        if index == 0:
            draw.ellipse((x - 27, 155, x + 27, 213), fill=accent, outline=INK, width=3)
            line(draw, [(x - 13, 216), (x - 10, 227), (x + 10, 227), (x + 13, 216)])
            for theta in range(0, 360, 45):
                angle = math.radians(theta)
                line(draw, [(x + 36 * math.cos(angle), 181 + 36 * math.sin(angle)),
                            (x + 45 * math.cos(angle), 181 + 45 * math.sin(angle))], width=3)
        elif index == 1:
            draw.polygon([(x - 35, 177), (x - 20, 177), (x + 1, 158), (x + 1, 211), (x - 20, 194), (x - 35, 194)], fill=accent, outline=INK, width=3)
            for radius in (17, 29):
                draw.arc((x + 7 - radius, 185 - radius, x + 7 + radius, 185 + radius), -66, 66, fill=INK, width=3)
        else:
            draw.rounded_rectangle((x - 36, 150, x + 36, 220), 10, fill=accent, outline=INK, width=3)
            for y in (167, 183, 199):
                line(draw, [(x - 23, y), (x - 13, y + 4), (x, y), (x + 13, y + 4), (x + 23, y)], width=3)


def adhd(draw, colors, scene, moment):
    for x, title in [(214, "The whole task"), (554, "One small action")]:
        active = scene == -1 or (scene == 0 and x == 214) or (scene > 0 and x == 554)
        draw.rounded_rectangle((x - 118, 105, x + 118, 303), 22, fill=WHITE, outline=colors[1] if active else None, width=4)
        center_text(draw, x, 270, title, SMALL)
    for y in range(145, 235, 22):
        draw.rounded_rectangle((145, y, 161, y + 16), 3, fill=colors[0])
        line(draw, [(174, y + 8), (275, y + 8)], width=3)
    draw.rounded_rectangle((522, 150, 586, 218), 13, fill=colors[2])
    line(draw, [(537, 183), (550, 196), (574, 169)], width=6)
    arrow(draw, 345, 424, 197)


def technology(draw, colors, scene, moment):
    for index, (x, label, color) in enumerate(zip((181, 384, 587), ("Open", "Type", "Send"), colors)):
        panel(draw, x, label, scene in (-1, index), color)
        draw.ellipse((x - 34, 153, x + 34, 221), fill=color, outline=INK, width=3)
        center_text(draw, x, 188, str(index + 1))
    arrow(draw, 273, 292, 190)
    arrow(draw, 477, 495, 190)


def robotics(draw, colors, scene, moment):
    x = 166 if scene <= 0 else 190 + round(139 * min(1, max(0, (moment - 5) / 3.2)))
    robot(draw, x, 139, colors[0])
    draw.rounded_rectangle((523, 173, 593, 239), 8, fill=colors[2], outline=INK, width=4)
    line(draw, [(138, 242), (625, 242)], width=4)
    for dot in range(x + 133, 508, 16):
        draw.ellipse((dot, 157, dot + 5, 162), fill=INK)
    if scene <= 0:
        center_text(draw, 383, 283, "Distance sensor", SMALL)
    elif scene == 1:
        center_text(draw, 383, 283, "Check the distance", SMALL)
    else:
        center_text(draw, 383, 283, "Stop", FONT)
    center_text(draw, 558, 145, "Obstacle", SMALL)


def healthcare(draw, colors, scene, moment):
    draw.rounded_rectangle((192, 82, 576, 331), 20, fill=WHITE, outline=INK, width=3)
    for index, label in enumerate(("Concern", "Example", "Question")):
        y = 122 + 70 * index
        active = scene in (-1, index)
        draw.rounded_rectangle((218, y - 19, 546, y + 28), 8, fill=colors[index] if active else "#f1ebf4")
        draw.text((240, y + 4), label, font=FONT, fill=INK, anchor="lm")
        line(draw, [(393, y + 8), (521, y + 8)], width=3)


def philosophy(draw, colors, scene, moment):
    for index, (x, label) in enumerate(((218, "Reason"), (550, "Claim"))):
        active = scene == -1 or scene == 2 or (scene == 0 and index == 1) or (scene == 1 and index == 0)
        draw.rounded_rectangle((x - 95, 122, x + 95, 281), 18, fill=colors[index] if active else WHITE, outline=INK, width=3)
        center_text(draw, x, 195, label)
    arrow(draw, 333, 433, 195)


def education(draw, colors, scene, moment):
    for index, (x, label, color) in enumerate(zip((190, 384, 578), ("Close notes", "Remember", "Check"), colors)):
        panel(draw, x, label, scene in (-1, index), color)
        if index == 0:
            draw.rounded_rectangle((x - 27, 150, x + 27, 224), 7, fill=color, outline=INK, width=3)
            line(draw, [(x - 16, 153), (x - 16, 221)], width=3)
        elif index == 1:
            draw.ellipse((x - 29, 150, x + 29, 208), fill=color, outline=INK, width=3)
            for radius, offset_x, offset_y in [(6, -13, 37), (4, -22, 49)]:
                draw.ellipse((x + offset_x - radius, 180 + offset_y - radius, x + offset_x + radius, 180 + offset_y + radius), fill=INK)
        else:
            draw.rounded_rectangle((x - 38, 159, x + 38, 218), 7, fill=color, outline=INK, width=3)
            for offset in (-22, 9):
                line(draw, [(x + offset - 5, 177), (x + offset + 13, 177)], width=3)
                line(draw, [(x + offset - 5, 194), (x + offset + 13, 194)], width=3)
            line(draw, [(x, 160), (x, 216)], width=3)


def farming(draw, colors, scene, moment):
    draw.rounded_rectangle((124, 209, 644, 323), 22, fill="#d9ae7e", outline=INK, width=3)
    line(draw, [(384, 224), (384, 142)], "#386450", 11)
    draw.ellipse((323, 134, 385, 168), fill=colors[1], outline=INK, width=3)
    draw.ellipse((381, 107, 445, 146), fill=colors[1], outline=INK, width=3)
    line(draw, [(384, 222), (382, 269), (405, 293)], "#694831", 6)
    line(draw, [(383, 244), (351, 268), (342, 290)], "#694831", 5)
    center_text(draw, 383, 348, "Roots", SMALL)
    draw.ellipse((184, 105, 239, 160), fill=colors[0], outline=INK, width=3 if scene in (-1, 0) else 1)
    center_text(draw, 211, 184, "Light", SMALL)
    for x, y in ((526, 138), (561, 151)):
        draw.polygon([(x, y - 16), (x - 10, y), (x + 10, y)], fill=colors[2])
        draw.ellipse((x - 10, y - 4, x + 10, y + 13), fill=colors[2])
    center_text(draw, 542, 184, "Water", SMALL)
    if scene == 2:
        arrow(draw, 418, 484, 281)
        center_text(draw, 548, 282, "Drainage", SMALL)


def engineering(draw, colors, scene, moment):
    for x, title, brace in [(236, "Unbraced", False), (532, "Braced", True)]:
        skew = 29 if not brace and scene == 0 else 0
        points = [(x - 67 + skew, 117), (x + 67 + skew, 117), (x + 67, 251), (x - 67, 251)]
        line(draw, points + [points[0]], colors[0], 11)
        if brace:
            line(draw, [points[3], points[1]], colors[1], 11)
        for point_x, point_y in points:
            draw.ellipse((point_x - 6, point_y - 6, point_x + 6, point_y + 6), fill=INK)
        center_text(draw, x, 290, title, SMALL)


def math_diagram(draw, colors, scene, moment):
    for y, divisions, label in [(153, 2, "1/2"), (245, 4, "2/4")]:
        shaded = scene == -1 or (y == 153 and scene >= 1) or (y == 245 and scene >= 2)
        draw.rounded_rectangle((178, y - 29, 578, y + 29), 9, fill=WHITE, outline=INK, width=3)
        if shaded:
            draw.rounded_rectangle((182, y - 25, 378, y + 25), 6, fill=colors[1])
        for part in range(1, divisions):
            x = 178 + part * 400 // divisions
            line(draw, [(x, y - 27), (x, y + 27)], width=3)
        center_text(draw, 125, y, label)


def science(draw, colors, scene, moment):
    for index, (x, title, color) in enumerate(zip((190, 384, 578), ("Solid", "Liquid", "Gas"), colors)):
        panel(draw, x, title, scene in (-1, index), color)
        if index == 0:
            draw.polygon([(x - 36, 167), (x, 147), (x + 36, 167), (x + 36, 205), (x, 225), (x - 36, 205)], fill=color, outline=INK, width=3)
            line(draw, [(x - 36, 167), (x, 186), (x + 36, 167)], width=3)
            line(draw, [(x, 186), (x, 225)], width=3)
        elif index == 1:
            draw.polygon([(x, 145), (x - 27, 183), (x + 27, 183)], fill=color)
            draw.ellipse((x - 29, 170, x + 29, 225), fill=color)
        else:
            for xpos in (x - 22, x, x + 22):
                line(draw, [(xpos, 217), (xpos + 8, 197), (xpos - 6, 177), (xpos + 4, 154)], color, 6)


def color_vision(draw, colors, scene, moment):
    for row, label in enumerate(("Colors only", "Words and symbols")):
        y = 123 + 117 * row
        center_text(draw, 187, y + 35, label, SMALL)
        for index, (x, color, name) in enumerate(zip((393, 570), colors, ("Ready", "Wait"))):
            active = scene == -1 or (row == 0 and scene == 0) or (row == 1 and scene > 0)
            draw.rounded_rectangle((x - 78, y, x + 78, y + 71), 12, fill=WHITE, outline=INK if active else None, width=3)
            dot_size = 17
            text_x = x if row == 0 else x - 42
            draw.ellipse((text_x - dot_size, y + 35 - dot_size, text_x + dot_size, y + 35 + dot_size), fill=color)
            if row == 1:
                if index == 0:
                    line(draw, [(text_x - 8, y + 34), (text_x - 2, y + 40), (text_x + 9, y + 28)], WHITE, 4)
                else:
                    for shift in (-4, 4):
                        line(draw, [(text_x + shift, y + 28), (text_x + shift, y + 42)], WHITE, 4)
                center_text(draw, x + 20, y + 35, name, SMALL)


def hearing_access(draw, colors, scene, moment):
    for index, (x, label, color) in enumerate(zip((190, 384, 578), ("Speech", "Captions", "Room chat"), colors)):
        panel(draw, x, label, scene in (-1, index), color)
        if index == 0:
            draw.polygon([(x-31, 176), (x-14, 176), (x+6, 157), (x+6, 217), (x-14, 198), (x-31, 198)],
                         fill=color, outline=INK, width=3)
            draw.arc((x-11, 161, x+49, 213), -72, 72, fill=INK, width=4)
        elif index == 1:
            draw.rounded_rectangle((x-44, 160, x+44, 213), 8, fill=color, outline=INK, width=3)
            center_text(draw, x, 188, "Aa", FONT)
        else:
            draw.rounded_rectangle((x-34, 151, x+15, 182), 8, fill=color, outline=INK, width=3)
            draw.rounded_rectangle((x-11, 191, x+39, 222), 8, fill=colors[1], outline=INK, width=3)
            line(draw, [(x-22, 166), (x+2, 166)], width=3)
            line(draw, [(x, 206), (x+28, 206)], width=3)


def vision_access(draw, colors, scene, moment):
    for index, (x, label, color) in enumerate(zip((190, 384, 578), ("Larger type", "Clear label", "Keyboard"), colors)):
        panel(draw, x, label, scene in (-1, index), color)
        if index == 0:
            draw.ellipse((x-38, 149, x+38, 225), fill=color)
            center_text(draw, x, 187, "A", ImageFont.truetype("DejaVuSans-Bold.ttf", 51))
        elif index == 1:
            draw.rounded_rectangle((x-52, 163, x+52, 211), 8, fill=color, outline=INK, width=3)
            center_text(draw, x, 187, "Open", SMALL)
        else:
            draw.rounded_rectangle((x-50, 160, x+50, 215), 8, fill=color, outline=INK, width=3)
            center_text(draw, x, 187, "Tab", SMALL)


DRAWINGS = {
    "color-vision": color_vision, "hearing-access": hearing_access, "vision-access": vision_access,
    "autism": autism, "adhd": adhd, "technology": technology, "robotics": robotics,
    "healthcare": healthcare, "philosophy": philosophy, "education": education, "farming": farming,
    "engineering": engineering, "math": math_diagram, "science": science,
}


def frame(lesson, scene=-1, moment=0):
    background, *colors = PALETTES[lesson["id"]]
    picture = Image.new("RGB", (WIDTH, HEIGHT), background)
    draw = ImageDraw.Draw(picture)
    DRAWINGS[lesson["id"]](draw, colors, scene, moment)
    if scene >= 0:
        for index in range(3):
            x = 351 + 25 * index
            draw.rounded_rectangle((x, 369, x + 17, 375), 3, fill=INK if index == scene else WHITE)
    return picture


def make_video(lesson):
    path = MEDIA / (lesson["id"] + ".mp4")
    command = [
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo",
        "-pix_fmt", "rgb24", "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FRAME_RATE), "-i", "-",
        "-an", "-c:v", "libx264", "-threads", "2", "-pix_fmt", "yuv420p",
        "-crf", "25", "-movflags", "+faststart", str(path),
    ]
    count = FRAME_RATE * SECONDS_PER_SCENE
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for scene in range(len(lesson["frames"])):
            still = None if lesson["id"] == "robotics" else frame(lesson, scene).tobytes()
            for number in range(count):
                moment = scene * SECONDS_PER_SCENE + number / FRAME_RATE
                process.stdin.write(still or frame(lesson, scene, moment).tobytes())
        process.stdin.close()
        if process.wait():
            raise subprocess.CalledProcessError(process.returncode, command)

    vtt = ["WEBVTT", ""]
    for index, caption in enumerate(lesson["frames"]):
        start = index * SECONDS_PER_SCENE
        vtt.extend([f"00:00:{start:02}.000 --> 00:00:{start + SECONDS_PER_SCENE:02}.000", caption, ""])
    path.with_suffix(".vtt").write_text("\n".join(vtt) + "\n", encoding="utf-8")


def write_audio(path, duration, notes):
    sample_rate = 22050
    samples = [0.0] * round(sample_rate * duration)
    for starts_at, frequency, length, level in notes:
        first = round(starts_at * sample_rate)
        for sample in range(round(length * sample_rate)):
            time = sample / sample_rate
            envelope = min(1, time / .035) * math.exp(-2.4 * time / length) * min(1, (length - time) / .12)
            wave_sample = math.sin(math.tau * frequency * time) + .15 * math.sin(math.tau * 2 * frequency * time)
            samples[(first + sample) % len(samples)] += level * envelope * wave_sample
    with TemporaryDirectory() as directory:
        wave_path = Path(directory) / "audio.wav"
        with wave.open(str(wave_path), "wb") as handle:
            handle.setparams((1, 2, sample_rate, 0, "NONE", "not compressed"))
            handle.writeframes(array("h", (round(value * 27000) for value in samples)).tobytes())
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
                        "-i", str(wave_path), "-c:a", "libvorbis", str(path)], check=True)


def build_listening_tracks():
    window_chords = ((130.81, 196, 246.94, 329.63), (110, 164.81, 261.63, 329.63),
                     (87.31, 174.61, 220, 261.63), (98, 146.83, 246.94, 293.66))
    notes = [(measure * 3.6 + step * .45, window_chords[measure % 4][tone], 1.55, .19)
             for measure in range(8) for step, tone in enumerate((0, 1, 2, 3, 2, 1, 3, 2))]
    write_audio(MEDIA / "window-light.ogg", 28.8, notes)

    night_chords = ((146.83, 220, 261.63, 349.23), (116.54, 174.61, 233.08, 349.23),
                    (130.81, 196, 261.63, 329.63), (110, 164.81, 220, 329.63))
    notes = [(measure * 3.2 + step * .4, night_chords[measure % 4][tone], .82, .18)
             for measure in range(8) for step, tone in enumerate((0, 1, 0, 2, 1, 3, 2, 1))]
    write_audio(MEDIA / "after-hours.ogg", 25.6, notes)


def build():
    MEDIA.mkdir(exist_ok=True)
    for lesson in json.loads(LESSONS_FILE.read_text(encoding="utf-8")):
        frame(lesson).save(MEDIA / (lesson["id"] + ".webp"), quality=87)
        make_video(lesson)

    robot_art = Image.new("RGBA", (138, 112))
    robot(ImageDraw.Draw(robot_art), 6, 3, PALETTES["robotics"][1])
    robot_art.save(MEDIA / "robot.webp", lossless=True)

    chords = [(130.81, 196, 261.63, 329.63), (110, 164.81, 220, 261.63),
              (87.31, 130.81, 174.61, 220), (98, 146.83, 196, 293.66)]
    sequence = [
        (beat * 4 + number * .58, frequency, 2.6, .18)
        for beat, chord in enumerate(chords)
        for number, frequency in enumerate(chord)
    ]
    write_audio(MEDIA / "music.ogg", 16, sequence)
    write_audio(MEDIA / "complete.ogg", .78, [(0, 392, .36, .23), (.13, 523.25, .43, .21), (.26, 659.25, .5, .17)])
    build_listening_tracks()


if __name__ == "__main__":
    build()
