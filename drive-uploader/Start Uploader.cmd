@echo off
setlocal
cd /d "%~dp0"
set "PYTHON=%LOCALAPPDATA%\Programs\Python\Python313\python.exe"
if not exist "%PYTHON%" (
  set "PYTHON=python"
  where python >nul 2>nul
  if errorlevel 1 set "PYTHON=py -3"
)
%PYTHON% --version >nul 2>nul
if errorlevel 1 (
  echo Python 3 is required. Install it from https://www.python.org/downloads/windows/ and retry.
  pause
  exit /b 1
)
%PYTHON% -c "import googleapiclient, google_auth_oauthlib" >nul 2>nul
if errorlevel 1 (
  echo Installing uploader dependencies...
  %PYTHON% -m pip install -r requirements.txt
  if errorlevel 1 (
    echo Dependency installation failed.
    pause
    exit /b 1
  )
)
%PYTHON% uploader.py
endlocal
