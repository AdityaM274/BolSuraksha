"""Exercise the live same-origin app and actual local speech engines."""

import io
import json
import os
import re
import time
from pathlib import Path
from sys import argv
import wave
from urllib.error import HTTPError
from urllib.request import Request, urlopen

origin = os.environ.get("BOLSURAKSHA_URL", "http://127.0.0.1:3000")


def request(path, body=None, content_type=None, status=200):
    headers = {"Content-Type": content_type} if content_type else {}
    try:
        result = urlopen(Request(origin + path, data=body, headers=headers), timeout=60)
    except HTTPError as error:
        result = error
    with result:
        assert result.status == status, (path, result.status, result.read())
        return result.headers.get_content_type(), result.read()


assert json.loads(request("/api/health")[1]) == {"status": "ok", "version": "0.2.0"}
content_type, html = request("/")
assert content_type == "text/html"
assert b' <h1 lang="en">BolSuraksha</h1>'.strip() in html
assert b"speech-status" in html
for extension in (b"js", b"css"):
    match = re.search(rb'["\'](/assets/[^"\']+\.' + extension + rb')["\']', html)
    assert match and request(match[1].decode())[1]
request("/api/unknown", status=404)
print("PASS health, home, JS/CSS and unknown API route")

for _ in range(60):
    capabilities = json.loads(request("/api/capabilities")[1])
    if capabilities["model_status"] == "ready" and capabilities["tts_available"]:
        break
    time.sleep(1)
assert {key: capabilities[key] for key in ("mode", "asr_available", "tts_available", "model_status", "locales")} == {
    "mode": "local", "asr_available": True, "tts_available": True,
    "model_status": "ready", "locales": ["hi-IN"],
}, capabilities
print("PASS local Hindi capabilities ready")

phrase = "नमस्ते। मेरा नाम रवि है। आज हम हिंदी में बात कर रहे हैं।"
synthesis = "/api/speech/synthesize"
recognition = "/api/speech/transcribe"
content_type, audio = request(synthesis, json.dumps({"text": phrase}).encode(), "application/json")
assert content_type == "audio/wav"
with wave.open(io.BytesIO(audio)) as wav:
    frames = wav.readframes(wav.getnframes())
    duration = len(frames) / (wav.getsampwidth() * wav.getnchannels() * wav.getframerate())
    assert 2 < duration < 20
    assert any(frames)
print(f"PASS Piper generated {duration:.2f} s of Hindi audio")

# An optional public Hindi WAV fixture measures recognition of a real speaker.
if len(argv) > 1:
    recording = Path(argv[1]).read_bytes()
    for label in ("first", "warm"):
        result = json.loads(request(recognition, recording, "audio/wav")[1])
        assert result["provider"] == "faster-whisper" and result["language"] == "hi"
        assert "मेरा नाम" in result["text"] and any(word in result["text"] for word in ("हिंदी", "हिन्दी")), result
        print(f"PASS {label} public Hindi recording endpoint {result['processing_ms']} ms")

silence = io.BytesIO()
with wave.open(silence, "wb") as wav:
    wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    wav.writeframes(bytes(32000))
assert json.loads(request(recognition, silence.getvalue(), "audio/wav", 422)[1])["error"]["code"] == "no_speech"
assert json.loads(request(recognition, b"wrong", "audio/wav", 400)[1])["error"]["code"] == "invalid_audio"
request(recognition, b"wrong", "text/plain", 415)
request(recognition, bytes(2 * 1024 * 1024 + 1), "audio/wav", 413)
long_clip = io.BytesIO()
with wave.open(long_clip, "wb") as wav:
    wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    wav.writeframes(bytes(22 * 32000))
assert json.loads(request(recognition, long_clip.getvalue(), "audio/wav", 413)[1])["error"]["code"] == "audio_too_long"
request(synthesis, b'{"text":" "}', "application/json", 422)
print("PASS silence, malformed audio, MIME, size, duration and empty playback rejection")
