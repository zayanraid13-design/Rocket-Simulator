@echo off
setlocal
cd /d "%~dp0"
set "PY="
if not defined PY (
  py -3 -c "import sys" >nul 2>nul
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  py -c "import sys" >nul 2>nul
  if not errorlevel 1 set "PY=py"
)
if not defined PY (
  python -c "import sys" >nul 2>nul
  if not errorlevel 1 set "PY=python"
)
if not defined PY (
  echo Python 3 was not found.
  echo Install Python 3 from https://www.python.org/downloads/ and run this file again.
  pause
  exit /b 1
)
if not exist "offline_server.py" (
  echo offline_server.py is missing from this folder.
  pause
  exit /b 1
)
echo Starting Rocket Simulator on 127.0.0.1.
echo Keep this window open. Close it to stop the server.
%PY% offline_server.py --port 0 --bind 127.0.0.1 --open
if errorlevel 1 (
  echo The local server stopped with an error. Read the message above.
  pause
  exit /b 1
)
endlocal
