@echo off
REM ============================================================
REM AE Assistant CEP Extension — Diagnostic Script
REM Run this to verify your installation is correct
REM ============================================================

echo ========================================
echo AE Assistant CEP Extension — Diagnostics
echo ========================================
echo.

set EXT_DIR=%APPDATA%\Adobe\CEP\extensions\ae-assistant-cep
set AE_VERSION=0

REM 1. Check After Effects version
echo [1] Checking After Effects installation...
for /f "tokens=2 delims==" %%a in ('wmic datafile where "name='C:\\Program Files\\Adobe\\Adobe After Effects 2024\\Support Files\\AfterFX.exe'" get Version /value 2^>nul') do set AE_VERSION=%%a
if "%AE_VERSION%"=="" (
    for /f "tokens=2 delims==" %%a in ('wmic datafile where "name='C:\\Program Files\\Adobe\\Adobe After Effects 2025\\Support Files\\AfterFX.exe'" get Version /value 2^>nul') do set AE_VERSION=%%a
)
if "%AE_VERSION%"=="" (
    for /f "tokens=2 delims==" %%a in ('wmic datafile where "name='C:\\Program Files\\Adobe\\Adobe After Effects 2023\\Support Files\\AfterFX.exe'" get Version /value 2^>nul') do set AE_VERSION=%%a
)
if "%AE_VERSION%"=="" (
    echo    WARNING: Could not detect AE version automatically
    echo    Expected AE 2019+ (16.0+)
) else (
    echo    Found AE version: %AE_VERSION%
    for /f "tokens=1 delims=." %%v in ("%AE_VERSION%") do set MAJOR=%%v
    if %MAJOR% LSS 16 (
        echo    ERROR: AE version too old. Need 16.0+ (AE 2019+)
    ) else (
        echo    OK: Version compatible
    )
)
echo.

REM 2. Check CEP extensions folder
echo [2] Checking CEP extensions folder...
if exist "%EXT_DIR%" (
    echo    OK: Extension folder exists
    echo    Path: %EXT_DIR%
) else (
    echo    ERROR: Extension folder NOT found!
    echo    Expected: %EXT_DIR%
    echo.
    echo    RUN THE INSTALLER: setup.bat
    goto :eof
)
echo.

REM 3. Check required files
echo [3] Checking required files...
set MISSING=0
for %%f in (
    index.html
    ae.jsx
    cep.js
    mimetype
    icon.svg
    CSXS\manifest.xml
    META-INF\signatures.xml
    css\main.css
    js\main.js
) do (
    if exist "%EXT_DIR%\%%f" (
        echo    OK: %%f
    ) else (
        echo    MISSING: %%f
        set /a MISSING+=1
    )
)
if %MISSING% GTR 0 (
    echo.
    echo    ERROR: %MISSING% required files missing!
    echo    Re-run setup.bat
) else (
    echo    All required files present
)
echo.

REM 4. Check manifest.xml validity
echo [4] Validating manifest.xml...
findstr /r /c:"^<?xml" "%EXT_DIR%\CSXS\manifest.xml" >nul 2>&1
if errorlevel 1 (
    echo    ERROR: manifest.xml doesn't start with XML declaration
) else (
    echo    OK: XML declaration found
)
findstr /c:"ExtensionBundleId" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: ExtensionBundleId present || echo    MISSING: ExtensionBundleId
findstr /c:"com.aeassistant.panel" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: Extension ID matches || echo    ERROR: Extension ID mismatch
findstr /c:"MainPath" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: MainPath present || echo    MISSING: MainPath
findstr /c:"ScriptPath" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: ScriptPath present || echo    MISSING: ScriptPath
findstr /c:"./index.html" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: MainPath points to ./index.html || echo    WARNING: MainPath should be ./index.html
findstr /c:"./ae.jsx" "%EXT_DIR%\CSXS\manifest.xml" >nul && echo    OK: ScriptPath points to ./ae.jsx || echo    WARNING: ScriptPath should be ./ae.jsx
echo.

REM 5. Check PlayerDebugMode
echo [5] Checking PlayerDebugMode registry...
reg query "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode >nul 2>&1
if errorlevel 1 (
    echo    ERROR: PlayerDebugMode NOT set!
    echo    Run as Admin: reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d "1" /f
) else (
    for /f "tokens=3" %%a in ('reg query "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode') do set DEBUG_VAL=%%a
    if "%DEBUG_VAL%"=="1" (
        echo    OK: PlayerDebugMode = 1
    ) else (
        echo    WARNING: PlayerDebugMode = %DEBUG_VAL% (should be 1)
    )
)
echo.

REM 6. Check llama.cpp and model
echo [6] Checking AI components...
if exist "%EXT_DIR%\bin\win32\llama-server.exe" (
    echo    OK: llama-server.exe found
    "%EXT_DIR%\bin\win32\llama-server.exe" --version 2>nul && echo    OK: llama-server runs
) else (
    echo    MISSING: llama-server.exe
    echo    Run setup.bat to download
)
if exist "%EXT_DIR%\models\qwen2.5-coder-3b-instruct-q6_k.gguf" (
    echo    OK: Model found
    dir "%EXT_DIR%\models\qwen2.5-coder-3b-instruct-q6_k.gguf" | findstr "gguf"
) else (
    echo    MISSING: Model file
    echo    Run setup.bat to download
)
echo.

REM 7. Check AE Preferences
echo [7] IMPORTANT: Check After Effects Preferences
echo    In AE: Edit > Preferences > Scripting & Expressions
echo    MUST ENABLE: "Allow Scripts to Write Files and Access Network"
echo.

echo ========================================
echo DIAGNOSTIC COMPLETE
echo ========================================
echo.
echo If all checks pass but panel still doesn't show:
echo 1. RESTART After Effects completely
echo 2. Check Window > Extensions > AE Assistant
echo 3. If still missing, check AE Console (Window > Console) for errors
echo 4. Enable CEP debug: Chrome devtools at http://localhost:9222
pause