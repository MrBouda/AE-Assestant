# AE Assistant — CEP Extension

**AI-powered rigging, animation & expression assistant for After Effects** — runs **Qwen2.5-Coder-3B-Instruct** locally via **llama.cpp** (GPU accelerated).

## 🎯 Features

| Category | Capabilities |
|----------|--------------|
| **🎭 Character Rigging** | Duik-style IK/FK limbs, stretchy IK, pole vectors, spine chains, master controllers, hand/foot controllers |
| **📝 Expressions** | Wiggle with UI sliders, loopOut (cycle/pingpong/offset), inertial bounce, spring physics, time-remap, linking, data-driven |
| **🎬 Animation** | Keyframe creation with easing, motion paths (bezier, elliptical, spiral), stagger/offset, text animators, shape layer animation |
| **🔧 Layer Management** | Parenting chains, null controllers, pre-compose automation, layer organization (rename, color, label, shy, lock) |
| **🎠 Specialized Rigs** | Carousel/slider rigs, text write-on, motion trails, particle systems, morphing |
| **🔍 Analysis** | Selection audit, performance optimization, rig validation, expression debugging |

## 🏗 Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  After Effects (CEP Panel)                                  │
│  ┌─────────────────┐    ┌─────────────────────────────┐    │
│  │  React-like UI  │◀──▶│  Node.js (main.js)          │    │
│  │  (HTML/CSS/JS)  │    │  - llama.cpp HTTP client    │    │
│  │  - Chat UI      │    │  - Model download/progress  │    │
│  │  - Quick actions│    │  - Server lifecycle         │    │
│  └────────┬────────┘    └──────────────┬──────────────┘    │
│           │                            │                    │
│           ▼                            ▼                    │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  ExtendScript Host (ae.jsx)                         │   │
│  │  - Full AE DOM access (project, comp, layers)       │   │
│  │  - Code execution via eval() in undo groups         │   │
│  │  - File/folder dialogs                              │   │
│  └─────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────┘
                              │
                              ▼
                    ┌─────────────────────┐
                    │  llama-server       │
                    │  (llama.cpp binary) │
                    │  - Qwen2.5-Coder    │
                    │  - GPU: CUDA/Metal  │
                    │  - HTTP API :8080   │
                    └─────────────────────┘
```

## 📋 Requirements

- **After Effects 2019+** (v16.0+)
- **Windows 10/11** or **macOS 11+** (Apple Silicon or Intel)
- **NVIDIA GPU** (recommended for CUDA) or **Apple Silicon** (Metal)
- **8 GB+ RAM** (model + context)
- **~4 GB disk** (binaries + model)

## 🚀 Installation

### Option 1: In-Panel Offline Assistant Install (Recommended)

No `setup.bat` / `setup.sh` download step is required anymore. The After Effects CEP panel verifies the local model and `llama.cpp` server on launch and installs missing files from inside After Effects.

#### macOS
```bash
# 1. Clone or download this repository
cd ae-assistant-cep

# 2. Enable CEP debug mode
defaults write com.adobe.CSXS.11 PlayerDebugMode 1

# 3. Copy to CEP extensions folder
cp -R . ~/Library/Application\ Support/Adobe/CEP/extensions/ae-assistant-cep
```

#### Windows (PowerShell)
```powershell
# 1. Navigate to extension folder
cd ae-assistant-cep

# 2. Enable CEP debug mode
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d "1" /f

# 3. Copy to CEP extensions folder
xcopy . "%APPDATA%\Adobe\CEP\extensions\ae-assistant-cep\" /E /I
```

#### First panel launch
1. Open `Window > Extensions > AE Assistant`.
2. If the model or `llama-server` is missing, the panel shows **Download Offline Assistant** with the calculated download size.
3. Click **Download Offline Assistant**. The panel downloads the correct `llama.cpp` build and the GGUF model with a progress bar.
4. The panel verifies `llama-server --version`, starts the server, calls `/health` and `/completion`, then shows **AI Ready**.

Backend selection is automatic:
- Windows + NVIDIA GPU → CUDA llama.cpp build + CUDA runtime DLL package.
- macOS → Metal-enabled llama.cpp build.
- No supported GPU / other setup → CPU fallback build.

### Option 2: Manual Installation

1. **Build llama.cpp** with GPU support:
   ```bash
   git clone https://github.com/ggerganov/llama.cpp
   cd llama.cpp
   # macOS (Metal):
   cmake -B build -DGGML_METAL=ON && cmake --build build --config Release -j8
   # Windows (CUDA):
   cmake -B build -DGGML_CUDA=ON && cmake --build build --config Release -j8
   ```

2. **Download model** (~2.5 GB):
   ```
   https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q6_k.gguf
   ```

3. **Place files** in extension structure:
   ```
   ae-assistant-cep/
   ├── bin/
   │   ├── win32/llama-server.exe     (Windows)
   │   └── darwin/llama-server        (macOS)
   ├── models/
   │   └── qwen2.5-coder-3b-instruct-q6_k.gguf
   ```

4. **Install extension** to CEP folder (see paths above).

5. **Enable "Allow Scripts to Write Files and Access Network"** in AE:
   `Edit > Preferences > Scripting & Expressions`

## 🎮 Usage

### First Launch
1. Open After Effects
2. `Window > Extensions > AE Assistant`
3. The extension verifies both the GGUF model and `llama-server` binary
4. If anything is missing, a **Download Offline Assistant** popup shows the calculated download size and selected backend (CUDA / Metal / CPU)
5. Watch the progress bar until download + extraction + verification completes
6. When `/health` and a test `/completion` pass, the status changes to **AI Ready**.

The chat prompt always includes a runtime block telling the model it is running inside **Adobe After Effects** via CEP/evalScript, plus a live AE context snapshot. The default llama.cpp context is **128K tokens** (`--ctx-size 131072`). v1.0.4 adds a real agent pipeline: instant built-in AE actions for common tasks, persistent `agent-memory.json` logs, remembered successful scripts for repeated requests, compact AE sensing (active comp layer stack, selected properties, keyframes, expressions, sources), static JSX normalization/validation before apply, performance modes, llama.cpp capability-based speed flags, and stronger anti-repeat sampling. Generation output defaults to **4K tokens** and stops when a complete JSX IIFE is produced. If an older llama-server is already running with a smaller context, the panel warns you to stop it so it can restart at 128K. If generated JSX fails in After Effects, the panel automatically sends the AE error back to the model once and applies the repaired script if it succeeds.

### Chat Interface
- **Type any request** — the AI has full context of your AE selection
- **Quick Actions** — one-click buttons for common tasks
- **Context Modes**:
  - 🎯 **Selection** (default) — includes selected layers
  - 📁 **Project** — includes full project structure
  - ❌ **None** — no AE context

### Example Prompts

```
"Create a carousel rig for 8 selected layers with a master controller to rotate through them"
"Add spring physics bounce to all Position keyframes on selected layers with UI sliders"
"Auto-rig this character: IK arms/legs, FK spine, head controller, stretchy limbs"
"Make a text write-on effect with blinking cursor on selected text layer"
"Create a motion trail effect: duplicate layer 10 times with decreasing opacity and offset"
"Add loopOut(pingpong) to all animated properties on selected layers"
"Parent selected layers in a chain with individual offset controllers"
"Create a shape layer morph animation between two paths"
```

### What Happens
1. AI generates **ExtendScript (JSX)** code
2. Code is **auto-applied** to After Effects via `eval()` in undo group
3. **Undoable** with single `Ctrl+Z`
4. Controller nulls created with **visual shapes + slider controls**

## ⚙️ Settings

Click the ⚙️ gear icon to configure:

| Setting | Description |
|---------|-------------|
| **Model Path** | Path to `.gguf` file (auto-detected) |
| **llama.cpp Binary** | Path to `llama-server` (bundled) |
| **Context Size** | 4K/8K/16K/32K/64K/128K tokens (default 128K input context) |
| **Max Output Tokens** | 1K/2K/4K/8K generated tokens (default 4K to prevent repetition loops) |
| **Performance Mode** | Fastest / Balanced Smart / Deep Accuracy. Fastest uses shorter output and speed-oriented server options; Deep allows longer reasoning. |
| **Smart AE Context** | Sends compact live AE context: active comp, layer stack, selected layers, selected properties, keyframes, effects, expressions, and sources. |
| **Agent Memory Logs** | Successful scripts and recent outcomes are stored in `~/.ae-assistant/agent-memory.json`; ask “show logs” to view them. Repeated identical requests can reuse remembered scripts instantly. |
| **GPU Layers** | -1 = all, 0 = CPU only, N = specific layers |
| **Threads** | CPU threads for inference (default 8) |
| **Auto-start Server** | Launch llama-server on panel open |
| **Keep Server Running** | Persist server between sessions |

## 🛠 Development

### Structure
```
ae-assistant-cep/
├── CSXS/manifest.xml          # Extension manifest
├── src/
│   ├── index.html             # Main panel UI
│   ├── css/main.css           # Styles (AE dark theme)
│   ├── js/
│   │   ├── main.js            # Panel logic (Node.js + CEP)
│   │   └── vendor/cep.js      # CSInterface polyfill
│   └── assets/icon.png        # Panel icon
├── host/ae.jsx                # ExtendScript host (AE DOM)
├── bin/win32|darwin/          # llama-server binaries
├── models/                    # .gguf model files
├── setup.sh / setup.bat       # Optional legacy installers (panel installer is preferred)
├── .debug                     # CEP debug port (8888)
└── package.json               # Metadata
```

### Debugging
1. **Enable debug mode** (see Installation)
2. **Open DevTools**: In AE, right-click panel > "Inspect Element" (or Cmd/Ctrl+Shift+I)
3. **Console logs** appear in DevTools
4. **ExtendScript debugging**: Use VS Code with "ExtendScript Debugger" extension

### Testing Without AE
Open `src/index.html` in browser — UI works but AE calls are mocked via `cep.js`.

## 🔧 Troubleshooting

| Issue | Solution |
|-------|----------|
| "Extension not loading" | Check `PlayerDebugMode=1` in registry/plist; restart AE |
| "Model not found" | Click Settings > Browse Model, or Download from HF |
| "Server won't start" | Check `llama-server` binary exists in `bin/<platform>/`; try running manually |
| "GPU not used" | Verify CUDA/Metal: run `llama-server -h` shows `GGML_CUDA` or `GGML_METAL` |
| "Code not applied" | Check DevTools console; code must be valid ES3 ExtendScript |
| "Permission denied" | Enable "Allow Scripts to Write Files and Access Network" in AE prefs |

### Logs
- **Panel logs**: DevTools Console
- **llama-server logs**: Terminal where AE was launched (or check `~/Library/Logs/Adobe/After Effects/`)
- **ExtendScript logs**: `$.writeln()` appears in AE's `Console` panel (Window > Console)

## 📦 Packaging for Distribution

```bash
# Create distributable zip (excludes binaries/model)
npm run package
# Output: ae-assistant-cep.zip
```

For production: **Sign the extension** with Adobe's ZXPSignCmd and distribute as `.zxp`.

## 📄 License

**MIT License** — Free for personal and commercial use.

**Model Licenses:**
- **Qwen2.5-Coder** — Apache 2.0 (commercial ✓)
- **llama.cpp** — MIT

## 🙏 Credits

- **llama.cpp** by ggerganov — Local LLM inference engine
- **Qwen2.5-Coder** by Qwen Team — Code-specialized model
- **ae-comfyui-rmbg** by gabrieledigiu-maker — Architecture inspiration
- **CEP** by Adobe — Extension framework

---

**Built for motion designers who want AI superpowers without leaving After Effects.**