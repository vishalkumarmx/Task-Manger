@echo off
setlocal enabledelayedexpansion

echo =============================================
echo   Task Manager - Local Dev Setup (Windows)
echo =============================================
echo.

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo Node.js not found. Please install Node 18+ from https://nodejs.org/
  pause
  exit /b 1
)

echo Installing dependencies...
call npm install
if %ERRORLEVEL% NEQ 0 (
  echo npm install failed.
  pause
  exit /b 1
)

echo Starting dev server...
call npm run dev
pause
