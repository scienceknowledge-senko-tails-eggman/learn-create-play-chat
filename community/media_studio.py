"""Render validated media edits with FFmpeg and propose settings with the open model."""
from contextlib import contextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import BoundedSemaphore
import json
import math
import os
import subprocess

from api_validation import ApiError
from helper_ai import DIRECT_PROVIDERS, PROVIDERS, generate_with_provider, reply_slot
from uploads import MAX_FILE, checked_text, prepare

MEDIA_KINDS = ("photo", "audio", "video")
FORMAT_LIST = "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,mp3,wav,flac,ogg,aac,jpeg_pipe,png_pipe,webp_pipe,gif"
OUTPUT = {"photo": ("jpg", "image/jpeg"), "audio": ("mp3", "audio/mpeg"), "video": ("mp4", "video/mp4")}
PICTURE = {"brightness": (-35, 35, 0), "contrast": (50, 150, 100),
           "saturation": (0, 200, 100), "crop": (50, 100, 100), "rotation": (0, 270, 0)}
SOUND = {"volume": (0, 200, 100), "fade": (0, 5, 0), "noise": (0, 1, 0)}
TIME = {"start": (0, 300, 0), "end": (0, 300, 0)}
CONTROLS = {"photo": PICTURE, "audio": {**TIME, **SOUND}, "video": {**TIME, **PICTURE, **SOUND}}
MAX_DURATION = 300
RENDERS = BoundedSemaphore(2)
INVALID = "Check the editing settings and try again."


def kind_for(data):
    kind = data.get("kind")
    if kind not in MEDIA_KINDS:
        raise ApiError(400, "Choose a photo, audio file, or video.")
    return kind


def settings_for(kind, given):
    if not isinstance(given, dict):
        raise ApiError(400, INVALID)
    settings = {}
    for name, (low, high, default) in CONTROLS[kind].items():
        value = given.get(name, default)
        if type(value) not in (int, float) or not low <= value <= high:
            raise ApiError(400, INVALID)
        settings[name] = round(value, 3)
    if settings.get("rotation", 0) not in (0, 90, 180, 270):
        raise ApiError(400, INVALID)
    if settings.get("noise", 0) not in (0, 1):
        raise ApiError(400, INVALID)
    if settings.get("end", 0) and settings["end"] <= settings["start"]:
        raise ApiError(400, "The end time must come after the start time.")
    return settings


def suggestion_request(data):
    kind = kind_for(data)
    prompt = checked_text(data, "instruction", 500)
    duration = data.get("duration")
    valid_duration = type(duration) in (int, float) and 0 < duration <= MAX_DURATION
    if valid_duration:
        timing = f"The source duration is {duration:.2f} seconds."
    else:
        timing = "Source duration is unknown."
    properties = {}
    for name, (low, high, default) in CONTROLS[kind].items():
        properties[name] = {"type": "number", "minimum": low, "maximum": high,
                            "description": f"Neutral default is {default}."}
    if kind != "audio":
        properties["rotation"] = {"type": "integer", "enum": [0, 90, 180, 270]}
    if kind != "photo":
        properties["noise"] = {"type": "integer", "enum": [0, 1]}
    schema = {"type": "object", "properties": properties, "additionalProperties": False}
    current = settings_for(kind, data.get("settings", {}))
    system = (
        f"You set controls in a {kind} editor. {timing} "
        f"Current controls: {json.dumps(current)}. Return a JSON object with only the changes. "
        "Omit every control the user did not ask to change. For trim, start and end are absolute seconds; "
        "end 0 means the source end. Brightness 0, contrast 100, saturation 100, crop 100, "
        "rotation 0, volume 100, fade 0, noise 0, start 0 and end 0 are neutral. "
        "Crop is a centered percentage of the original. Rotation is clockwise degrees. "
        "Volume 0 means mute. Fade is fade-in and fade-out duration in seconds. "
        "Noise 1 reduces steady background noise. Do not invent missing timing values."
    )
    if kind == "video":
        system += " Keep audio unchanged unless the user asks to edit sound, and keep the picture unchanged when they only ask to edit sound."

    return kind, current, duration if valid_duration else MAX_DURATION, system, prompt, schema


def prepare_suggestion(db, user, data):
    _, _, _, system, prompt, schema = suggestion_request(data)
    return {"system": system, "message": prompt, "schema": schema}


def suggest(user, data):
    kind, current, end_limit, system, prompt, schema = suggestion_request(data)
    provider = data.get("provider", "local")
    if not isinstance(provider, str) or provider not in PROVIDERS:
        raise ApiError(400, "Choose an available AI provider.")
    if provider in DIRECT_PROVIDERS:
        result = checked_text(data, "reply", 1500)
    else:
        with reply_slot(user):
            result = generate_with_provider(data, provider, system, prompt, schema=schema)
    try:
        proposed = json.loads(result)
        if not isinstance(proposed, dict) or not proposed or not proposed.keys() <= schema["properties"].keys():
            raise ValueError
        settings = settings_for(kind, {**current, **proposed})
        if settings.get("end", 0) > end_limit + 0.05 or settings.get("start", 0) >= end_limit + 0.05:
            raise ValueError
    except (ValueError, ApiError):
        raise ApiError(502, "The AI could not suggest valid edits. Try a more specific instruction.") from None
    return {"settings": {name: settings[name] for name in proposed if settings[name] != current[name]}}


@contextmanager
def render_slot():
    if not RENDERS.acquire(blocking=False):
        raise ApiError(429, "The media editor is busy. Try again in a moment.")
    try:
        yield
    finally:
        RENDERS.release()


def command(args, timeout):
    env = {"PATH": os.defpath, "LANG": "C"}
    try:
        result = subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, timeout=timeout, env=env, check=True)
        return result.stdout
    except FileNotFoundError:
        raise ApiError(503, "The media editor needs FFmpeg on this server.") from None
    except subprocess.TimeoutExpired:
        raise ApiError(422, "This edit took too long. Try a shorter or smaller file.") from None
    except subprocess.CalledProcessError:
        raise ApiError(422, "This media file could not be processed. Try a different format.") from None


def first_stream(info, kind, *, static=False):
    return next((stream for stream in info.get("streams", [])
                 if stream["codec_type"] == kind and (static or not stream.get("disposition", {}).get("attached_pic"))), None)


def probe(path, kind, ffprobe="ffprobe"):
    output = command([ffprobe, "-v", "error", "-protocol_whitelist", "file",
                      "-format_whitelist", FORMAT_LIST, "-max_alloc", "134217728",
                      "-show_entries", "stream=index,codec_type,width,height:stream_disposition=attached_pic:format=duration,format_name",
                      "-of", "json", str(path)], 8)
    info = json.loads(output)
    video = first_stream(info, "video", static=kind == "photo")
    audio = first_stream(info, "audio")
    if (kind != "audio" and not video) or (kind == "audio" and not audio):
        raise ApiError(422, "The file does not match the selected media type.")
    image_formats = {"jpeg_pipe", "png_pipe", "webp_pipe", "gif"}
    media_format = info["format"]["format_name"]
    if (kind == "photo") != (media_format in image_formats):
        raise ApiError(422, "The file does not match the selected media type.")
    if kind != "audio" and (max(video.get("width", 0), video.get("height", 0)) > 4096 or
            min(video.get("width", 0), video.get("height", 0)) < 2):
        raise ApiError(422, "Use a photo or video up to 4096 pixels on each side.")
    if kind == "photo":
        return video, None, None
    try:
        duration = float(info["format"]["duration"])
    except (KeyError, TypeError, ValueError):
        raise ApiError(422, "This file has no readable duration.") from None
    if not math.isfinite(duration) or not 0 < duration <= MAX_DURATION:
        raise ApiError(422, "Use audio or video up to 5 minutes long.")
    return video, audio, duration


def picture_filters(edits, kind):
    filters = []
    rotation = edits["rotation"]
    if rotation == 90:
        filters.append("transpose=clock")
    elif rotation == 180:
        filters.extend(("hflip", "vflip"))
    elif rotation == 270:
        filters.append("transpose=cclock")
    if edits["crop"] < 100:
        fraction = edits["crop"] / 100
        filters.append(rf"crop=max(2\,trunc(iw*{fraction}/2)*2):max(2\,trunc(ih*{fraction}/2)*2)")
    filters.append(f"eq=brightness={edits['brightness'] / 100}:contrast={edits['contrast'] / 100}"
                   f":saturation={edits['saturation'] / 100}")
    cap = 1600 if kind == "photo" else 960
    filters.append(f"scale=w='min({cap},iw)':h='min({cap},ih)':force_original_aspect_ratio=decrease:force_divisible_by=2")
    filters.append("setsar=1")
    return ",".join(filters)


def sound_filters(edits, duration):
    filters = [f"volume={edits['volume'] / 100}"]
    if edits["noise"]:
        filters.insert(0, "afftdn")
    fade = min(edits["fade"], duration / 2)
    if fade:
        filters.extend((f"afade=t=in:d={fade}", f"afade=t=out:st={duration - fade}:d={fade}"))
    return ",".join(filters)


def render(data, *, max_file=MAX_FILE, max_source=MAX_FILE, binaries=None):
    kind = kind_for(data)
    edits = settings_for(kind, data.get("settings", {}))
    ffmpeg, ffprobe = binaries or ("ffmpeg", "ffprobe")
    name, original = prepare({"files": [data.get("file")]})["files"][0]
    if len(original) > max_source:
        raise ApiError(413, f"The source file must be {max_source // (1024 * 1024)} MiB or smaller.")
    with render_slot(), TemporaryDirectory(prefix="one-step-media-") as directory:
        extension, mime = OUTPUT[kind]
        source = Path(directory) / "input"
        output = Path(directory) / f"output.{extension}"
        source.write_bytes(original)
        video, audio, duration = probe(source, kind, ffprobe)
        args = [ffmpeg, "-nostdin", "-hide_banner", "-loglevel", "error",
                "-protocol_whitelist", "file", "-format_whitelist", FORMAT_LIST,
                "-max_alloc", "134217728", "-filter_threads", "2", "-threads", "2"]
        if duration is not None:
            start = edits["start"]
            end = edits["end"] or duration
            if start >= duration or end > duration + 0.05:
                raise ApiError(400, "Trim times must fit within the source duration.")
            duration = min(end, duration) - start
            args += ["-ss", str(start)]
        args += ["-i", str(source), "-map_metadata", "-1", "-map_chapters", "-1"]
        if duration is not None:
            args += ["-t", str(duration)]
        if kind != "audio":
            args += ["-map", f"0:{video['index']}", "-vf", picture_filters(edits, kind)]
        if kind == "photo":
            args += ["-frames:v", "1", "-q:v", "3"]
        else:
            if audio:
                args += ["-map", f"0:{audio['index']}", "-af", sound_filters(edits, duration), "-ac", "2"]
            if kind == "audio":
                args += ["-c:a", "libmp3lame", "-b:a", "128k"]
            else:
                args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "26", "-pix_fmt", "yuv420p",
                         "-r", "30", "-movflags", "+faststart", "-c:a", "aac", "-b:a", "96k"]
        args += ["-threads", "2", "-fs", str(max_file), str(output)]
        command(args, 45)
        if not output.exists() or not 0 < output.stat().st_size < max_file:
            raise ApiError(422, "The export is too large or empty. Try a shorter clip or smaller image.")
        if kind == "video":
            encoded_duration = command([ffprobe, "-v", "error", "-show_entries", "format=duration",
                                        "-of", "default=noprint_wrappers=1:nokey=1", str(output)], 6)
            try:
                complete = float(encoded_duration) >= duration - 0.25
            except ValueError:
                complete = False
            if not complete:
                raise ApiError(422, "The export is too large or empty. Try a shorter clip or smaller image.")
        stem = Path(name).stem[:150].rstrip(". ") or "media"
        return output.read_bytes(), mime, f"{stem}-edited.{extension}"
