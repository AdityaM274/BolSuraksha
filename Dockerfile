FROM node:24.15.0-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13.14-slim-trixie
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 HF_HUB_OFFLINE=1
RUN apt-get update && apt-get install -y --no-install-recommends espeak-ng \
    && rm -rf /var/lib/apt/lists/*
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

ARG WHISPER_REVISION=0a363e9161cbc7ed1431c9597a8ceaf0c4f78fcf
RUN --mount=type=cache,id=bolsuraksha-whisper-turbo-0a363e9,target=/model-cache,sharing=locked \
    set -eu; \
    mkdir /opt/whisper-turbo; \
    for file in config.json preprocessor_config.json model.bin tokenizer.json vocabulary.json README.md; do \
        if [ ! -s "/model-cache/$file" ]; then \
            python -c 'import sys, urllib.request; urllib.request.urlretrieve(sys.argv[1], sys.argv[2])' \
                "https://huggingface.co/dropbox-dash/faster-whisper-large-v3-turbo/resolve/$WHISPER_REVISION/$file" \
                "/model-cache/$file.part"; \
            mv "/model-cache/$file.part" "/model-cache/$file"; \
        fi; \
    done; \
    echo 'e76620f83d5f5b69efd3d87e3dc180c1bd21df9fbebacfd4335e5e1efcc018da  /model-cache/model.bin' | sha256sum -c; \
    cp /model-cache/* /opt/whisper-turbo/

ARG PIPER_VOICE_REVISION=5ec43b186ef915a195d3ddbcfd9916e76c503c3f
RUN pip install --no-cache-dir piper-tts==1.8.0 pathvalidate==3.3.1 \
    && mkdir /opt/piper \
    && python -c 'import os, urllib.request; base = "https://huggingface.co/rhasspy/piper-voices/resolve/" + os.environ["PIPER_VOICE_REVISION"] + "/hi/hi_IN/rohan/medium/"; [urllib.request.urlretrieve(base + name, "/opt/piper/" + name) for name in ("hi_IN-rohan-medium.onnx", "hi_IN-rohan-medium.onnx.json", "MODEL_CARD")]' \
    && echo 'b65dc80fb34d9dcd1cf684cb297966a34983bbc93bb1696fe207f32b0b33a091  /opt/piper/hi_IN-rohan-medium.onnx' | sha256sum -c

RUN mkdir /opt/piper-english \
    && python -c 'import os, urllib.request; base = "https://huggingface.co/rhasspy/piper-voices/resolve/" + os.environ["PIPER_VOICE_REVISION"] + "/en/en_US/lessac/medium/"; [urllib.request.urlretrieve(base + name, "/opt/piper-english/" + name) for name in ("en_US-lessac-medium.onnx", "en_US-lessac-medium.onnx.json", "MODEL_CARD")]' \
    && echo '5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f  /opt/piper-english/en_US-lessac-medium.onnx' | sha256sum -c \
    && mv /opt/piper-english/en_US-lessac-medium.onnx* /opt/piper/

COPY backend/ ./backend/
COPY --from=frontend /build/dist ./frontend/dist
RUN install -d -o 10001 -g 10001 /data
USER 10001:10001
CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "8000"]
