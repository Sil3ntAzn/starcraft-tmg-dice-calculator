@echo off
title StarCraft TMG - Visual Dice Arena & Command Center
color 0B
cd /d "%~dp0"

echo.
echo =======================================================================
echo   STARCRAFT: TABLETOP MINIATURES GAME - PC & PHONE WEB APP
echo =======================================================================
echo   Live Hosted PC ^& Phone URL (GitHub Pages):
echo     https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/
echo.
echo   Starting local PC web server on http://127.0.0.1:4050/ ...
echo.

where py >nul 2>&1
if %errorlevel%==0 (
  set "PYCMD=py -3"
) else (
  set "PYCMD=python"
)

if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" (
  start "" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" --app="http://127.0.0.1:4050/" --window-size=1440,920
) else if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" (
  start "" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" --app="http://127.0.0.1:4050/" --window-size=1440,920
) else (
  start "" "http://127.0.0.1:4050/"
)

%PYCMD% -m http.server 4050 --bind 127.0.0.1
pause

