"""
Chat Pillar — Live captions
What it does: Turns speech into short English captions in memory with a local Vosk model.
Branch: pillar/chat (merges to main)
Connects to: setup_captions.py, server.py, pillars/chat/voice-capture.js
"""
from collections import deque
import json
import logging
from queue import Empty, Full, Queue
import sys
from threading import Lock, Thread
import time

HISTORY_SECONDS = 60
PAUSE_SECONDS = 1.2


class Captions:
    def __init__(self, runtime):
        self.lock = Lock()
        self.pending = Queue(maxsize=160)
        self.lines = deque(maxlen=160)
        self.partial = {}
        self.sequence = 0
        self.model = None
        local_dependencies = runtime / "vendor"
        if local_dependencies.is_dir():
            sys.path.insert(0, str(local_dependencies))
        model_path = runtime / "vosk-model-small-en-us-0.15"
        if not model_path.is_dir():
            return
        try:
            from vosk import KaldiRecognizer, Model, SetLogLevel
            SetLogLevel(-1)
            self.model = Model(str(model_path))
            self.recognizer = KaldiRecognizer
        except (ImportError, OSError, RuntimeError):
            logging.warning("The local English caption model could not load.")
        if self.available:
            Thread(target=self.run, name="live-captions", daemon=True).start()

    @property
    def available(self):
        return self.model is not None

    def submit(self, room, speaker, name, pcm):
        if not self.available:
            return
        try:
            self.pending.put_nowait((time.monotonic(), room, speaker, name, pcm))
        except Full:
            # Skip stale work rather than building latency during a busy call.
            pass

    def publish(self, room, speaker, name, words, final):
        with self.lock:
            self.partial.pop(speaker, None)
            if not words:
                return
            now = time.monotonic()
            if final:
                self.sequence += 1
                self.lines.append((now, room, {"id": self.sequence, "name": name, "text": words}))
            else:
                self.partial[speaker] = (now, room, {"name": name, "text": words})

    def expire(self, now):
        with self.lock:
            while self.lines and self.lines[0][0] < now - HISTORY_SECONDS:
                self.lines.popleft()
            for speaker, (updated, _, _) in list(self.partial.items()):
                if updated < now - PAUSE_SECONDS:
                    self.partial.pop(speaker, None)

    def read(self, room, after):
        self.expire(time.monotonic())
        with self.lock:
            lines = [line for _, channel, line in self.lines if channel == room and line["id"] > after]
            partial = [line for _, channel, line in self.partial.values() if channel == room]
            return self.sequence, lines, partial

    def run(self):
        active = {}
        while True:
            try:
                submitted, room, speaker, name, pcm = self.pending.get(timeout=.3)
            except Empty:
                pass
            else:
                now = time.monotonic()
                if now - submitted <= 2:
                    record = active.get(speaker)
                    recognizer = record[3] if record else self.recognizer(self.model, 16000)
                    active[speaker] = (now, room, name, recognizer)
                    try:
                        final = recognizer.AcceptWaveform(pcm)
                        result = json.loads(recognizer.Result() if final else recognizer.PartialResult())
                        self.publish(room, speaker, name, result.get("text" if final else "partial", ""), final)
                    except (RuntimeError, ValueError):
                        active.pop(speaker, None)
            now = time.monotonic()
            for speaker, (last, room, name, recognizer) in list(active.items()):
                if now - last > PAUSE_SECONDS:
                    try:
                        result = json.loads(recognizer.FinalResult())
                        self.publish(room, speaker, name, result.get("text", ""), True)
                    except (RuntimeError, ValueError):
                        self.publish(room, speaker, name, "", True)
                    active.pop(speaker, None)
            self.expire(now)
