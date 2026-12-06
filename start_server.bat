@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

title Universal Racing 2 - Local Server

where node >nul 2>&1
if %ERRORLEVEL%==0 (
  echo [Universal Racing 2] ローカルサーバーを起動し、デフォルトブラウザを開きます...
  node "%~dp0server.mjs" --open
  goto :end
)

where python >nul 2>&1
if %ERRORLEVEL%==0 (
  echo [Universal Racing 2] Node.js が見つからないため Python サーバーで起動します...
  start "" "http://localhost:8080/"
  python -m http.server 8080 --bind 127.0.0.1
  goto :end
)

echo [エラー] Node.js または Python がインストールされていません。
pause

:end
if %ERRORLEVEL% NEQ 0 pause
endlocal
