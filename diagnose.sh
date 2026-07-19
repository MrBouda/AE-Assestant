#!/bin/bash
# ============================================================
# AE Assistant CEP Extension — Diagnostic Script (macOS/Linux)
# ============================================================

set -e

EXT_NAME="ae-assistant-cep"
if [[ "$OSTYPE" == "darwin"* ]]; then
    EXT_DIR="$HOME/Library/Application Support/Adobe/CEP/extensions/$EXT_NAME"
else
    EXT_DIR="$HOME/.config/adobe/CEP/extensions/$EXT_NAME"
fi

echo "========================================"
echo "AE Assistant CEP Extension — Diagnostics"
echo "========================================"
echo ""

# 1. Check After Effects version
echo "[1] Checking After Effects installation..."
AE_PATH=""
if [[ "$OSTYPE" == "darwin"* ]]; then
    for v in "2025" "2024" "2023" "2022" "2021" "2020" "2019"; do
        if [[ -d "/Applications/Adobe After Effects $v" ]]; then
            AE_PATH="/Applications/Adobe After Effects $v"
            echo "    Found: Adobe After Effects $v"
            break
        fi
    done
else
    # Linux - check common locations
    for v in "2025" "2024" "2023" "2022" "2021" "2020" "2019"; do
        if [[ -d "/opt/adobe/After Effects $v" ]] || [[ -d "/usr/local/adobe/After Effects $v" ]]; then
            AE_PATH="/opt/adobe/After Effects $v"
            echo "    Found: Adobe After Effects $v"
            break
        fi
    done
fi

if [[ -z "$AE_PATH" ]]; then
    echo "    WARNING: Could not detect AE installation"
fi
echo ""

# 2. Check CEP extensions folder
echo "[2] Checking CEP extensions folder..."
if [[ -d "$EXT_DIR" ]]; then
    echo "    OK: Extension folder exists"
    echo "    Path: $EXT_DIR"
else
    echo "    ERROR: Extension folder NOT found!"
    echo "    Expected: $EXT_DIR"
    echo ""
    echo "    RUN THE INSTALLER: ./setup.sh"
    exit 1
fi
echo ""

# 3. Check required files
echo "[3] Checking required files..."
MISSING=0
for f in \
    index.html \
    ae.jsx \
    cep.js \
    mimetype \
    icon.svg \
    CSXS/manifest.xml \
    META-INF/signatures.xml \
    css/main.css \
    js/main.js
do
    if [[ -f "$EXT_DIR/$f" ]]; then
        echo "    OK: $f"
    else
        echo "    MISSING: $f"
        ((MISSING++))
    fi
done
if [[ $MISSING -gt 0 ]]; then
    echo ""
    echo "    ERROR: $MISSING required files missing!"
    echo "    Re-run ./setup.sh"
else
    echo "    All required files present"
fi
echo ""

# 4. Validate manifest.xml
echo "[4] Validating manifest.xml..."
if head -1 "$EXT_DIR/CSXS/manifest.xml" | grep -q "^<?xml"; then
    echo "    OK: XML declaration found"
else
    echo "    ERROR: manifest.xml doesn't start with XML declaration"
fi
grep -q "ExtensionBundleId" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: ExtensionBundleId present" || echo "    MISSING: ExtensionBundleId"
grep -q "com.aeassistant.panel" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: Extension ID matches" || echo "    ERROR: Extension ID mismatch"
grep -q "MainPath" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: MainPath present" || echo "    MISSING: MainPath"
grep -q "ScriptPath" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: ScriptPath present" || echo "    MISSING: ScriptPath"
grep -q "./index.html" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: MainPath points to ./index.html" || echo "    WARNING: MainPath should be ./index.html"
grep -q "./ae.jsx" "$EXT_DIR/CSXS/manifest.xml" && echo "    OK: ScriptPath points to ./ae.jsx" || echo "    WARNING: ScriptPath should be ./ae.jsx"
echo ""

# 5. Check PlayerDebugMode
echo "[5] Checking PlayerDebugMode..."
if [[ "$OSTYPE" == "darwin"* ]]; then
    DEBUG_VAL=$(defaults read com.adobe.CSXS.11 PlayerDebugMode 2>/dev/null || echo "not set")
    if [[ "$DEBUG_VAL" == "1" ]]; then
        echo "    OK: PlayerDebugMode = 1"
    elif [[ "$DEBUG_VAL" == "not set" ]]; then
        echo "    ERROR: PlayerDebugMode NOT set!"
        echo "    Run: defaults write com.adobe.CSXS.11 PlayerDebugMode 1"
    else
        echo "    WARNING: PlayerDebugMode = $DEBUG_VAL (should be 1)"
    fi
else
    PREFS_FILE="$HOME/.adobe/CEP/11/Preferences/PlayerDebugMode"
    if [[ -f "$PREFS_FILE" ]]; then
        DEBUG_VAL=$(cat "$PREFS_FILE")
        if [[ "$DEBUG_VAL" == "1" ]]; then
            echo "    OK: PlayerDebugMode = 1"
        else
            echo "    WARNING: PlayerDebugMode = $DEBUG_VAL (should be 1)"
        fi
    else
        echo "    ERROR: PlayerDebugMode NOT set!"
        echo "    Run: mkdir -p ~/.adobe/CEP/11/Preferences && echo 'PlayerDebugMode=1' > ~/.adobe/CEP/11/Preferences/PlayerDebugMode"
    fi
fi
echo ""

# 6. Check AI components
echo "[6] Checking AI components..."
if [[ -f "$EXT_DIR/bin/darwin/llama-server" ]] || [[ -f "$EXT_DIR/bin/linux/llama-server" ]] || [[ -f "$EXT_DIR/bin/win32/llama-server.exe" ]]; then
    echo "    OK: llama-server found"
else
    echo "    MISSING: llama-server"
    echo "    Run ./setup.sh to download"
fi
if [[ -f "$EXT_DIR/models/qwen2.5-coder-3b-instruct-q6_k.gguf" ]]; then
    echo "    OK: Model found"
    ls -lh "$EXT_DIR/models/qwen2.5-coder-3b-instruct-q6_k.gguf"
else
    echo "    MISSING: Model file"
    echo "    Run ./setup.sh to download"
fi
echo ""

# 7. AE Preferences reminder
echo "[7] IMPORTANT: Check After Effects Preferences"
echo "    In AE: Edit > Preferences > Scripting & Expressions"
echo "    MUST ENABLE: \"Allow Scripts to Write Files and Access Network\""
echo ""

echo "========================================"
echo "DIAGNOSTIC COMPLETE"
echo "========================================"
echo ""
echo "If all checks pass but panel still doesn't show:"
echo "1. RESTART After Effects completely"
echo "2. Check Window > Extensions > AE Assistant"
echo "3. If still missing, check AE Console (Window > Console) for errors"
echo "4. Enable CEP debug: Chrome devtools at http://localhost:9222"
echo ""