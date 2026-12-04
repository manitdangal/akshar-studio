# Akshar Studio

**A light, local video editor with automatic Nepali, Hindi and English captions, including Nepanglish (Roman Nepali).**

Akshar Studio runs entirely on your PC. Import your clips, cut them on a CapCut-style timeline, generate captions from the speech, pick a template, and export an MP4 with the captions burned in.

## Features

- **Auto captions from speech** (OpenAI Whisper via [faster-whisper](https://github.com/SYSTRAN/faster-whisper)) for Nepali, Hindi and English, or English translation of Nepali/Hindi speech. Captions appear live while it listens.
- **Nepanglish / Hinglish:** one switch turns Devanagari captions into casual Roman script the way people type ("के छ खबर?" → "k cha khabar?"). A word dictionary handles English loanwords (फोन → phone). **Fix a word once and every copy of it is fixed**, and the app remembers your spelling.
- **Editing like CapCut:** multi-clip timeline with thumbnails, split (S), trim by dragging edges, drag to reorder, delete, clip volume, undo/redo, zoom, plus a text track and a caption track.
- **18 caption templates:** word highlight, word pop, word reveal, one-word-at-a-time, neon glow, boxes, comic and more. **9 text styles** for titles and labels.
- **25 fonts**, many with Devanagari (Poppins, Mukta, Khand, Kalam, Yatra One, Rozha One, Sarpanch…) and Latin display fonts (Anton, Bebas Neue, Bangers…).
- Drag captions and text on the video to place them. Canvas presets: 9:16, 16:9, 1:1, 4:5, with Fit/Fill.
- What you see in the preview is what gets exported (libass rendering with proper Devanagari shaping).
- Export MP4 (uses the NVIDIA hardware encoder when available) and SRT.

## Download (Windows)

Grab `AksharStudio-win64.zip` from [Releases](../../releases), unzip it, and run `AksharStudio.exe`. No install, no Python needed.

- **First caption run** downloads the speech model you pick, once (Large v3 is about 3 GB; Small is about 0.5 GB).
- **NVIDIA GPU?** Click **⚡ Enable GPU** at the top right. It downloads NVIDIA's CUDA libraries (about 1.2 GB) once, which makes captions 5-10x faster. Without a GPU everything still works on the CPU, just slower.
- Your projects and models are stored in `%LOCALAPPDATA%\AksharStudio`.

## Run from source

Requirements: Windows 10/11, Python 3.10+, and [ffmpeg](https://www.gyan.dev/ffmpeg/builds/) on PATH.

```powershell
python -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python server\desktop.py      # desktop window
# or: .venv\Scripts\python server\app.py   # opens in your browser at http://127.0.0.1:7860
```

Build the .exe:

```powershell
.venv\Scripts\pip install pyinstaller
.venv\Scripts\pyinstaller --noconfirm akshar.spec   # output: dist\AksharStudio\
```

## Tips for the best Nepali captions

- Use **Large v3** for Nepali. Smaller models often mishear Nepali or write it as Hindi.
- Set **Spoken language** to Nepali rather than "Detect".
- Correct a few lines in Nepanglish mode: your fixes go into the dictionary and apply everywhere, in this video and later ones.
- Got a Nepali fine-tuned Whisper model in CTranslate2 format? Put its folder in `models\<name>` (or `%LOCALAPPDATA%\AksharStudio\models\<name>` for the .exe) and type that name as the model.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| Space | Play / pause |
| S | Split at playhead (clip, or the selected caption/text) |
| Delete | Delete selected |
| ← / → | Step one frame (Shift: one second) |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+scroll | Zoom timeline |

## How it's built

- `server/app.py`: FastAPI backend (projects, media import, transcription stream, ffmpeg export)
- `server/asr.py`: faster-whisper speech recognition; `server/ass.py`: caption styles → ASS subtitles
- `server/desktop.py`: native window with pywebview (Edge WebView2)
- `web/`: the editor (plain HTML/CSS/JS, no build step). `translit.js` does Devanagari → Roman.

## Licences

Code: MIT. Bundled fonts: SIL Open Font License (see `fonts/OFL.txt`). The release build includes ffmpeg (GPL build from gyan.dev).
