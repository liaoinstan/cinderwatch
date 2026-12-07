@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "page=%~dp0index.html"
if not exist "%page%" goto :missing
if not defined LOCALAPPDATA goto :defaultBrowser

rem Use a stable game-only profile, separate for each browser. No debug port.
for %%D in ("%ProgramW6432%" "%ProgramFiles%" "%ProgramFiles(x86)%" "%LOCALAPPDATA%") do (
    if not "%%~D"=="" if exist "%%~D\Google\Chrome\Application\chrome.exe" (
        set "browser=%%~D\Google\Chrome\Application\chrome.exe"
        set "profile=Chrome"
        goto :launch
    )
)
for %%D in ("%ProgramW6432%" "%ProgramFiles%" "%ProgramFiles(x86)%" "%LOCALAPPDATA%") do (
    if not "%%~D"=="" if exist "%%~D\Microsoft\Edge\Application\msedge.exe" (
        set "browser=%%~D\Microsoft\Edge\Application\msedge.exe"
        set "profile=Edge"
        goto :launch
    )
)

:defaultBrowser
start "" "%page%"
exit /b %errorlevel%

:launch
start "" "%browser%" --user-data-dir="%LOCALAPPDATA%\Stonebound\%profile%" --no-first-run --no-default-browser-check --new-window "%page%"
if errorlevel 1 goto :defaultBrowser
exit /b 0

:missing
echo Cannot find index.html. Put this launcher next to the game's index.html.
pause
exit /b 1
