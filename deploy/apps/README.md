# Shared apps gateway

Use a dedicated x86-64 Linux host with Docker, Python 3.11+ and aiohttp 3.14.x. From this directory build the permitted apps and start the gateway.

```sh
docker build --target linux -t lcpc-linux .
docker build --target windows -t lcpc-windows .
python3 -m venv .venv
.venv/bin/pip install 'aiohttp>=3.14.5,<4'
export APP_TOKEN="$(openssl rand -hex 32)"
.venv/bin/python gateway.py
```

Keep APP_TOKEN in your secret manager for repeat launches. Share it privately with trusted room owners. Proxy HTTPS and WebSocket upgrades on a dedicated hostname to 127.0.0.1:8096, preserving Origin. The default origin is https://learn-create-play-chat.vercel.app. Set APP_ORIGIN to your site origin for another deployment. The room owner enters the HTTPS origin and token in Shared apps. Guests join through the regular room invitation.

Each connection launches one disposable container from the gateway allowlist. The gateway has Docker privileges. Keep its socket private and restrict access to trusted operators. Linux and Wine sessions have no network. Four simultaneous launches are allowed for up to two hours each. Close the app to discard its temporary files. Wine runs its bundled Notepad. The launcher does not install arbitrary executables.

## Android

Build with `docker build --target android -t lcpc-android .`. Supply ANDROID_DEVICE as an ADB TCP address reachable from Docker on a private network and ANDROID_PACKAGE as the installed app ID before starting the gateway. Use a dedicated isolated Android 12+ runtime with ADB authorized for the bridge, such as a disposable Android container on a Binder-enabled host. Set ANDROID_KEY to the absolute path of a preauthorized private ADB key readable by UID 10001 if required. Keep ADB off public networks. The scrcpy bridge creates a virtual display and starts that package. Only one Android session can connect at once. Reset the Android runtime between unrelated users because its data persists.
