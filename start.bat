@echo off
chcp 65001 >nul
title StreamPanel — запуск
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1"
echo.
pause
