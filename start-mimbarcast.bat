@echo off
cd /d "%~dp0"
title MimbarCast - Server Khotbah
color 0b
echo ====================================================
echo             MIMBARCAST - SERVER KHOTBAH
echo ====================================================
echo Menjalankan server lokal untuk proyektor & tablet...
echo.

:: Buka browser proyektor otomatis setelah 2 detik
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

:: Jalankan server Node.js
node server.js

pause

