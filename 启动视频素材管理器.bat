@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "%~dp0dist\ClipVault\ClipVault.exe" (
  start "" "%~dp0dist\ClipVault\ClipVault.exe"
) else (
  start "" "%~dp0.venv\Scripts\pythonw.exe" "%~dp0desktop_app.py"
)
