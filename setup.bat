@echo off
REM ============================================================
REM AE Assistant CEP Extension — Setup Script (Windows)
REM Downloads llama.cpp binaries and Qwen2.5-Coder model
REM Installs extension to CEP/extensions folder
REM ============================================================

set EXT_DIR=%~dp0
set EXT_NAME=ae-assistant-cep
set CEP_EXT_DIR=%APPDATA%\Adobe\CEP\extensions\%EXT_NAME%
set BIN_DIR=%CEP_EXT_DIR%\bin\win32
set MODELS_DIR=%CEP_EXT_DIR%\models

echo ========================================
echo AE Assistant CEP Extension Setup
echo ========================================

REM 1. Copy extension to CEP extensions folder
echo.
echo Installing extension to CEP...
if not exist "%CEP_EXT_DIR%" mkdir "%CEP_EXT_DIR%"
xcopy /E /I /Y /Q "%EXT_DIR%\*" "%CEP_EXT_DIR%\" >nul
echo ✓ Extension copied to: %CEP_EXT_DIR%

REM 2. Create bin/models dirs in installed location
if not exist "%BIN_DIR%" mkdir "%BIN_DIR%"
if not exist "%MODELS_DIR%" mkdir "%MODELS_DIR%"

REM 3. Download llama.cpp binaries for Windows
echo.
echo Downloading llama.cpp binaries...
REM Updated URLs to current ggml-org releases (b10068)
set LLAMA_URL=https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-cpu-x64.zip
set LLAMA_URL2=https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-vulkan-x64.zip
set ZIP_PATH=%TEMP%\llama.zip

cd /d "%BIN_DIR%"
echo Fetching from: %LLAMA_URL%
curl -L -f -o "%ZIP_PATH%" "%LLAMA_URL%" 2>nul
if errorlevel 1 (
    echo Primary URL failed, trying alternative (Vulkan/GPU)...
    set LLAMA_URL2=https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-vulkan-x64.zip
    curl -L -f -o "%ZIP_PATH%" "%LLAMA_URL2%" 2>nul
)
if errorlevel 1 (
    echo Trying latest release via API...
    for /f "delims=" %%a in ('curl -s https://api.github.com/repos/ggml-org/llama.cpp/releases/latest ^| findstr /c:"browser_download_url" ^| findstr /c:"win-" ^| findstr /c:".zip"') do (
        set "LATEST_URL=%%a"
    )
    if defined LATEST_URL (
        echo Found: %LATEST_URL%
        curl -L -f -o "%ZIP_PATH%" "%LATEST_URL:~1,-2%" 2>nul
    )
)

if exist "%ZIP_PATH%" (
    echo Extracting...
    powershell -Command "Expand-Archive -Force -Path '%ZIP_PATH%' -DestinationPath '.'" 2>nul
    if errorlevel 1 (
        echo PowerShell extract failed, trying 7-zip...
        if exist "C:\Program Files\7-Zip\7z.exe" (
            "C:\Program Files\7-Zip\7z.exe" x "%ZIP_PATH%" -o. -y >nul
        ) else if exist "C:\Program Files (x86)\7-Zip\7z.exe" (
            "C:\Program Files (x86)\7-Zip\7z.exe" x "%ZIP_PATH%" -o. -y >nul
        ) else (
            echo Please install 7-Zip or extract manually
        )
    )
    del "%ZIP_PATH%" 2>nul

    REM Find and move llama-server.exe to bin dir
    for /r %%f in (llama-server.exe) do (
        if not "%%f"=="%BIN_DIR%\llama-server.exe" (
            move /y "%%f" "%BIN_DIR%\llama-server.exe" 2>nul
        )
    )

    REM Verify
    echo.
    echo Verifying llama-server...
    "%BIN_DIR%\llama-server.exe" --version 2>nul
    if errorlevel 1 (
        echo WARNING: llama-server.exe not found or failed to run
        echo Check %BIN_DIR% manually
    ) else (
        echo ✓ llama-server.exe ready
    )
) else (
    echo.
    echo ERROR: Could not download llama.cpp automatically.
    echo Please manually download from: https://github.com/ggml-org/llama.cpp/releases
    echo Look for: llama-bXXXX-bin-win-cpu-x64.zip (or win-vulkan-x64.zip)
    echo Place llama-server.exe in: %BIN_DIR%
)

REM 4. Download model
echo.
echo ========================================
echo Downloading Qwen2.5-Coder-3B-Instruct-Q6_K.gguf (~2.5 GB)
echo ========================================

set MODEL_URL=https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q6_k.gguf
set MODEL_PATH=%MODELS_DIR%\qwen2.5-coder-3b-instruct-q6_k.gguf

if exist "%MODEL_PATH%" (
    echo Model already exists at %MODEL_PATH%
) else (
    echo Downloading model...
    curl -L -f -o "%MODEL_PATH%" "%MODEL_URL%"
    if errorlevel 1 (
        echo.
        echo ERROR: Model download failed.
        echo Try manually: %MODEL_URL%
        echo Save to: %MODEL_PATH%
    ) else (
        echo ✓ Model downloaded to %MODEL_PATH%
    )
)

REM 5. Enable CEP debug mode
echo.
echo Enabling CEP debug mode...
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d "1" /f >nul 2>&1
if errorlevel 1 (
    echo WARNING: Could not set debug mode (run as Admin)
    echo Run this manually: reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d "1" /f
) else (
    echo ✓ Debug mode enabled
)

echo.
echo ========================================
echo Setup Complete!
echo ========================================
echo.
echo Extension installed to: %CEP_EXT_DIR%
echo llama-server: %BIN_DIR%\llama-server.exe
echo Model: %MODEL_PATH%
echo.
echo Next steps:
echo 1. RESTART After Effects
echo 2. Open Window > Extensions > AE Assistant
echo.
pause