@echo off
setlocal
where python >nul 2>nul
if errorlevel 1 (echo Python 3 is required to build play.html. & pause & exit /b 1)
python -B "%~dp0run.py" --build-only "%~dp0play.html"
if errorlevel 1 (pause & exit /b 1)
start "" "%~dp0play.html"
