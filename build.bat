@echo off
rem Builds Recli.
rem   build.bat             the app: build\bin\recli.exe
rem   build.bat installer   the app and its installer
rem   build.bat test        the app, then all tests
setlocal
cd /d "%~dp0"

set "MODE=%~1"
if "%MODE%"=="" set "MODE=app"
if /i "%MODE%"=="app" goto :check
if /i "%MODE%"=="installer" goto :check
if /i "%MODE%"=="test" goto :check
echo Usage: build.bat [installer ^| test]
set "RESULT=2"
goto :end

:check
where go >nul 2>nul || (set "MISSING=Go. Install it from https://go.dev/dl/" & goto :missing)
where npm >nul 2>nul || (set "MISSING=Node.js. Install it from https://nodejs.org/" & goto :missing)

rem Wails is normally in Go's bin folder, which may not be on PATH.
for /f "delims=" %%G in ('go env GOPATH') do set "PATH=%PATH%;%%G\bin"
where wails >nul 2>nul || (set "MISSING=Wails. Run: go install github.com/wailsapp/wails/v2/cmd/wails@v2.17.2" & goto :missing)

set "FLAGS="
if /i not "%MODE%"=="installer" goto :build
set "PATH=%PATH%;%ProgramFiles(x86)%\NSIS;%ProgramFiles%\NSIS"
where makensis >nul 2>nul || (set "MISSING=NSIS. Run: winget install NSIS.NSIS" & goto :missing)
set "FLAGS=-nsis"

:build
wails build %FLAGS%
if errorlevel 1 goto :failed
if /i not "%MODE%"=="test" goto :done

echo.
echo Running tests...
go vet ./...
if errorlevel 1 goto :failed
go test ./...
if errorlevel 1 goto :failed
call npm test --prefix frontend
if errorlevel 1 goto :failed

:done
echo.
echo Done. Output is in %~dp0build\bin
set "RESULT=0"
goto :end

:missing
echo Missing: %MISSING%
set "RESULT=1"
goto :end

:failed
echo.
echo Build failed. If it could not write recli.exe, close the copy of Recli
echo that was started from build\bin and try again.
set "RESULT=1"

:end
rem Keep the window open when started by double-click, which passes no argument.
if not "%~1"=="" exit /b %RESULT%
echo %CMDCMDLINE% | find /i "%~f0" >nul && pause
exit /b %RESULT%
