"""Optional Sarvam REST provider. Secrets and error bodies stay on the server."""
import base64
import io
import json
import os
import wave
from urllib.request import Request, urlopen
from uuid import uuid4

from backend import public_demo
from backend.speech import SAMPLE_RATE


def configured():
    return bool(os.environ.get("SARVAM_API_KEY", "").strip())


def post(path, payload, content_type):
    request = Request(
        "https://api.sarvam.ai/" + path, data=payload, headers={
            "api-subscription-key": os.environ["SARVAM_API_KEY"],
            "Content-Type": content_type,
            "Accept": "application/json",
        },
    )
    public_demo.spend()
    with urlopen(request, timeout=25) as response:
        data = response.read(6_000_001)
    if len(data) > 6_000_000:
        raise ValueError("Speech response exceeds limit")
    return json.loads(data)


def transcribe(waveform, language):
    wav = io.BytesIO()
    with wave.open(wav, "wb") as output:
        output.setparams((1, 2, SAMPLE_RATE, 0, "NONE", "not compressed"))
        output.writeframes((waveform.clip(-1, 1) * 32767).astype("<i2").tobytes())
    boundary = uuid4().hex
    fields = {"model": "saaras:v4", "language_code": language, "mode": "codemix" if language != "en-IN" else "transcribe"}
    body = bytearray()
    for name, value in fields.items():
        body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{name}\"\r\n\r\n{value}\r\n".encode())
    body.extend(f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n".encode())
    body.extend(wav.getvalue())
    body.extend(f"\r\n--{boundary}--\r\n".encode())
    result = post("speech-to-text", bytes(body), f"multipart/form-data; boundary={boundary}")
    text = result["transcript"]
    if not isinstance(text, str) or len(text) > 4000:
        raise ValueError("Invalid transcript")
    return text.strip()


def synthesize(text, language):
    payload = json.dumps({
        "text": text, "language_code": language, "model": "bulbul:v3",
        "speaker": "shubh", "output_audio_codec": "wav",
    }).encode()
    data = base64.b64decode(post("text-to-speech", payload, "application/json")["audios"][0], validate=True)
    with wave.open(io.BytesIO(data)) as wav:
        if wav.getnframes() <= 0:
            raise ValueError("Empty WAV from voice provider")
    return data
