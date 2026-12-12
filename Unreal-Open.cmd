@echo off
setlocal
cd /d "%~dp0"
pwsh.exe -NoProfile -File ".\scripts\ue.ps1" -Action Open
if errorlevel 1 pause
