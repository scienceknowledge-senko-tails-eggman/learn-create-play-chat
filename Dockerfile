FROM node:24-bookworm-slim AS browser_modules
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit --omit=dev

FROM python:3.12-slim-bookworm
WORKDIR /app
ARG TARGETARCH

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg libgomp1 \
    && rm -rf /var/lib/apt/lists/*

RUN case "$TARGETARCH" in \
        amd64) release_arch=x64; sha=6e9891c4d3af850a1f879aae301e2cc0c45f30d5da2efae9551788cfe2e627e8 ;; \
        arm64) release_arch=arm64; sha=674b306380e26196eefc4faa1325b4fac6b98786cfe9d338274f41bcff4149ae ;; \
        *) echo "Unsupported build architecture: $TARGETARCH" >&2; exit 1 ;; \
    esac \
    && mkdir -p /opt/llama /opt/models \
    && curl --proto '=https' --proto-redir '=https' --fail --location --retry 3 \
        "https://github.com/ggml-org/llama.cpp/releases/download/b13098/llama-b13098-bin-ubuntu-${release_arch}.tar.gz" \
        -o /tmp/llama.tar.gz \
    && printf '%s  /tmp/llama.tar.gz\n' "$sha" | sha256sum --check \
    && tar -xzf /tmp/llama.tar.gz -C /opt/llama --strip-components=1 \
    && rm /tmp/llama.tar.gz \
    && /opt/llama/llama-server --version

COPY community ./community
RUN curl --proto '=https' --proto-redir '=https' --fail --location --retry 3 --max-time 180 \
        https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip -o /tmp/vosk.zip \
    && echo '30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498  /tmp/vosk.zip' | sha256sum --check \
    && LEARN_CAPTIONS_ARCHIVE=/tmp/vosk.zip python community/setup_captions.py \
    && rm /tmp/vosk.zip \
    && chmod -R a+rX /app/.community \
    && useradd --system --uid 10001 --user-group --no-create-home learnapp \
    && mkdir -p /data && chown 10001:10001 /data
COPY --from=browser_modules /build/node_modules/three/build/three.core.js /build/node_modules/three/build/three.module.js ./node_modules/three/build/
COPY pillars ./pillars
COPY prototype ./prototype
COPY tools/start_hosted.py tools/database_snapshots.py tools/pillar_paths.py ./tools/
RUN chmod -R a+rX /app/pillars /app/prototype /app/community /app/tools

# Keep the large model in the final filesystem layer.
RUN curl --proto '=https' --proto-redir '=https' --fail --location --retry 3 \
      'https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf?download=true' \
      -o /opt/models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
    && echo '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  /opt/models/qwen2.5-1.5b-instruct-q4_k_m.gguf' | sha256sum --check \
    && chmod 0444 /opt/models/qwen2.5-1.5b-instruct-q4_k_m.gguf

ENV PORT=10000 \
    LEARN_DATA_DIR=/data \
    LEARN_LLAMA_SERVER=/opt/llama/llama-server \
    LEARN_MODEL_FILE=/opt/models/qwen2.5-1.5b-instruct-q4_k_m.gguf \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1
EXPOSE 10000
CMD ["python", "tools/start_hosted.py"]
