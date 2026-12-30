@echo off
title StarCraft TMG Dice Arena - Local Wi-Fi Phone Server
color 0E
cd /d "%~dp0"

echo.
echo =======================================================================
echo   STARCRAFT TMG DICE ARENA - LOCAL WI-FI PHONE SERVER
echo =======================================================================
echo.

echo   TIP: Your app is ALSO live 24/7 on GitHub Pages for PC ^& Phone browsers:
echo     https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/
echo.
for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceAlias -notmatch 'Loopback|vEthernet|WSL|Virtual' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1 -ExpandProperty IPAddress)"`) do set LAN_IP=%%I

if "%LAN_IP%"=="" (
  echo   Local URL:  http://localhost:4050/
) else (
  echo   Open this URL on your phone ^(same Wi-Fi^):
  echo.
  echo       http://%LAN_IP%:4050/
  echo.
  echo   On this PC: http://localhost:4050/
)

echo   Press CTRL+C to stop the server.
echo =======================================================================
echo.

where py >nul 2>&1
if %errorlevel%==0 (
  py -3 -m http.server 4050 --bind 0.0.0.0
) else (
  python -m http.server 4050 --bind 0.0.0.0
)
pause
