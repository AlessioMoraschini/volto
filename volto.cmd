@echo off
rem Volto app: live face plus Claude Code. Optional: volto.cmd --cwd "C:\path" --continue
setlocal
set "PY="
call :try python3
call :try python
call :try py -3
for /d %%D in ("%LOCALAPPDATA%\Programs\Python\Python3*" "%ProgramFiles%\Python3*") do call :try "%%~D\python.exe"
if not defined PY goto :missing
%PY% "%~dp0scripts\volto.py" app %*
if errorlevel 1 pause
exit /b

:try
rem Run it, do not just look for it: "python" can be a Microsoft Store shortcut
if defined PY exit /b
%* -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul
if not errorlevel 1 set PY=%*
exit /b

:missing
echo.
echo Volto needs Python 3.8 or newer, and none was found.
where winget >nul 2>nul
if errorlevel 1 (echo Download it from https://www.python.org/downloads/windows/) else (echo Install it with this command, then open volto.cmd again:& echo.& echo     winget install --id Python.Python.3.13 -e --scope user)
echo.
pause
exit /b 3
