@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (
  echo First run: setting up Python environment...
  python -m venv .venv || goto :err
  .venv\Scripts\python -m pip install --upgrade pip
  .venv\Scripts\python -m pip install -r requirements.txt || goto :err
)
echo Starting Akshar Studio...
.venv\Scripts\python server\desktop.py
goto :eof
:err
echo Setup failed. Make sure Python 3.10+ and ffmpeg are installed and on PATH.
pause
