# Why AE Assistant Isn't Showing in Window > Extensions

Based on the **Linkup** extension pattern and CEP requirements, here are the **exact reasons** and fixes:

---

## ❌ Top 5 Reasons (Check in Order)

### 1. **Extension Not in Correct CEP Folder** (Most Common)
```
❌ WRONG:  /home/user/ae-assistant-cep/          (source folder)
✅ RIGHT:  %APPDATA%\Adobe\CEP\extensions\ae-assistant-cep\  (Windows)
✅ RIGHT:  ~/Library/Application Support/Adobe/CEP/extensions/ae-assistant-cep/  (macOS)
```
**Fix:** Run `setup.bat` (Windows) or `./setup.sh` (macOS) — it copies to the correct location.

---

### 2. **PlayerDebugMode Not Enabled** (Required for Unsigned Extensions)
```powershell
# Windows (Run as Admin)
reg add "HKCU\Software\Adobe\CSXS.11" /v PlayerDebugMode /t REG_SZ /d "1" /f
```
```bash
# macOS
defaults write com.adobe.CSXS.11 PlayerDebugMode 1
```
```bash
# Linux
mkdir -p ~/.adobe/CEP/11/Preferences && echo "PlayerDebugMode=1" > ~/.adobe/CEP/11/Preferences/PlayerDebugMode
```
**Verify:** Run `diagnose.bat` / `diagnose.sh` — it checks this automatically.

---

### 3. **After Effects Preferences Not Set**
**In AE:** `Edit > Preferences > Scripting & Expressions`
☑ **Enable: "Allow Scripts to Write Files and Access Network"**

Without this, the ExtendScript host (`ae.jsx`) cannot:
- Read/write files (model, settings, logs)
- Access network (llama.cpp HTTP API)
- Browse for files

---

### 4. **Manifest.xml Issues**
**Must have exactly:**
```xml
<MainPath>./index.html</MainPath>
<ScriptPath>./ae.jsx</ScriptPath>
```
**Not:** `src/index.html`, `host/ae.jsx`, or absolute paths.

**Run diagnostic:** `diagnose.bat` validates this.

---

### 5. **After Effects Not Restarted**
**CEP only scans extensions on startup.**
- Close **all** AE instances
- Restart AE
- Then: `Window > Extensions > AE Assistant`

---

## 🔍 Run Full Diagnostic

**Windows:**
```powershell
cd /home/user/ae-assistant-cep
.\diagnose.bat
```

**macOS/Linux:**
```bash
cd /home/user/ae-assistant-cep
chmod +x diagnose.sh
./diagnose.sh
```

This checks **all 7 critical points** and tells you exactly what's wrong.

---

## 📋 Linkup vs Our Structure (Must Match)

| File | Linkup | Ours | Status |
|------|--------|------|--------|
| `index.html` | Root | Root | ✅ |
| Host script | `Linkup.jsx` (root) | `ae.jsx` (root) | ✅ |
| `mimetype` | Root | Root | ✅ |
| `manifest.xml` | `CSXS/manifest.xml` | `CSXS/manifest.xml` | ✅ |
| `MainPath` | `./index.html` | `./index.html` | ✅ |
| `ScriptPath` | `./Linkup.jsx` | `./ae.jsx` | ✅ |
| CEF flags | `--persist-session-cookies`<br>`--remote-debugging-port=9222`<br>`--enable-nodejs` | Same | ✅ |
| Icons | SVG | SVG | ✅ |

---

## 🚨 Still Not Showing? Debug Steps

### 1. Check AE Console
`Window > Console` — look for:
- `CEP: Extension com.aeassistant.panel loaded` ✅
- `CEP: Failed to load extension` ❌ (shows error)

### 2. Chrome DevTools (CEP Debug)
1. Enable `PlayerDebugMode=1`
2. Restart AE
3. Open Chrome: `http://localhost:9222`
4. Click your extension → inspect Console/Network

### 3. Common Console Errors & Fixes

| Error | Fix |
|-------|-----|
| `Failed to load resource: net::ERR_FILE_NOT_FOUND` | `MainPath`/`ScriptPath` wrong in manifest |
| `CSInterface not defined` | `cep.js` not loaded (check `index.html` script tag) |
| `evalScript failed` | `ae.jsx` not found or syntax error |
| `Permission denied` | AE Preferences: "Allow Scripts to Write Files" OFF |

### 4. Force Re-register Extension
```powershell
# Windows - delete cache
rm "$env:APPDATA\Adobe\CEP\Cache\*" -Recurse -Force
# Then restart AE
```

---

## ✅ Quick Fix Checklist

Run these **in order** until it works:

- [ ] Run `setup.bat` / `./setup.sh` (copies to CEP folder + downloads AI)
- [ ] Enable `PlayerDebugMode=1` (diagnose script does this)
- [ ] In AE: `Edit > Preferences > Scripting > Allow Scripts to Write Files` ☑
- [ ] **Restart AE completely**
- [ ] Check `Window > Extensions > AE Assistant`
- [ ] If still missing: run `diagnose.bat` / `./diagnose.sh`
- [ ] Check `Window > Console` for errors
- [ ] Open `http://localhost:9222` in Chrome for devtools

---

## 🎯 The One Command That Fixes Everything

**Windows (PowerShell Admin):**
```powershell
cd /home/user/ae-assistant-cep; .\setup.bat; .\diagnose.bat
```

**macOS/Linux:**
```bash
cd /home/user/ae-assistant-cep; chmod +x setup.sh diagnose.sh; ./setup.sh; ./diagnose.sh
```

This installs, configures, and validates in one go.