@echo off
chcp 65001 >nul
title Lnmx File Organizer
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download it from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
cd /d "%~dp0"
node index.js %*
pause
