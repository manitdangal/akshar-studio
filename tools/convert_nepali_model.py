"""One-time setup: convert the fine-tuned Nepali-English Whisper model to faster-whisper format.

Model: ailabpvtltd/whisper-large-v3-turbo-nepali-english-codemix-asr (CC BY-NC 4.0, non-commercial use).
Needs a separate environment with:  pip install ctranslate2 transformers torch
Usage:  python tools/convert_nepali_model.py <models folder>
        (app from source: D:\caption\models   ·   .exe: %LOCALAPPDATA%\AksharStudio\models)
"""
import sys
from pathlib import Path

from ctranslate2.converters import TransformersConverter

REPO = "ailabpvtltd/whisper-large-v3-turbo-nepali-english-codemix-asr"
out = Path(sys.argv[1] if len(sys.argv) > 1 else "models") / "nepali-codemix"
TransformersConverter(REPO, copy_files=["tokenizer.json", "preprocessor_config.json"]).convert(
    str(out), quantization="float16", force=True)
print("Converted to", out)
