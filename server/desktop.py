"""Akshar Studio desktop app: the editor in a native window (Edge WebView2), no browser needed."""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request

# A windowed .exe has no console: give libraries that print somewhere harmless to write.
if sys.stdout is None or sys.stderr is None:
    from paths import DATA

    _log = open(DATA / "akshar.log", "a", encoding="utf-8", buffering=1)
    sys.stdout = sys.stdout or _log
    sys.stderr = sys.stderr or _log

import webview  # noqa: E402

import app as server  # noqa: E402


class Api:
    """Functions the web UI can call through window.pywebview.api."""

    def __init__(self):
        self._window = None

    def save_file(self, name: str):
        r = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name,
                                           file_types=("Video (*.mp4)", "All files (*.*)"))
        if not r:
            return None
        return r if isinstance(r, str) else r[0]

    def save_text(self, name: str, text: str):
        r = self._window.create_file_dialog(webview.FileDialog.SAVE, save_filename=name,
                                           file_types=("Subtitles (*.srt)", "All files (*.*)"))
        if not r:
            return None
        path = r if isinstance(r, str) else r[0]
        with open(path, "w", encoding="utf-8") as f:
            f.write(text)
        return path

    def reveal(self, path: str):
        subprocess.Popen(["explorer", "/select,", os.path.normpath(path)])


def free_port(preferred: int = 47860) -> int:
    # A fixed port keeps the same web origin, so saved settings (localStorage) survive restarts.
    for p in (preferred, 0):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", p))
                return s.getsockname()[1]
            except OSError:
                continue
    raise RuntimeError("no free port")


def main():
    port = free_port()
    threading.Thread(target=server.serve, args=(port,), daemon=True).start()
    url = f"http://127.0.0.1:{port}/"
    for _ in range(100):  # wait for the server (max ~10 s)
        try:
            urllib.request.urlopen(url + "api/info", timeout=1)
            break
        except Exception:
            time.sleep(0.1)
    api = Api()
    api._window = webview.create_window("Akshar Studio", url, js_api=api, width=1480, height=920,
                                       min_size=(1100, 700), background_color="#0b0c0f")
    from paths import DATA

    # Own WebView2 profile folder: keeps localStorage (your dictionary) and never clashes with other apps.
    webview.start(private_mode=False, storage_path=str(DATA / "webview"))


if __name__ == "__main__":
    main()
