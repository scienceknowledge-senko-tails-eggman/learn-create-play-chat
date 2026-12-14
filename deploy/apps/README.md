# Vercel app sessions

The Node function uses project OIDC and a project-scoped Ubuntu sandbox snapshot. To recreate the snapshot for another project, create a clean Ubuntu sandbox, run apt-get update and install xvfb, x11vnc, x11-apps, openbox, xfonts-base, wine and python3-websockets with sudo. Take a snapshot with expiration 0 and set snapshotId in api/launch.mjs to its ID.

The launcher exposes only the included apps. Each session receives a random single-use stream token. The browser sends it over TLS to the sandbox and uses it to authorize shutdown. Guests receive the LiveKit stream. Sandbox network egress is disabled. Sessions expire after ten minutes and consume the project's Sandbox quota.

## Android Sketchpad

Create a second sandbox from the desktop snapshot. Install openjdk-21-jdk and maven, then copy pom.xml and Sketchpad.java into /vercel. Run the following commands there before saving the Android snapshot and updating androidSnapshot in api/launch.mjs.

```sh
mvn dependency:copy-dependencies -DoutputDirectory=lib
python3 -c 'import pathlib,zipfile; [f.with_suffix(".jar").write_bytes(zipfile.ZipFile(f).read("classes.jar")) for f in pathlib.Path("lib").glob("*.aar")]'
javac -d . -cp 'lib/*' Sketchpad.java
```

The Android view handles touch events and draws through Android Canvas with native graphics. AWT bridges pixels and input to Xvfb. The runtime launches the compiled view, with no APK installer or device services.
