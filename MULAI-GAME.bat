@echo off
title Monopoli Nusantara 3D Launcher
cd /d "%~dp0"
echo Membersihkan proses lama di port 3001 dan 5173...
powershell -NoProfile -Command "foreach ($p in 3001,5173) { Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue } }"
echo Menyalakan Server Multiplayer (port 3001) dan Game 3D (port 5173)...
start "Monopoli Server" cmd /k "npm run dev:server"
start "Monopoli 3D Mobile" cmd /k "npm run dev:mobile"
timeout /t 4 /nobreak >nul
start http://localhost:5173
