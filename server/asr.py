"""Speech-to-text with faster-whisper, streamed segment by segment."""
from __future__ import annotations

import glob
import os
import sys
from pathlib import Path

# Make pip-installed CUDA libraries (nvidia-cublas-cu12, nvidia-cudnn-cu12) visible on Windows.
_roots = [os.path.join(sys.prefix, "Lib", "site-packages"), getattr(sys, "_MEIPASS", "")]
for _bin in [b for r in _roots if r for b in glob.glob(os.path.join(r, "nvidia", "*", "bin"))]:
    try:
        os.add_dll_directory(_bin)
        os.environ["PATH"] = _bin + os.pathsep + os.environ.get("PATH", "")
    except OSError:
        pass

import gpu  # noqa: E402

gpu.add_dll_dir()

import ctranslate2  # noqa: E402
from faster_whisper import WhisperModel  # noqa: E402

from paths import DATA  # noqa: E402

MODELS_DIR = DATA / "models"
_cache: dict[tuple, WhisperModel] = {}

# Prompts nudge Whisper toward the right script and toward casual, mixed speech.
PROMPTS = {
    "ne": "नमस्ते साथीहरू, आज हामी यो भिडियोमा कुरा गर्छौं। के छ खबर? एकदम राम्रो।",
    "hi": "नमस्ते दोस्तों, आज इस वीडियो में हम बात करेंगे। क्या हाल है? बहुत बढ़िया।",
    "en": None,
    "auto": None,
}


def _read_wav(path: Path):
    # The upload step already wrote 16 kHz mono PCM; read it directly instead of
    # going through PyAV (whose API changes have broken faster-whisper's loader).
    import wave
    import numpy as np

    with wave.open(str(path), "rb") as w:
        data = w.readframes(w.getnframes())
    return np.frombuffer(data, dtype=np.int16).astype(np.float32) / 32768.0


def device_info() -> dict:
    gpu_found = ctranslate2.get_cuda_device_count() > 0
    ready = gpu_found and gpu.libs_ok()
    return {"cuda": ready, "gpuFound": gpu_found, "device": "GPU (CUDA)" if ready else "CPU"}


def _load(model: str) -> tuple[WhisperModel, str]:
    # A local folder in ./models/<name> (e.g. a converted Nepali fine-tune) wins over Hub names.
    local = MODELS_DIR / model
    name = str(local) if local.is_dir() else model
    attempts = []
    if ctranslate2.get_cuda_device_count() > 0 and gpu.libs_ok():
        attempts.append(("cuda", "float16"))
    attempts.append(("cpu", "int8"))
    last = None
    for device, ctype in attempts:
        key = (name, device, ctype)
        if key in _cache:
            return _cache[key], device
        try:
            m = WhisperModel(name, device=device, compute_type=ctype, download_root=str(MODELS_DIR / "_hub"))
            _cache[key] = m
            return m, device
        except Exception as e:  # missing CUDA DLLs etc. -> fall back to CPU
            last = e
    raise RuntimeError(f"Could not load model '{model}': {last}")


def _timeline_audio(pieces):
    """Join the [in, out] slices of each clip's 16 kHz audio: sample time == timeline time."""
    import numpy as np

    out = []
    for wav, t_in, t_out in pieces:
        a = _read_wav(wav)
        seg = a[int(t_in * 16000):int(t_out * 16000)]
        want = int((t_out - t_in) * 16000)
        if len(seg) < want:
            seg = np.pad(seg, (0, want - len(seg)))
        out.append(seg)
    return np.concatenate(out) if out else np.zeros(16000, dtype=np.float32)


# Fine-tuned for Nepali-English code-mixed speech (Nepali in Devanagari, English in Latin).
# Made with tools/convert_nepali_model.py; it was trained without prompts, so none is given.
CODEMIX = "nepali-codemix"


def transcribe_stream(pieces, lang: str, model: str, task: str, full: bool = False):
    yield {"type": "status", "message": f"Loading model {model}… (first time downloads it)"}
    m, device = _load(model)
    yield {"type": "status", "message": f"Transcribing on {device.upper()}…"}
    segments, info = m.transcribe(
        _timeline_audio(pieces),
        language=None if lang == "auto" else lang,
        task=task,
        word_timestamps=True,
        # Gentle voice detection: only long, clear silences are skipped ("full" skips nothing).
        vad_filter=not full,
        vad_parameters={"threshold": 0.3, "min_silence_duration_ms": 1200, "speech_pad_ms": 500},
        beam_size=5,
        initial_prompt=PROMPTS.get(lang) if task == "transcribe" and model != CODEMIX else None,
        condition_on_previous_text=False,  # avoids repetition loops on low-resource languages
    )
    yield {"type": "info", "language": info.language, "duration": info.duration}
    for seg in segments:
        words = [
            {"o": w.word.strip(), "s": round(w.start, 3), "e": round(w.end, 3)}
            for w in (seg.words or []) if w.word.strip()
        ]
        if not words:
            continue
        yield {"type": "segment", "s": round(seg.start, 3), "e": round(seg.end, 3), "words": words,
               "progress": min(1.0, seg.end / max(info.duration, 0.01))}
    yield {"type": "done"}
