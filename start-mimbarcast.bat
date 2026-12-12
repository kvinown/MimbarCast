@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title MimbarCast - Server Khotbah
color 0b

echo ====================================================
echo            MIMBARCAST V2 - SERVER KHOTBAH
echo ====================================================
echo Menyiapkan server lokal untuk proyektor ^& tablet...
echo.

set "NODE_EXE="
if exist "%~dp0runtime\node.exe" (
    set "NODE_EXE=%~dp0runtime\node.exe"
    echo [INFO] Menggunakan runtime Node.js portabel lokal ^(runtime\node.exe^).
) else (
    where node >nul 2>&1
    if not errorlevel 1 (
        set "NODE_EXE=node"
    )
)

if not defined NODE_EXE (
    echo.
    echo [ERROR] Node.js tidak ditemukan di komputer ini!
    echo         MimbarCast V2 membutuhkan Node.js minimal versi 18 ^(disarankan v20 LTS^).
    echo.
    echo Solusi:
    echo   1. Install Node.js LTS dari https://nodejs.org/ , ATAU
    echo   2. Letakkan file portabel node.exe ^(v18+^) ke dalam folder: runtime\node.exe
    echo.
    pause
    exit /b 1
)

"%NODE_EXE%" -e "const m=Number(process.versions.node.split('.')[0]); if(!Number.isFinite(m)||m<18){console.error('\n[ERROR] Versi Node.js terdeteksi ('+process.version+') terlalu lama.'); console.error('MimbarCast V2 membutuhkan Node.js minimal versi 18 (disarankan v20 LTS).'); console.error('Silakan update Node.js atau letakkan node.exe portabel v18+ di folder runtime\\node.exe.\n'); process.exit(2);}"
if errorlevel 1 (
    pause
    exit /b 1
)

if not exist "%~dp0node_modules" (
    echo.
    echo [ERROR] Folder node_modules tidak ditemukan!
    echo         Jika memakai source mentah, jalankan "npm install" terlebih dahulu.
    echo         Untuk laptop tanpa internet, gunakan paket rilis MimbarCast-v2-offline.zip.
    echo.
    pause
    exit /b 1
)

echo.
:: Buka browser proyektor otomatis setelah 2 detik
start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:3000"

:: Jalankan server Node.js
"%NODE_EXE%" server.js

echo.
pause
