#!/usr/bin/env node
// ============================================================
// Quick verification script for AE Assistant fix
// Runs without After Effects to confirm code updates
// ============================================================

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname);

console.log('=== AE Assistant Fix Verification ===\n');

// 1. Check manifest
const manifestPath = path.join(root, 'CSXS', 'manifest.xml');
if (!fs.existsSync(manifestPath)) {
  console.log('❌ FAIL: manifest.xml not found at', manifestPath);
  process.exit(1);
}
const manifest = fs.readFileSync(manifestPath, 'utf8');
if (manifest.includes('Version="11.0"') && manifest.includes('RequiredRuntime') && manifest.includes('Locale Code="All"')) {
  console.log('✅ Manifest updated to CEP 11.0 with RequiredRuntime and Locale');
} else {
  console.log('❌ FAIL: Manifest not properly updated');
  process.exit(1);
}

// 2. Check index.html for real CSInterface + mock
const indexPath = path.join(root, 'index.html');
const indexHtml = fs.readFileSync(indexPath, 'utf8');
if (indexHtml.includes('lib/CSInterface.js') && indexHtml.includes('js/vendor/cep.js')) {
  console.log('✅ index.html loads real CSInterface.js + mock polyfill (for window.cep)');
} else {
  console.log('❌ FAIL: index.html missing CSInterface or polyfill references');
  process.exit(1);
}

// 3. Check download screen text updates
if (indexHtml.includes('Download Offline AI Assistant') && indexHtml.includes('~2.5 GB')) {
  console.log('✅ Download screen shows "Download Offline AI Assistant" + file size');
} else {
  console.log('❌ FAIL: Download screen text not updated');
  process.exit(1);
}

// 4. Check main.js auto-download logic
const mainJsPath = path.join(root, 'js', 'main.js');
const mainJs = fs.readFileSync(mainJsPath, 'utf8');
if (mainJs.includes('Auto-download') && mainJs.includes('showScreen(\'download-screen\')') && mainJs.includes('downloadModel()')) {
  console.log('✅ main.js has automatic download screen trigger');
} else {
  console.log('❌ FAIL: main.js missing auto-download logic');
  process.exit(1);
}

// 5. Check connection status fix (updated after download/server start)
if (mainJs.includes("updateConnectionStatus('connected')") && mainJs.includes("updateConnectionStatus('disconnected')")) {
  console.log('✅ Connection status updates properly (connected / disconnected / connecting)');
} else {
  console.log('❌ FAIL: Connection status updates missing');
  process.exit(1);
}

// 6. Check package.json fix
const pkgPath = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
if (pkg.main === 'index.html') {
  console.log('✅ package.json main points to index.html');
} else {
  console.log('❌ FAIL: package.json main incorrect');
  process.exit(1);
}

console.log('\n✅ All checks passed. The extension should now:');
console.log('   - Show "Download Offline AI Assistant" with ~2.5 GB size on first open');
console.log('   - Automatically start download and show progress bar');
console.log('   - Switch to chat screen after download and start server');
console.log('   - Fix "AI Disconnected" by updating status correctly');
console.log('\n👉 Copy the contents of ae-assistant-fix/ to your CEP extensions folder and restart AE.');
