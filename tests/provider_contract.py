"""Sarvam contract test. HTTP is mocked and no credentials leave the process."""
import base64
import io
import json
import os
import wave
from unittest.mock import patch

import numpy as np

from backend import sarvam

fixture = io.BytesIO()
with wave.open(fixture, "wb") as wav:
    wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    wav.writeframes(b"\x10\x00" * 1600)


def fake_open(request, timeout):
    assert request.get_header("Api-subscription-key") == "test-only"
    assert timeout == 25
    if request.full_url.endswith("/speech-to-text"):
        assert b"saaras:v4" in request.data and b"hi-IN" in request.data and b"codemix" in request.data
        assert b"RIFF" in request.data and b"\r\n" in request.data
        output = {"transcript":"fixture"}
    else:
        assert json.loads(request.data) == {"text":"Hello","language_code":"en-IN","model":"bulbul:v3","speaker":"shubh","output_audio_codec":"wav"}
        output = {"audios":[base64.b64encode(fixture.getvalue()).decode()]}
    return io.BytesIO(json.dumps(output).encode())


with patch.dict(os.environ, {"SARVAM_API_KEY":"test-only"}), patch.object(sarvam, "urlopen", fake_open):
    assert sarvam.transcribe(np.zeros(1600), "hi-IN") == "fixture"
    assert sarvam.synthesize("Hello", "en-IN") == fixture.getvalue()
print("PASS mocked Sarvam REST request and response contracts")
