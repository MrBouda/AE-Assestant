#!/bin/bash
# ============================================================
# AE Assistant CEP Extension — Setup Script (macOS/Linux)
# Downloads llama.cpp binaries and Qwen2.5-Coder model
# Installs extension to CEP/extensions folder
# ============================================================

set -e

EXT_DIR="$(cd "$(dirname "$0")" && pwd)"
EXT_NAME="ae-assistant-cep"

# Detect CEP extensions directory
if [[ "$OSTYPE" == "darwin"* ]]; then
    CEP_EXT_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_NAME"
else
    CEP_EXT_DIR="$HOME/.config/adobe/CEP/extensions/$EXT_NAME"
fi

BIN_DIR="$CEP_EXT_DIR/bin/$(uname -s | tr '[:upper:]' '[:lower:]')"
if [[ "$(uname -m)" == "arm64" || "$(uname -m)" == "aarch64" ]]; then
    BIN_DIR="$CEP_EXT_DIR/bin/darwin"
fi
MODELS_DIR="$CEP_EXT_DIR/models"

echo "========================================"
echo "AE Assistant CEP Extension Setup"
echo "========================================"

# 1. Copy extension to CEP extensions folder
echo ""
echo "Installing extension to CEP..."
mkdir -p "$CEP_EXT_DIR"
cp -R "$EXT_DIR"/* "$CEP_EXT_DIR"/
echo "✓ Extension copied to: $CEP_EXT_DIR"

# 2. Create bin/models dirs
mkdir -p "$BIN_DIR" "$MODELS_DIR"

# 3. Download llama.cpp binaries
echo ""
echo "Downloading llama.cpp binaries..."

OS=$(uname -s)
ARCH=$(uname -m)

cd "$BIN_DIR"

# Determine download URL based on platform
if [[ "$OS" == "Darwin" ]]; then
    if [[ "$ARCH" == "arm64" ]]; then
        LLAMA_PATTERNS=("llama-b*-macos-arm64.zip" "llama.cpp-b*-macos-arm64.zip" "llama-b*-macos-universal.zip")
    else
        LLAMA_PATTERNS=("llama-b*-macos-x64.zip" "llama.cpp-b*-macos-x64.zip" "llama-b*-macos-universal.zip")
    fi
elif [[ "$OS" == "Linux" ]]; then
    LLAMA_PATTERNS=("llama-b*-linux-x64.zip" "llama.cpp-b*-linux-x64.zip")
else
    echo "Unsupported OS: $OS"
    exit 1
fi

# Try GitHub API for latest release
RELEASE_INFO=$(curl -s "https://api.github.com/repos/ggerganov/llama.cpp/releases/latest")
RELEASE_TAG=$(echo "$RELEASE_INFO" | grep '"tag_name"' | head -1 | sed 's/.*"tag_name": "\([^"]*\)".*/\1/')
echo "Latest release: $RELEASE_TAG"

DOWNLOAD_URL=""
for pattern in "${LLAMA_PATTERNS[@]}"; do
    regex_pattern=$(echo "$pattern" | sed 's/\*/.*/g' | sed 's/\./\\./g')
    ASSET_URL=$(echo "$RELEASE_INFO" | grep -o '"browser_download_url": "[^"]*' | sed 's/"browser_download_url": "//' | grep -E "$regex_pattern" | head -1)
    if [[ -n "$ASSET_URL" ]]; then
        DOWNLOAD_URL="$ASSET_URL"
        echo "Found asset: $DOWNLOAD_URL"
        break
    fi
done

# Fallback to known release
if [[ -z "$DOWNLOAD_URL" ]]; then
    echo "Trying known release URLs..."
    for pattern in "${LLAMA_PATTERNS[@]}"; do
        TEST_URL="https://github.com/ggerganov/llama.cpp/releases/download/b4810/${pattern/\*/b4810}"
        if curl -f -s -I "$TEST_URL" >/dev/null 2>&1; then
            DOWNLOAD_URL="$TEST_URL"
            break
        fi
    done
fi

if [[ -z "$DOWNLOAD_URL" ]]; then
    echo ""
    echo "ERROR: Could not find llama.cpp binary for your platform."
    echo "Please manually download from: https://github.com/ggerganov/llama.cpp/releases"
    echo "Extract llama-server and place in: $BIN_DIR/llama-server"
else
    echo "Downloading from: $DOWNLOAD_URL"
    curl -L --progress-bar -o llama.zip "$DOWNLOAD_URL"
    echo "Extracting..."
    unzip -o llama.zip
    rm llama.zip

    # Find llama-server
    LLAMA_SERVER=$(find . -name "llama-server" -type f | head -1)
    if [[ -n "$LLAMA_SERVER" && "$LLAMA_SERVER" != "./llama-server" ]]; then
        mv "$LLAMA_SERVER" ./llama-server
    fi
    chmod +x llama-server

    # Verify
    echo ""
    echo "Verifying llama-server..."
    if ./llama-server --version 2>&1 | grep -q "llama.cpp"; then
        echo "✓ llama-server ready"
    else
        echo "⚠ llama-server may not work correctly"
    fi
fi

# 4. Download model
echo ""
echo "========================================"
echo "Downloading Qwen2.5-Coder-3B-Instruct-Q6_K.gguf (~2.5 GB)"
echo "========================================"

MODEL_URL="https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q6_k.gguf"
MODEL_PATH="$MODELS_DIR/qwen2.5-coder-3b-instruct-q6_k.gguf"

if [[ -f "$MODEL_PATH" ]]; then
    echo "Model already exists at $MODEL_PATH"
else
    echo "Downloading model..."
    if curl -L --progress-bar -o "$MODEL_PATH" "$MODEL_URL"; then
        echo "✓ Model downloaded to $MODEL_PATH"
    else
        echo ""
        echo "ERROR: Model download failed."
        echo "Try manually: $MODEL_URL"
        echo "Save to: $MODEL_PATH"
    fi
fi

# 5. Enable CEP debug mode
echo ""
echo "Enabling CEP debug mode..."
if [[ "$OS" == "Darwin" ]]; then
    defaults write com.adobe.CSXS.11 PlayerDebugMode 1
    echo "✓ Debug mode enabled (macOS)"
else
    mkdir -p "$HOME/.adobe/CEP/11/Preferences"
    echo "PlayerDebugMode=1" > "$HOME/.adobe/CEP/11/Preferences/PlayerDebugMode"
    echo "✓ Debug mode enabled (Linux)"
fi

echo ""
echo "========================================"
echo "Setup Complete!"
echo "========================================"
echo ""
echo "Extension installed to: $CEP_EXT_DIR"
echo "llama-server: $BIN_DIR/llama-server"
echo "Model: $MODEL_PATH"
echo ""
echo "Next steps:"
echo "1. RESTART After Effects"
echo "2. Open Window > Extensions > AE Assistant"
echo ""