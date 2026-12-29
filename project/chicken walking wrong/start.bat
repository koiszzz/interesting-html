@echo off
cd /d "%~dp0"
where python >nul 2>nul
if %errorlevel%==0 (
  python server.py
  goto :end
)
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 server.py
  goto :end
)
echo Python not found. Please install Python 3 or run a static server in this folder.
pause
:end
