@echo off
setlocal
cd /d "%~dp0"
pwsh.exe -NoProfile -File ".\scripts\ue.ps1" -Action Benchmark
pause
