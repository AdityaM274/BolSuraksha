import asyncio
import io
import json
import logging
import os
import re
import wave
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from math import ceil
from pathlib import Path
from typing import Literal
from time import perf_counter
from urllib.error import HTTPError, URLError
from uuid import uuid4

from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import sarvam
from backend import public_demo
from backend.locales import LOCAL_LOCALES, SARVAM_LOCALES, SpeechLocale
from backend.speech import AudioError, diagnostics, prepare_audio, transcribe
from backend.training import initialize, router

MODEL_PATH = Path(os.environ.get("BOLSURAKSHA_MODEL_PATH", "/opt/whisper-turbo"))
AUDIO_FORMATS = {"audio/webm": "matroska", "audio/ogg": "ogg", "audio/mp4": "mov", "audio/wav": "wav"}
VOICES = {"hi-IN": Path("/opt/piper/hi_IN-rohan-medium.onnx"), "en-IN": Path("/opt/piper/en_US-lessac-medium.onnx")}
Provider = Literal["local", "sarvam"]
MAX_BYTES = 2 * 1024 * 1024
log = logging.getLogger("uvicorn.error")


def load_model(app: FastAPI) -> None:
    started = perf_counter()
    try:
        from faster_whisper import WhisperModel

        app.state.model = WhisperModel(
            str(MODEL_PATH), device="cpu", compute_type="int8", cpu_threads=4,
            local_files_only=True,
        )
        app.state.model_status = "ready"
        log.info("Local speech model loaded in %.2f s", perf_counter() - started)
    except Exception:
        app.state.model_status = "unavailable"
        log.error("Local speech model could not be loaded")


def synthesize(voice, text: str) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        voice.synthesize_wav(text, wav)
    return output.getvalue()


def load_voice(app: FastAPI, locale: str) -> None:
    started = perf_counter()
    try:
        from piper import PiperVoice

        voice = PiperVoice.load(str(VOICES[locale]))
        if len(synthesize(voice, "नमस्ते।" if locale == "hi-IN" else "Hello.")) <= 44:
            raise RuntimeError("Voice startup produced no audio")
        app.state.tts[locale] = voice
        log.info("Local Piper voice %s ready in %.2f s", locale, perf_counter() - started)
    except Exception as exc:
        log.error("Local Piper voice %s could not be loaded (%s)", locale, type(exc).__name__)

def load_voices(app: FastAPI) -> None:
    for locale in VOICES:
        load_voice(app, locale)


@asynccontextmanager
async def lifespan(app: FastAPI):
    await asyncio.to_thread(initialize)
    app.state.model = None
    app.state.model_status = "loading" if MODEL_PATH.is_dir() else "unavailable"
    app.state.tts = {}
    app.state.asr_busy = False
    app.state.tts_busy = False
    if public_demo.ENABLED:
        yield
        return
    loader = asyncio.create_task(asyncio.to_thread(load_model, app)) if MODEL_PATH.is_dir() else None
    voice_loader = asyncio.create_task(asyncio.to_thread(load_voices, app))
    try:
        yield
    finally:
        if loader is not None:
            await loader
        await voice_loader


app = FastAPI(title="BolSuraksha", version="0.2.0", lifespan=lifespan)
app.include_router(router)
frontend = Path(__file__).resolve().parents[1] / "frontend" / "dist"


def error(status: int, code: str, message: str, retryable: bool = False) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": code, "message": message, "retryable": retryable}},
        status_code=status,
    )


@app.middleware("http")
async def protect_local_requests(request: Request, call_next):
    if public_demo.ENABLED:
        return await public_demo.protect(request, call_next)
    # Compose exposes a local shared installation with one supervisor database.
    api = request.scope["path"].startswith("/api/")
    origin = request.headers.get("origin")
    browser_site = request.headers.get("sec-fetch-site")
    host = request.headers.get("host", "")
    expected_origin = f"{request.scope['scheme']}://{host.lower()}"
    if not re.fullmatch(r"(?:localhost|127\.0\.0\.1|\[::1\])(?::[0-9]{1,5})?", host, re.I):
        response = error(403, "local_host_required", "Open BolSuraksha from its local address.")
    elif api and ((origin is not None and origin.lower() != expected_origin)
                  or browser_site in ("same-site", "cross-site")):
        response = error(403, "same_origin_required", "Open the app directly to use its local API.")
    else:
        response = await call_next(request)
    if api:
        response.headers["Cache-Control"] = "private, no-store"
    return response


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "version": app.version}


@app.get("/api/capabilities")
def capabilities() -> dict:
    return {
        "mode": "public_demo" if public_demo.ENABLED else "local",
        "asr_available": app.state.model_status == "ready",
        "tts_available": "hi-IN" in app.state.tts,
        "voice_locales": sorted(app.state.tts),
        "sarvam_configured": sarvam.configured(),
        "conversation_locales": SARVAM_LOCALES if sarvam.configured() else [],
        "model_status": app.state.model_status,
        "locales": ["hi-IN"] if app.state.model_status == "ready" or app.state.tts else [],
    }


@app.post("/api/speech/transcribe")
async def transcribe_audio(request: Request, provider: Provider = "local", locale: SpeechLocale = "hi-IN"):
    if public_demo.ENABLED and provider != "sarvam":
        return error(503, "local_unavailable", "Local recognition is unavailable in the public demo.")
    request_id = uuid4().hex
    started = perf_counter()
    stage = "upload"
    audio = io.BytesIO()
    audio_size = 0
    waveform = None

    def failure(status, code, message, retryable=False, upstream=None, retry_after=None):
        log.warning("transcription_failure %s", json.dumps({
            "request_id":request_id, "provider":provider, "stage":stage, "locale":locale,
            "category":code, "upstream_status":upstream, "audio_bytes":audio_size,
            "audio_duration_ms":round(len(waveform) / 16) if waveform is not None else None,
            "elapsed_ms":round((perf_counter()-started)*1000),
        }))
        response = JSONResponse({"error":{"code":code, "message":message,
            "retryable":retryable, "request_id":request_id}}, status_code=status)
        response.headers["X-Request-ID"] = request_id
        if retry_after:
            response.headers["Retry-After"] = retry_after
        return response

    content_type = request.headers.get("content-type", "").split(";", 1)[0]
    if content_type not in AUDIO_FORMATS:
        return failure(415, "unsupported_audio", "Use a supported browser recording or WAV.")
    if provider == "sarvam" and not sarvam.configured():
        return failure(503, "enhanced_unavailable", "Enhanced speech is not configured.")
    if provider == "local" and locale not in LOCAL_LOCALES:
        return failure(422, "local_locale_unavailable", "This language requires enhanced recognition.")
    if provider == "local" and app.state.model_status != "ready":
        return failure(503, "asr_unavailable", "Local transcription is unavailable.")
    if app.state.asr_busy:
        return failure(429, "speech_busy", "Another clip is processing.", True, retry_after="1")
    app.state.asr_busy = True
    try:
        async with asyncio.timeout(10):
            async for chunk in request.stream():
                audio_size += len(chunk)
                if audio_size > MAX_BYTES:
                    return failure(413, "audio_too_large", "Record a shorter clip.")
                audio.write(chunk)
        audio.seek(0)
        stage = "decode"
        waveform = await asyncio.to_thread(prepare_audio, audio, AUDIO_FORMATS[content_type])
        stage = "recognize"
        text = (await asyncio.to_thread(sarvam.transcribe, waveform, locale) if provider == "sarvam"
                else await asyncio.to_thread(transcribe, waveform, app.state.model, locale))
        if not text:
            raise AudioError(422, "no_speech", "No clear speech was heard.")
    except HTTPException as exc:
        return error(exc.status_code, exc.detail["code"], exc.detail["message"], exc.detail["retryable"])
    except HTTPError as exc:
        if public_demo.ENABLED and exc.code == 402:
            exc.close()
            return error(503, "demo_credits", "Speech service credits are exhausted.")
        upstream = exc.code
        retry_after = exc.headers.get("Retry-After", "") if exc.headers else ""
        exc.close()
        if upstream in (401, 403):
            return failure(503, "provider_auth", "Remote recognition is unavailable.", upstream=upstream)
        if upstream == 429:
            if not (retry_after.isascii() and retry_after.isdigit() and len(retry_after) <= 8):
                try:
                    wait = parsedate_to_datetime(retry_after) - datetime.now(timezone.utc)
                    retry_after = str(max(1, ceil(wait.total_seconds())))
                except (ValueError, TypeError, OverflowError):
                    retry_after = "5"
            return failure(429, "provider_rate_limit", "Remote recognition is busy.", True, upstream, retry_after)
        if upstream in (400, 413, 415, 422):
            return failure(422, "provider_audio_rejected", "Remote recognition rejected this recording.", upstream=upstream)
        if upstream in (408, 504):
            return failure(504, "provider_timeout", "Remote recognition took too long.", True, upstream)
        return failure(503, "provider_upstream", "Remote recognition was unavailable.", upstream >= 500, upstream)
    except TimeoutError:
        return (failure(408, "upload_timeout", "The recording upload timed out.", True) if stage == "upload"
                else failure(504, "provider_timeout", "Recognition took too long.", True))
    except AudioError as exc:
        return failure(exc.status, exc.code, str(exc))
    except (URLError, ConnectionError) as exc:
        if isinstance(getattr(exc, "reason", None), TimeoutError):
            return failure(504, "provider_timeout", "Remote recognition took too long.", True)
        return failure(503, "provider_network", "Could not reach remote recognition.", True)
    except (ValueError, TypeError, KeyError, AttributeError):
        return failure(502, "provider_response_invalid", "Recognition returned an invalid response.")
    except Exception:
        return failure(503, "transcription_failed", "Recognition could not process the recording.")
    finally:
        app.state.asr_busy = False
    return JSONResponse({"text":text, "language":locale[:2], "provider":"sarvam" if provider == "sarvam" else "faster-whisper",
                         "processing_ms":round((perf_counter()-started)*1000), "audio":diagnostics(waveform)},
                        headers={"X-Request-ID":request_id})


class Playback(BaseModel):
    text: str = Field(min_length=1, max_length=500)
    locale: SpeechLocale = "hi-IN"
    provider: Provider = "local"


@app.post("/api/speech/synthesize")
async def synthesize_audio(payload: Playback):
    if not payload.text.strip():
        return error(422, "empty_text", "Enter text to play.")
    voice = app.state.tts.get(payload.locale)
    if payload.provider == "sarvam" and not sarvam.configured():
        return error(503, "enhanced_unavailable", "Enhanced playback is not configured.", True)
    if payload.provider == "local" and voice is None:
        return error(503, "tts_unavailable", "Local playback is unavailable.", True)
    if app.state.tts_busy:
        return error(429, "speech_busy", "Playback generation is busy. Try again.", True)
    app.state.tts_busy = True
    try:
        wav = (await asyncio.to_thread(sarvam.synthesize, payload.text, payload.locale) if payload.provider == "sarvam"
               else await asyncio.to_thread(synthesize, voice, payload.text))
    except HTTPException as exc:
        return error(exc.status_code, exc.detail["code"], exc.detail["message"], exc.detail["retryable"])
    except HTTPError as exc:
        exc.close()
        if public_demo.ENABLED and exc.code == 402:
            return error(503, "demo_credits", "Speech service credits are exhausted.")
        if public_demo.ENABLED and exc.code == 429:
            return error(429, "provider_rate_limit", "Speech service is temporarily busy.", True)
        if public_demo.ENABLED and exc.code in (401, 403):
            return error(503, "provider_auth", "Speech service is unavailable.")
        return error(503, "enhanced_failed", "Playback could not be generated. Try again.", True)
    except Exception:
        log.error("Speech synthesis failed provider=%s locale=%s", payload.provider, payload.locale)
        return error(503, "enhanced_failed" if payload.provider == "sarvam" else "playback_failed", "Playback could not be generated. Try again.", True)
    finally:
        app.state.tts_busy = False
    return Response(wav, media_type="audio/wav", headers={"Cache-Control": "no-store", "X-Speech-Provider": ("sarvam" if payload.provider == "sarvam" else "piper-rohan" if payload.locale == "hi-IN" else "piper-lessac")})


@app.get("/", include_in_schema=False)
def home() -> FileResponse:
    return FileResponse(frontend / "index.html")


app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="assets")
