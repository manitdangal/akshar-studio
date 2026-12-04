"""Akshar Studio - local video + caption editor backend.

FastAPI server used by the desktop window (desktop.py) or a browser:
  * projects with several media files and a timeline of clips
  * live transcription of the timeline audio (faster-whisper, streamed)
  * export: cuts/joins clips, fits them to the canvas, burns styled captions (ASS)
Everything runs on this PC.
"""
from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import threading
import uuid
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from paths import RES, DATA, FFMPEG, FFPROBE, NO_WINDOW
from asr import transcribe_stream, device_info
from ass import build_ass

PROJECTS = DATA / "projects"
FONTS = RES / "fonts"
WEB = RES / "web"
PROJECTS.mkdir(parents=True, exist_ok=True)

app = FastAPI(title="Akshar Studio")
_export_jobs: dict[str, dict] = {}
_lock = threading.Lock()


def run(cmd, **kw):
    return subprocess.run(cmd, capture_output=True, text=True, creationflags=NO_WINDOW, **kw)


def _pdir(pid: str) -> Path:
    if not pid or any(c not in "0123456789abcdef" for c in pid):
        raise HTTPException(400, "bad project id")
    d = PROJECTS / pid
    if not d.is_dir():
        raise HTTPException(404, "project not found")
    return d


def _load(d: Path) -> dict:
    return json.loads((d / "project.json").read_text(encoding="utf-8"))


def _save(d: Path, meta: dict):
    tmp = d / "project.json.tmp"
    tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    tmp.replace(d / "project.json")


def _probe(path: Path) -> dict:
    out = run([FFPROBE, "-v", "error", "-show_entries",
               "stream=codec_type,width,height:format=duration", "-of", "json", str(path)])
    info = json.loads(out.stdout or "{}")
    streams = info.get("streams") or []
    v = next((s for s in streams if s.get("codec_type") == "video"), None)
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    return {
        "width": int(v.get("width") or 0) if v else 0,
        "height": int(v.get("height") or 0) if v else 0,
        "duration": float((info.get("format") or {}).get("duration") or 0),
        "hasVideo": v is not None,
        "hasAudio": a is not None,
    }


# ---------------------------------------------------------------- projects

@app.get("/api/info")
def api_info():
    return device_info()


@app.get("/api/gpu/setup")
def gpu_setup():
    import gpu

    def events():
        try:
            for ev in gpu.setup():
                yield f"data: {json.dumps(ev)}\n\n"
        except Exception as e:
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.get("/api/models")
def local_models():
    from asr import MODELS_DIR
    return [d.name for d in MODELS_DIR.iterdir() if (d / "model.bin").exists()] if MODELS_DIR.is_dir() else []


@app.get("/api/projects")
def list_projects():
    items = []
    for d in sorted(PROJECTS.iterdir(), key=lambda p: p.stat().st_mtime, reverse=True):
        if (d / "project.json").exists():
            m = _load(d)
            items.append({"id": d.name, "name": m.get("name"), "clips": len(m.get("clips", []))})
    return items


@app.post("/api/projects")
async def create_project(request: Request):
    body = await request.json()
    pid = uuid.uuid4().hex[:12]
    d = PROJECTS / pid
    (d / "media").mkdir(parents=True)
    meta = {"name": body.get("name") or "Untitled", "canvas": {"w": 1080, "h": 1920, "auto": True, "fit": "fit", "bg": "#000000"},
            "media": [], "clips": [], "captions": [], "texts": [], "style": None, "settings": {}}
    _save(d, meta)
    return {"id": pid, **meta}


@app.get("/api/project/{pid}")
def get_project(pid: str):
    return {"id": pid, **_load(_pdir(pid))}


@app.put("/api/project/{pid}")
async def save_project(pid: str, request: Request):
    d = _pdir(pid)
    body = await request.json()
    with _lock:
        meta = _load(d)
        for k in ("name", "canvas", "clips", "captions", "texts", "style", "settings"):
            if k in body:
                meta[k] = body[k]
        _save(d, meta)
    return {"ok": True}


@app.delete("/api/project/{pid}")
def delete_project(pid: str):
    shutil.rmtree(_pdir(pid), ignore_errors=True)
    return {"ok": True}


@app.post("/api/project/{pid}/media")
async def add_media(pid: str, file: UploadFile = File(...)):
    d = _pdir(pid)
    mid = uuid.uuid4().hex[:8]
    ext = Path(file.filename or "video.mp4").suffix.lower() or ".mp4"
    src = d / "media" / f"{mid}{ext}"
    with src.open("wb") as f:
        shutil.copyfileobj(file.file, f)
    info = _probe(src)
    if not info["hasVideo"] or info["duration"] <= 0:
        src.unlink(missing_ok=True)
        raise HTTPException(400, "This file has no video stream ffmpeg can read.")
    # 16 kHz mono audio for speech recognition (silence if the clip has no audio).
    wav = d / "media" / f"{mid}.wav"
    if info["hasAudio"]:
        r = run([FFMPEG, "-y", "-v", "error", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", str(wav)])
    else:
        r = run([FFMPEG, "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono",
                 "-t", str(info["duration"]), str(wav)])
    if r.returncode != 0:
        raise HTTPException(400, f"Could not read audio: {r.stderr[-300:]}")
    # Filmstrip for the timeline: one frame every `interval` seconds, 72 px tall.
    n = max(1, min(400, math.ceil(info["duration"])))
    interval = info["duration"] / n
    th = 72
    tw = max(16, round(th * info["width"] / max(1, info["height"])))
    run([FFMPEG, "-y", "-v", "error", "-i", str(src), "-vf",
         f"fps=1/{interval:.4f},scale={tw}:{th},tile={n}x1", "-frames:v", "1", "-q:v", "5",
         str(d / "media" / f"{mid}_strip.jpg")])
    media = {"id": mid, "file": src.name, "name": file.filename, **info,
             "strip": {"n": n, "interval": interval, "w": tw, "h": th}}
    with _lock:
        meta = _load(d)
        meta["media"].append(media)
        if meta["canvas"].get("auto") and len(meta["media"]) == 1:
            meta["canvas"].update({"w": info["width"] - info["width"] % 2, "h": info["height"] - info["height"] % 2})
        _save(d, meta)
    return {"media": media, "canvas": meta["canvas"]}


def _media(d: Path, mid: str) -> dict:
    m = next((m for m in _load(d)["media"] if m["id"] == mid), None)
    if not m:
        raise HTTPException(404, "media not found")
    return m


@app.get("/api/project/{pid}/media/{mid}")
def get_media(pid: str, mid: str):
    d = _pdir(pid)
    return FileResponse(d / "media" / _media(d, mid)["file"])


@app.get("/api/project/{pid}/media/{mid}/strip")
def get_strip(pid: str, mid: str):
    d = _pdir(pid)
    _media(d, mid)
    f = d / "media" / f"{mid}_strip.jpg"
    if not f.exists():
        raise HTTPException(404)
    return FileResponse(f, headers={"Cache-Control": "max-age=86400"})


# ---------------------------------------------------------------- captions

@app.get("/api/project/{pid}/transcribe")
def transcribe(pid: str, lang: str = "ne", model: str = "large-v3", task: str = "transcribe", full: bool = False):
    d = _pdir(pid)
    if lang not in ("ne", "hi", "en", "auto"):
        raise HTTPException(400, "lang must be ne, hi, en or auto")
    if task not in ("transcribe", "translate"):
        raise HTTPException(400, "bad task")
    meta = _load(d)
    clips = meta.get("clips") or []
    if not clips:
        raise HTTPException(400, "Add a clip to the timeline first.")
    pieces = [(d / "media" / f"{c['media']}.wav", c["in"], c["out"]) for c in clips]

    def events():
        try:
            for ev in transcribe_stream(pieces, lang, model, task, full):
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        except Exception as e:  # report to the UI instead of dropping the stream
            yield f"data: {json.dumps({'type': 'error', 'message': str(e)})}\n\n"

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.post("/api/project/{pid}/srt")
async def export_srt(pid: str, request: Request):
    _pdir(pid)
    body = await request.json()

    def ts(t):
        ms = int(round(t * 1000))
        return f"{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}"

    lines = []
    for i, c in enumerate(body["captions"], 1):
        lines += [str(i), f"{ts(c['s'])} --> {ts(c['e'])}", " ".join(w["t"] for w in c["words"]), ""]
    return JSONResponse({"srt": "\n".join(lines)})


# ---------------------------------------------------------------- export

_NVENC = None


def _has_nvenc() -> bool:
    r = subprocess.run([FFMPEG, "-hide_banner", "-f", "lavfi", "-i", "color=s=256x256:d=0.1",
                        "-c:v", "h264_nvenc", "-f", "null", "-"], capture_output=True, creationflags=NO_WINDOW)
    return r.returncode == 0


@app.post("/api/project/{pid}/export")
async def export(pid: str, request: Request):
    global _NVENC
    d = _pdir(pid)
    body = await request.json()
    meta = _load(d)
    clips = meta.get("clips") or []
    if not clips:
        raise HTTPException(400, "The timeline is empty.")
    media = {m["id"]: m for m in meta["media"]}
    cv = meta["canvas"]
    W, H = int(cv["w"]) // 2 * 2, int(cv["h"]) // 2 * 2
    fps = int(body.get("fps") or 30)
    (d / "captions.ass").write_text(build_ass(body.get("groups", []), W, H), encoding="utf-8-sig")

    used = list(dict.fromkeys(c["media"] for c in clips))
    inputs = []
    for mid in used:
        inputs += ["-i", f"media/{media[mid]['file']}"]
    bg = cv.get("bg", "#000000").lstrip("#")
    parts, labels = [], []
    for i, c in enumerate(clips):
        k = used.index(c["media"])
        m = media[c["media"]]
        if cv.get("fit") == "fill":
            fitf = f"scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H}"
        else:
            fitf = f"scale={W}:{H}:force_original_aspect_ratio=decrease,pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=0x{bg}"
        parts.append(f"[{k}:v]trim=start={c['in']:.3f}:end={c['out']:.3f},setpts=PTS-STARTPTS,{fitf},setsar=1,fps={fps},format=yuv420p[v{i}]")
        vol = float(c.get("vol", 1.0))
        dur = c["out"] - c["in"]
        if m.get("hasAudio"):
            parts.append(f"[{k}:a]atrim=start={c['in']:.3f}:end={c['out']:.3f},asetpts=PTS-STARTPTS,"
                         f"aresample=48000,aformat=channel_layouts=stereo,volume={vol:.2f},apad=whole_dur={dur:.3f}[a{i}]")
        else:
            parts.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{dur:.3f}[a{i}]")
        labels.append(f"[v{i}][a{i}]")
    # Filter option escaping: forward slashes, and the drive colon escaped (D\:/...).
    fonts_abs = str(FONTS).replace("\\", "/").replace(":", r"\:")
    parts.append(f"{''.join(labels)}concat=n={len(clips)}:v=1:a=1[cv][ca]")
    parts.append(f"[cv]ass=captions.ass:fontsdir='{fonts_abs}'[outv]")
    graph = ";\n".join(parts)
    (d / "graph.txt").write_text(graph, encoding="utf-8")

    if _NVENC is None:
        _NVENC = _has_nvenc()
    q = body.get("quality", "high")
    if _NVENC:
        enc = ["-c:v", "h264_nvenc", "-preset", "p5", "-cq", {"high": "19", "medium": "24"}.get(q, "19"), "-b:v", "0"]
    else:
        enc = ["-c:v", "libx264", "-preset", "medium", "-crf", {"high": "18", "medium": "23"}.get(q, "18")]
    total = sum(c["out"] - c["in"] for c in clips)
    cmd = [FFMPEG, "-y", "-v", "error", "-progress", "pipe:1", *inputs, "-/filter_complex", "graph.txt",
           "-map", "[outv]", "-map", "[ca]", *enc, "-pix_fmt", "yuv420p",
           "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "export.mp4"]
    job = {"progress": 0.0, "done": False, "error": None}
    _export_jobs[pid] = job

    def work():
        p = subprocess.Popen(cmd, cwd=d, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                             encoding="utf-8", errors="replace", creationflags=NO_WINDOW)
        err = []
        threading.Thread(target=lambda: err.extend(p.stderr), daemon=True).start()
        for line in p.stdout:
            if line.startswith("out_time_us=") and total:
                try:
                    job["progress"] = min(0.99, int(line.split("=")[1]) / 1e6 / total)
                except ValueError:
                    pass
        p.wait()
        if p.returncode != 0:
            job["error"] = "".join(err)[-600:] or f"ffmpeg exited with {p.returncode}"
        job["progress"] = 1.0
        job["done"] = True

    threading.Thread(target=work, daemon=True).start()
    return {"ok": True, "encoder": "nvenc" if _NVENC else "x264"}


@app.get("/api/project/{pid}/export/status")
def export_status(pid: str):
    _pdir(pid)
    return _export_jobs.get(pid, {"progress": 0, "done": False, "error": None})


@app.get("/api/project/{pid}/export/file")
def export_file(pid: str):
    d = _pdir(pid)
    f = d / "export.mp4"
    if not f.exists():
        raise HTTPException(404, "not exported yet")
    return FileResponse(f, filename=f"{_load(d).get('name') or 'video'}.mp4")


@app.post("/api/project/{pid}/export/save")
async def export_save(pid: str, request: Request):
    """Copy the finished export to a path chosen in the desktop app's save dialog."""
    d = _pdir(pid)
    target = Path((await request.json())["path"])
    shutil.copyfile(d / "export.mp4", target)
    return {"ok": True, "path": str(target)}


app.mount("/fonts", StaticFiles(directory=FONTS), name="fonts")
app.mount("/", StaticFiles(directory=WEB, html=True), name="web")


def serve(port: int):
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=port, log_level="warning", log_config=None)


if __name__ == "__main__":
    import webbrowser

    port = int(os.environ.get("PORT", "7860"))
    if not os.environ.get("NO_BROWSER"):
        threading.Timer(1.5, lambda: webbrowser.open(f"http://127.0.0.1:{port}")).start()
    serve(port)
