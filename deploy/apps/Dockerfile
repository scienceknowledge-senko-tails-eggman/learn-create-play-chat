FROM debian:trixie-slim AS linux
RUN apt-get update && apt-get install -y --no-install-recommends xvfb x11vnc socat x11-apps x11-utils xfonts-base openbox fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
COPY --chmod=755 launch.sh /usr/local/bin/launch
ENV HOME=/tmp/home DISPLAY=:99
USER 10001
ENTRYPOINT ["launch"]

FROM linux AS windows
USER root
RUN apt-get update && apt-get install -y --no-install-recommends wine64 wine && rm -rf /var/lib/apt/lists/*
ENV WINEDEBUG=-all
USER 10001

FROM linux AS android
USER root
ADD --checksum=sha256:9b30e813e8191329ba8025dc80cb0f198fb0a318960a3b5c15395cf675c9c638 https://github.com/Genymobile/scrcpy/releases/download/v3.3.3/scrcpy-linux-x86_64-v3.3.3.tar.gz /tmp/scrcpy.tar.gz
RUN apt-get update && apt-get install -y --no-install-recommends adb libsdl2-2.0-0 libusb-1.0-0 && rm -rf /var/lib/apt/lists/* && \
    mkdir /opt/scrcpy && tar xf /tmp/scrcpy.tar.gz -C /opt/scrcpy --strip-components=1 && rm /tmp/scrcpy.tar.gz
USER 10001
