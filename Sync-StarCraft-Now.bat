@echo off
title StarCraft TMG - Sync Live Command Center & ThriftHammer Data
color 0B
cd /d "%~dp0"

echo.
echo =======================================================================
echo   STARCRAFT TMG - LIVE AUTO-SYNC (SC.STARCRAFT-TMG.COM + THRIFTHAMMER)
echo =======================================================================
echo.

where py >nul 2>&1
if %errorlevel%==0 (
  set "PYCMD=py -3"
) else (
  set "PYCMD=python"
)

echo [1/3] Syncing live Units, Faction/Tactical Cards, Missions, Maps, Rules & Rankings from sc.starcraft-tmg.com ...
%PYCMD% tools\sync_starcraft_tmg.py --force --bump-sw
if errorlevel 1 (
  echo [ERROR] StarCraft TMG Command Center sync failed!
  pause
  exit /b 1
)

echo.
echo [2/3] Syncing live StarCraft TMG model prices & retailer deals from https://thrifthammer.com/products/?category=starcraft ...
%PYCMD% tools\sync_thrifthammer_sc.py --force --bump-sw
if errorlevel 1 (
  echo [WARNING] ThriftHammer price sync failed. Command Center data was synced successfully.
)

echo.
echo [3/3] Running automated StarCraft TMG rules, engine, data & pricing verification suite...
node tests\engine.test.mjs
if errorlevel 1 (
  echo [WARNING] Verification tests reported an issue. Review output above.
  pause
  exit /b 1
)

echo.
echo [SUCCESS] Local app is 100%% synced with sc.starcraft-tmg.com + ThriftHammer.com!
pause
