@echo off
setlocal
cd /d "%~dp0"
where.exe node.exe >nul 2>&1
if errorlevel 1 (
    echo Node.js 22 or newer is required.
    pause
    exit /b 1
)
node.exe scripts\launch.mjs
if errorlevel 1 pause
