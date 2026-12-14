"""Run on a dedicated Docker host behind a TLS WebSocket reverse proxy."""
import asyncio
import hmac
import os
import secrets

from aiohttp import web

TOKEN = os.environ["APP_TOKEN"].encode()
if len(TOKEN) < 32:
    raise ValueError("Use a random APP_TOKEN of at least 32 bytes")
ORIGIN = os.getenv("APP_ORIGIN", "https://learn-create-play-chat.vercel.app")
IMAGES = {"editor": "linux", "calculator": "linux", "notepad": "windows"}
if os.getenv("ANDROID_DEVICE") and os.getenv("ANDROID_PACKAGE"):
    IMAGES["android"] = "android"
slots = asyncio.Semaphore(4)
android_slot = asyncio.Lock()


async def stream(ws, app):
    name = "shared-app-" + secrets.token_hex(12)
    args = ["docker", "run", "--rm", "--init", "-i", "--name", name,
            "--pull=never", "--cap-drop=ALL", "--security-opt=no-new-privileges",
            "--pids-limit=192", "--memory=1536m", "--cpus=2", "--read-only",
            "--tmpfs=/tmp:rw,exec,size=1024m,mode=1777"]
    if app == "android":
        args.extend(["-e", "ANDROID_DEVICE", "-e", "ANDROID_PACKAGE"])
        if os.getenv("ANDROID_KEY"):
            args.extend(["--mount", f"type=bind,src={os.environ['ANDROID_KEY']},dst=/run/adbkey,readonly",
                         "-e", "ADB_VENDOR_KEYS=/run/adbkey"])
    else:
        args.append("--network=none")
    process = await asyncio.create_subprocess_exec(
        *args, "lcpc-" + IMAGES[app], app,
        stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE)

    async def output():
        while data := await process.stdout.read(65536):
            await ws.send_bytes(data)

    async def control():
        async for message in ws:
            if message.type != web.WSMsgType.BINARY:
                return
            process.stdin.write(message.data)
            await process.stdin.drain()

    tasks = [asyncio.create_task(output()), asyncio.create_task(control())]
    try:
        await asyncio.wait(tasks, timeout=7200, return_when=asyncio.FIRST_COMPLETED)
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        process.stdin.close()
        if process.returncode is None:
            cleanup = await asyncio.create_subprocess_exec(
                "docker", "rm", "-f", name, stdout=asyncio.subprocess.DEVNULL)
            await cleanup.wait()
        await process.wait()


async def launch(request):
    app = request.match_info["app"]
    if request.headers.get("Origin") != ORIGIN or app not in IMAGES:
        raise web.HTTPForbidden()
    ws = web.WebSocketResponse(heartbeat=20, max_msg_size=65536)
    await ws.prepare(request)
    try:
        message = await ws.receive(timeout=8)
        if message.type != web.WSMsgType.TEXT or not hmac.compare_digest(message.data.encode(), TOKEN):
            return await ws_close(ws, 4001)
        if slots.locked() or (app == "android" and android_slot.locked()):
            return await ws_close(ws, 4002)
        async with slots:
            if app == "android":
                async with android_slot:
                    await stream(ws, app)
            else:
                await stream(ws, app)
    except (TimeoutError, ConnectionError):
        pass
    return ws


async def ws_close(ws, code):
    await ws.close(code=code)
    return ws


server = web.Application()
server.router.add_get("/apps/{app}", launch)
web.run_app(server, host="127.0.0.1", port=8096)
