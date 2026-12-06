@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Universal Racing 2 - Local Server (LAN)

where node >nul 2>&1
if %ERRORLEVEL%==0 (
  echo [Universal Racing 2] Starting LAN server and opening default browser...
  node "%~dp0server.mjs" --open
  goto :end
)

where python >nul 2>&1
if %ERRORLEVEL%==0 (
  echo [Universal Racing 2] Node.js not found. Starting Python LAN server...
  start "" "http://localhost:8080/"
  python -m http.server 8080 --bind 0.0.0.0
  goto :end
)

echo [ERROR] Neither Node.js nor Python is installed.
pause

:end
if %ERRORLEVEL% NEQ 0 pause
endlocal
