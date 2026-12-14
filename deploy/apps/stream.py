"""Serve one temporary app to the browser holding the launch token."""
import asyncio
import hmac
import os
import subprocess
import sys
import time

from websockets.asyncio.server import serve

APPS = {
    "android": ["java", "-Djava.awt.headless=false", "-Drobolectric.usePreinstrumentedJars=false",
                "-Drobolectric.dependency.dir=lib", "-cp", ".:lib/*", "community.shared.Sketchpad"],
    "editor": ["xedit", "-geometry", "980x650+10+10"],
    "calculator": ["xcalc", "-geometry", "420x560+300+60"],
    "notepad": ["wine", "notepad.exe"],
}
token = os.environ.pop("APP_TOKEN").encode()
os.environ.update(DISPLAY=":99", WINEDEBUG="-all")


async def stream(ws):
    global token
    key = await asyncio.wait_for(ws.recv(), 8)
    if not token or not isinstance(key, str) or not hmac.compare_digest(key.encode(), token):
        await ws.close(4001)
        return
    token = b""
    reader, writer = await asyncio.open_connection("127.0.0.1", 5900)

    async def output():
        while data := await reader.read(65536):
            await ws.send(data)

    async def control():
        async for message in ws:
            if not isinstance(message, bytes):
                return
            writer.write(message)
            await writer.drain()

    tasks = [asyncio.create_task(output()), asyncio.create_task(control())]
    try:
        await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in tasks:
            task.cancel()
        writer.close()
        await asyncio.gather(*tasks, return_exceptions=True)


async def main():
    subprocess.Popen(["Xvfb", ":99", "-screen", "0", "1024x720x24", "-nolisten", "tcp"])
    for _ in range(100):
        if os.path.exists("/tmp/.X11-unix/X99"):
            break
        time.sleep(.05)
    subprocess.Popen(["openbox"])
    app = subprocess.Popen(APPS[sys.argv[1]])
    if sys.argv[1] == "android":
        for _ in range(300):
            if app.poll() is not None:
                raise RuntimeError("Sketchpad exited during startup")
            if os.path.exists("/tmp/sketch-ready"):
                break
            await asyncio.sleep(.1)
        else:
            raise TimeoutError("Sketchpad startup timed out")
    vnc = subprocess.Popen(["x11vnc", "-localhost", "-display", ":99", "-nopw",
                            "-rfbport", "5900", "-quiet"], stdout=subprocess.PIPE)
    if vnc.stdout.readline().strip() != b"PORT=5900":
        raise RuntimeError("Display unavailable")
    async with serve(stream, "0.0.0.0", 8080, compression=None, max_size=65536):
        open("/tmp/app-ready", "w").close()
        await asyncio.to_thread(vnc.wait)


asyncio.run(main())
