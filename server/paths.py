"""Where things live, both when run from source and inside the packaged .exe."""
import os
import shutil
import subprocess
import sys
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
# Read-only app resources (web UI, fonts, bundled ffmpeg).
RES = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent))
# Writable data (projects, downloaded models).
if FROZEN:
    DATA = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "AksharStudio"
else:
    DATA = Path(__file__).resolve().parent.parent
DATA.mkdir(parents=True, exist_ok=True)


def _tool(name: str) -> str:
    bundled = RES / "bin" / f"{name}.exe"
    if bundled.exists():
        return str(bundled)
    found = shutil.which(name)
    if not found:
        raise SystemExit(f"{name} not found. Install ffmpeg and add it to PATH.")
    return found


FFMPEG = _tool("ffmpeg")
FFPROBE = _tool("ffprobe")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)  # no console flashes in the .exe
