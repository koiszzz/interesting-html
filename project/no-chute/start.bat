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
echo Python 3 not found. Please install Python 3 or serve this folder statically.
pause
:end
