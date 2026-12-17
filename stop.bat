@echo off
chcp 65001 >nul
title StreamPanel — остановка
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0stop.ps1"
echo.
pause
