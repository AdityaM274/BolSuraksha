import io

import av
import numpy as np

SAMPLE_RATE = 16_000
MAX_SAMPLES = 21 * SAMPLE_RATE
MAX_TOKENS = 256


class AudioError(ValueError):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code


def decode(source: io.BytesIO, format_name: str) -> np.ndarray:
    samples = []
    sample_count = 0
    resampler = av.AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
    try:
        with av.open(source, format=format_name, options={"protocol_whitelist": "file", "max_streams": "2"}) as container:
            if not container.streams.audio:
                raise AudioError(400, "invalid_audio", "The recording contains no audio track.")
            for frame in container.decode(audio=0):
                for output in resampler.resample(frame):
                    sample_count += output.samples
                    if sample_count > MAX_SAMPLES:
                        raise AudioError(413, "audio_too_long", "Keep recordings under 20 seconds.")
                    samples.append(output.to_ndarray().ravel())
            samples.extend(output.to_ndarray().ravel() for output in resampler.resample(None))
    except (av.FFmpegError, EOFError, ValueError) as exc:
        if isinstance(exc, AudioError):
            raise
        raise AudioError(400, "invalid_audio", "The recording could not be decoded.") from exc
    if not samples:
        raise AudioError(422, "no_speech", "No speech was heard. Try speaking closer to the microphone.")
    return np.concatenate(samples)


def prepare_audio(source: io.BytesIO, format_name: str):
    waveform = decode(source, format_name)
    if not np.isfinite(waveform).all():
        raise AudioError(400, "invalid_audio", "The recording could not be decoded.")
    if np.max(np.abs(waveform)) < 0.005:
        raise AudioError(422, "no_speech", "No speech was heard. Try speaking closer to the microphone.")
    return waveform


def diagnostics(waveform):
    return {"sample_rate": SAMPLE_RATE, "duration_ms": round(waveform.size * 1000 / SAMPLE_RATE),
            "peak": round(float(np.max(np.abs(waveform))), 4),
            "rms": round(float(np.sqrt(np.mean(np.square(waveform)))), 4),
            "near_full_scale_ratio": round(float(np.mean(np.abs(waveform) >= 0.99)), 5)}


def transcribe(waveform, model, language="hi-IN") -> str:
    segments, _ = model.transcribe(
        waveform, language=language[:2], task="transcribe", beam_size=3, vad_filter=True,
        condition_on_previous_text=False, without_timestamps=True,
        temperature=0.0, max_new_tokens=MAX_TOKENS,
    )
    segments = list(segments)
    if any(len(segment.tokens) >= MAX_TOKENS or segment.compression_ratio > 2.4 for segment in segments):
        raise AudioError(422, "unclear_speech", "The transcript was unclear. Try a shorter recording in a quieter place.")
    text = " ".join(segment.text.strip() for segment in segments).strip()
    if not text or text.endswith("\ufffd"):
        raise AudioError(422, "no_speech", "No clear speech was heard. Try again somewhere quieter.")
    return text
