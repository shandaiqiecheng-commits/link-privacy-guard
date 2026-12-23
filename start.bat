@echo off
chcp 65001 >nul
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js 18+ is required: https://nodejs.org/
  echo   Install it, then double-click this file again.
  echo.
  pause
  exit /b 1
)

node cli.js
pause
