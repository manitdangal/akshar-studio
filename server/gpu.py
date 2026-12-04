"""One-click GPU setup: fetch NVIDIA's CUDA libraries (cuBLAS + cuDNN) from PyPI.

They are ~1.2 GB, so the app doesn't ship them; PCs with an NVIDIA card can
download them once into the app's data folder. Versions match what
ctranslate2 4.9 was tested with in this project.
"""
from __future__ import annotations

import json
import os
import shutil
import urllib.request
import zipfile
from pathlib import Path

from paths import DATA

CUDA_DIR = DATA / "cuda"
WHEELS = [("nvidia-cublas-cu12", "12.9.2.10"), ("nvidia-cudnn-cu12", "9.29.0.40")]


def add_dll_dir():
    if CUDA_DIR.is_dir():
        try:
            os.add_dll_directory(str(CUDA_DIR))
        except OSError:
            pass
        os.environ["PATH"] = str(CUDA_DIR) + os.pathsep + os.environ.get("PATH", "")


def libs_ok() -> bool:
    import ctypes

    try:
        ctypes.WinDLL("cublas64_12.dll")
        ctypes.WinDLL("cudnn64_9.dll")
        return True
    except OSError:
        return False


def _wheel_url(pkg: str, ver: str) -> tuple[str, int]:
    with urllib.request.urlopen(f"https://pypi.org/pypi/{pkg}/{ver}/json", timeout=30) as r:
        info = json.load(r)
    for f in info["urls"]:
        if f["filename"].endswith("win_amd64.whl"):
            return f["url"], int(f["size"])
    raise RuntimeError(f"No Windows wheel for {pkg} {ver}")


def setup():
    """Generator of progress events while downloading and unpacking the libraries."""
    CUDA_DIR.mkdir(parents=True, exist_ok=True)
    tmp = DATA / "cuda_dl"
    tmp.mkdir(exist_ok=True)
    plan = [(pkg, ver, *_wheel_url(pkg, ver)) for pkg, ver in WHEELS]
    total = sum(p[3] for p in plan)
    done = 0
    for pkg, ver, url, size in plan:
        whl = tmp / f"{pkg}-{ver}.whl"
        if not (whl.exists() and whl.stat().st_size == size):
            with urllib.request.urlopen(url, timeout=60) as r, whl.open("wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
                    done += len(chunk)
                    yield {"type": "progress", "progress": done / total, "message": f"Downloading {pkg}…"}
        else:
            done += size
        yield {"type": "progress", "progress": done / total, "message": f"Unpacking {pkg}…"}
        with zipfile.ZipFile(whl) as z:
            for name in z.namelist():
                if name.lower().endswith(".dll") and "/bin/" in name:
                    with z.open(name) as src, (CUDA_DIR / Path(name).name).open("wb") as dst:
                        shutil.copyfileobj(src, dst)
        whl.unlink(missing_ok=True)
    shutil.rmtree(tmp, ignore_errors=True)
    add_dll_dir()
    yield {"type": "done", "ok": libs_ok()}
