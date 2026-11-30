@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\launch-frontend.ps1" -Trial
if errorlevel 1 pause
