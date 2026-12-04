# PyInstaller build for Akshar Studio:  .venv\Scripts\pyinstaller akshar.spec
import shutil
from PyInstaller.utils.hooks import collect_data_files, collect_dynamic_libs

ffmpeg = shutil.which("ffmpeg")
ffprobe = shutil.which("ffprobe")

a = Analysis(
    ["server/desktop.py"],
    pathex=["server"],
    binaries=collect_dynamic_libs("ctranslate2") + [(ffmpeg, "bin"), (ffprobe, "bin")],
    datas=[("web", "web"), ("fonts", "fonts")] + collect_data_files("faster_whisper"),
    hiddenimports=["uvicorn.logging", "uvicorn.loops.auto", "uvicorn.protocols.http.auto",
                   "uvicorn.protocols.websockets.auto", "uvicorn.lifespan.on", "webview.platforms.edgechromium"],
    excludes=["nvidia", "tkinter", "matplotlib", "IPython", "pytest"],
)
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, [], exclude_binaries=True, name="AksharStudio", console=False,
          icon="assets/icon.ico", version=None)
coll = COLLECT(exe, a.binaries, a.datas, name="AksharStudio")
