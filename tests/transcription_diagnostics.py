"""Run in the app environment to exercise the actual endpoint with upstream faults."""
import asyncio
import io
import json
import math
import struct
import wave
from email.message import Message
from urllib.error import HTTPError, URLError
from unittest.mock import patch

from backend import main

buf = io.BytesIO()
with wave.open(buf, "wb") as wav:
    wav.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
    wav.writeframes(b"".join(struct.pack("<h", round(2000*math.sin(i*0.1))) for i in range(16000)))


class Recording:
    headers = {"content-type":"audio/wav"}

    async def stream(self):
        yield buf.getvalue()


async def test():
    main.app.state.asr_busy = False
    headers = Message()
    headers["Retry-After"] = "4"
    for failure, expected, status in (
        (HTTPError("https://example.test",401,"hidden",headers,None), "provider_auth",503),
        (HTTPError("https://example.test",429,"hidden",headers,None), "provider_rate_limit",429),
        (HTTPError("https://example.test",503,"hidden",headers,None), "provider_upstream",503),
        (TimeoutError(), "provider_timeout",504),
        (URLError("hidden"), "provider_network",503),
        (ValueError("hidden"), "provider_response_invalid",502),
    ):
        with patch.object(main.sarvam, "configured", return_value=True), patch.object(main.sarvam, "transcribe", side_effect=failure):
            with patch.object(main.log, "warning") as logged:
                result = await main.transcribe_audio(Recording(), "sarvam", "hi-IN")
                data = json.loads(result.body)["error"]
                meta = json.loads(logged.call_args.args[1])
                assert result.status_code == status and data["code"] == expected
                assert meta["provider"] == "sarvam" and meta["stage"] == "recognize"
                assert meta["audio_bytes"] == len(buf.getvalue()) and meta["audio_duration_ms"] == 1000
                assert data["request_id"] == meta["request_id"] == result.headers["x-request-id"]
                assert "hidden" not in str(meta)
                if status == 429:
                    assert result.headers["retry-after"] == "4"


asyncio.run(test())
print("PASS transcription endpoint classifications, request IDs, metadata and rate-limit delay")
