// ============================================================
// AE Assistant CEP Extension — Main Entry Point
// Handles UI, in-panel offline installer, llama.cpp, AE communication
// ============================================================

(function() {
    'use strict';

    // --- Constants ---
    const MODEL = {
        fileName: 'qwen2.5-coder-3b-instruct-q6_k.gguf',
        label: 'Qwen2.5-Coder-3B-Instruct Q6_K model',
        url: 'https://huggingface.co/Qwen/Qwen2.5-Coder-3B-Instruct-GGUF/resolve/main/qwen2.5-coder-3b-instruct-q6_k.gguf',
        fallbackSize: 2793411008,
        minExpectedSize: 2400000000
    };

    const LLAMA_RELEASE_API = 'https://api.github.com/repos/ggml-org/llama.cpp/releases/latest';

    // Fallback release asset list. Used only if GitHub API is unavailable.
    const FALLBACK_LLAMA_RELEASE = {
        tag_name: 'b10068',
        assets: [
            { name: 'cudart-llama-bin-win-cuda-12.4-x64.zip', size: 391443627, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/cudart-llama-bin-win-cuda-12.4-x64.zip' },
            { name: 'cudart-llama-bin-win-cuda-13.3-x64.zip', size: 390970417, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/cudart-llama-bin-win-cuda-13.3-x64.zip' },
            { name: 'llama-b10068-bin-macos-arm64.tar.gz', size: 10603591, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-macos-arm64.tar.gz' },
            { name: 'llama-b10068-bin-macos-x64.tar.gz', size: 10876051, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-macos-x64.tar.gz' },
            { name: 'llama-b10068-bin-ubuntu-arm64.tar.gz', size: 12971827, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-ubuntu-arm64.tar.gz' },
            { name: 'llama-b10068-bin-ubuntu-x64.tar.gz', size: 16066558, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-ubuntu-x64.tar.gz' },
            { name: 'llama-b10068-bin-win-cpu-arm64.zip', size: 11856954, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-cpu-arm64.zip' },
            { name: 'llama-b10068-bin-win-cpu-x64.zip', size: 18007324, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-cpu-x64.zip' },
            { name: 'llama-b10068-bin-win-cuda-12.4-x64.zip', size: 249038576, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-cuda-12.4-x64.zip' },
            { name: 'llama-b10068-bin-win-cuda-13.3-x64.zip', size: 145584371, browser_download_url: 'https://github.com/ggml-org/llama.cpp/releases/download/b10068/llama-b10068-bin-win-cuda-13.3-x64.zip' }
        ]
    };

    const DEFAULT_SETTINGS = {
        settingsVersion: 4,
        contextSize: 131072,
        gpuLayers: -1,
        threads: Math.max(4, Math.min(12, (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 8)),
        autoStartServer: true,
        keepServerRunning: false,
        llamaBackend: '',
        maxOutputTokens: 4096,
        performanceMode: 'balanced',
        smartContext: true,
        autoRepairErrors: true
    };

    // --- Global State ---
    const state = {
        modelDownloaded: false,
        llamaInstalled: false,
        serverRunning: false,
        serverProcess: null,
        serverPort: 8080,
        modelPath: '',
        llamaPath: '',
        settings: {},
        contextMode: 'selection', // 'selection' | 'project' | 'none'
        messageId: 0,
        abortController: null,
        isStreaming: false,
        installPlan: null,
        installing: false,
        downloadCancelled: false,
        currentDownloadRequest: null,
        lastServerLog: '',
        llamaHelp: '',
        llamaCapabilitiesLoaded: false,
        chatHistory: [],
        agentMemory: { version: 1, logs: [], scripts: [] }
    };

    // --- Node Modules (CEP must run with --enable-nodejs) ---
    const node = (function() {
        try {
            if (typeof require === 'function') {
                return {
                    fs: require('fs'),
                    path: require('path'),
                    os: require('os'),
                    cp: require('child_process'),
                    http: require('http'),
                    https: require('https')
                };
            }
        } catch (e) {}
        return {};
    })();

    const fs = node.fs;
    const path = node.path;
    const cp = node.cp;
    const http = node.http;
    const https = node.https;

    // --- DOM Elements ---
    const els = {};

    // --- Utility Functions ---
    function $(sel, ctx = document) { return ctx.querySelector(sel); }
    function $$(sel, ctx = document) { return Array.from(ctx.querySelectorAll(sel)); }

    function createEl(tag, attrs = {}, children = []) {
        const el = document.createElement(tag);
        Object.entries(attrs).forEach(([k, v]) => {
            if (k === 'class') el.className = v;
            else if (k === 'style') Object.assign(el.style, v);
            else if (k === 'innerHTML') el.innerHTML = v;
            else if (k === 'textContent') el.textContent = v;
            else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
            else el.setAttribute(k, v);
        });
        children.forEach(c => {
            if (typeof c === 'string') el.appendChild(document.createTextNode(c));
            else if (c) el.appendChild(c);
        });
        return el;
    }

    function showToast(message, type = 'info', duration = 4500) {
        const container = $('#toast-container');
        if (!container) return;
        const icons = {
            success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"></polyline></svg>',
            error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>',
            info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>',
            warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>'
        };
        const toast = createEl('div', { class: `toast ${type}` }, [
            createEl('div', { class: 'toast-icon', innerHTML: icons[type] || icons.info }),
            createEl('div', { class: 'toast-message' }, [message]),
            createEl('button', { class: 'toast-close', onclick: () => toast.remove() }, ['×'])
        ]);
        container.appendChild(toast);
        setTimeout(() => {
            toast.style.animation = 'slideIn 200ms ease reverse';
            setTimeout(() => toast.remove(), 220);
        }, duration);
    }

    function showScreen(id) {
        $$('.screen').forEach(s => s.classList.add('hidden'));
        const screen = $(`#${id}`);
        if (screen) screen.classList.remove('hidden');
    }

    function escapeHtml(str) {
        return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function formatBytes(bytes, decimals = 1) {
        bytes = Number(bytes || 0);
        if (!bytes) return 'unknown size';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
        const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(decimals)) + ' ' + sizes[i];
    }

    function formatTokens(tokens) {
        tokens = Number(tokens || 0);
        if (tokens >= 1000) return Math.round(tokens / 1000) + 'K';
        return String(tokens || 0);
    }

    function getMaxOutputTokens() {
        const ctx = Number(state.settings.contextSize || 131072);
        const configured = Number(state.settings.maxOutputTokens || 4096);
        const mode = state.settings.performanceMode || 'balanced';
        const modeCap = mode === 'fast' ? 2048 : (mode === 'deep' ? 8192 : 4096);
        return Math.max(1024, Math.min(8192, configured, modeCap, Math.floor(ctx / 2)));
    }

    function getSamplingSettings() {
        const mode = state.settings.performanceMode || 'balanced';
        if (mode === 'fast') {
            return { temperature: 0.03, top_p: 0.72, top_k: 30, repeat_penalty: 1.22, repeat_last_n: 1536, presence_penalty: 0.1, frequency_penalty: 0.35 };
        }
        if (mode === 'deep') {
            return { temperature: 0.08, top_p: 0.86, top_k: 50, repeat_penalty: 1.16, repeat_last_n: 3072, presence_penalty: 0.12, frequency_penalty: 0.25 };
        }
        return { temperature: 0.05, top_p: 0.8, top_k: 40, repeat_penalty: 1.18, repeat_last_n: 2048, presence_penalty: 0.15, frequency_penalty: 0.28 };
    }

    function applySamplingSettings(payload) {
        const sampling = getSamplingSettings();
        Object.keys(sampling).forEach(k => payload[k] = sampling[k]);
        // Newer llama.cpp builds support DRY sampling; older builds ignore unknown fields.
        payload.dry_multiplier = 0.8;
        payload.dry_base = 1.75;
        payload.dry_allowed_length = 2;
        payload.dry_penalty_last_n = sampling.repeat_last_n || 2048;
        return payload;
    }

    function truncateMiddle(text, maxChars) {
        text = String(text == null ? '' : text);
        if (!maxChars || text.length <= maxChars) return text;
        const keep = Math.floor((maxChars - 80) / 2);
        return text.slice(0, keep) + '\n... [trimmed for speed] ...\n' + text.slice(-keep);
    }

    function compactOneLine(text, maxChars) {
        return truncateMiddle(String(text == null ? '' : text).replace(/\s+/g, ' ').trim(), maxChars || 240);
    }

    function buildChatPrompt(systemPrompt, userPrompt) {
        return `<|im_start|>system\n${systemPrompt}<|im_end|>\n<|im_start|>user\n${userPrompt}<|im_end|>\n<|im_start|>assistant\n`;
    }

    function buildRuntimeContext() {
        return [
            'RUNTIME ENVIRONMENT:',
            '- You are running INSIDE Adobe After Effects as the AE Assistant CEP extension panel.',
            '- The host application is Adobe After Effects only, not Premiere, Photoshop, Blender, a browser, Node.js, or Python.',
            '- Generated code is executed inside After Effects by CSInterface.evalScript() -> aeAssistant.applyAECode(code).',
            '- Therefore every answer must target the current After Effects project, active composition, selected layers, and selected properties.',
            '- Use After Effects ExtendScript JSX only (ECMAScript 3 syntax). No imports, no npm modules, no DOM/browser APIs, no Python, no shell commands.',
            `- llama.cpp context window configured by the extension: ${formatTokens(state.settings.contextSize || 131072)} tokens.`,
            `- Maximum response length for this request: ${formatTokens(getMaxOutputTokens())} tokens. Finish the JSX, then stop.`
        ].join('\n');
    }

    function mergeStreamContent(previous, chunk) {
        chunk = String(chunk || '');
        if (!chunk) return previous;

        // Some llama.cpp builds stream token deltas, others can stream cumulative
        // content. This prevents duplicated/cumulative chunks from appearing as
        // repeated text in the panel.
        if (chunk.indexOf(previous) === 0 && chunk.length > previous.length) return chunk;
        if (previous.endsWith(chunk)) return previous;

        const maxOverlap = Math.min(previous.length, chunk.length, 2000);
        for (let i = maxOverlap; i > 0; i--) {
            if (previous.slice(-i) === chunk.slice(0, i)) return previous + chunk.slice(i);
        }
        return previous + chunk;
    }

    function detectRepetitionLoop(text) {
        text = String(text || '');
        if (text.length < 180) return null;

        // Repeated line loop, e.g. the model keeps printing the same JSX line.
        const lines = text.split(/\r?\n/);
        if (lines.length >= 8) {
            const last = lines[lines.length - 1].trim() ? lines[lines.length - 1] : lines[lines.length - 2];
            if (last && last.trim().length >= 8) {
                let count = 0;
                for (let i = lines.length - 1; i >= 0; i--) {
                    const line = lines[i].trim() ? lines[i] : (i > 0 ? lines[i - 1] : '');
                    if (line === last) count++;
                    else if (line.trim()) break;
                    if (count >= 5) return { type: 'line', pattern: last, count };
                }
            }
        }

        // Repeated character sequence loop.
        const maxUnit = Math.min(500, Math.floor(text.length / 3));
        for (let unit = 24; unit <= maxUnit; unit++) {
            const pattern = text.slice(-unit);
            if (!/\S/.test(pattern)) continue;
            let count = 1;
            while (count < 8) {
                const start = text.length - unit * (count + 1);
                const end = text.length - unit * count;
                if (start < 0) break;
                if (text.slice(start, end) === pattern) count++;
                else break;
            }
            if (count >= 3) return { type: 'sequence', unit, pattern, count };
        }
        return null;
    }

    function trimRepetitionLoop(text, loop) {
        if (!loop) return text;
        if (loop.type === 'sequence') {
            return text.slice(0, text.length - loop.unit * (loop.count - 1)).replace(/\s+$/, '') + '\n';
        }
        if (loop.type === 'line') {
            const lines = text.split(/\r?\n/);
            let removed = 0;
            for (let i = lines.length - 1; i >= 0 && removed < loop.count - 1; i--) {
                if (lines[i] === loop.pattern) {
                    lines.splice(i, 1);
                    removed++;
                }
            }
            return lines.join('\n').replace(/\s+$/, '') + '\n';
        }
        return text;
    }

    function looksLikeCompleteJSX(text) {
        const t = String(text || '').trim();
        return t.length > 120 && /^\(function\s*\(\s*\)\s*\{/.test(t) && /\}\)\(\);$/.test(t);
    }

    function cleanFinalModelText(text) {
        let cleaned = String(text || '');
        for (let i = 0; i < 3; i++) {
            const loop = detectRepetitionLoop(cleaned);
            if (!loop) break;
            cleaned = trimRepetitionLoop(cleaned, loop);
        }
        return cleaned;
    }

    function normalizeRequest(text) {
        return String(text || '').toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, ' ').replace(/\s+/g, ' ').trim();
    }

    function hashString(text) {
        text = String(text || '');
        let h = 2166136261;
        for (let i = 0; i < text.length; i++) {
            h ^= text.charCodeAt(i);
            h += (h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24);
        }
        return ('00000000' + (h >>> 0).toString(16)).slice(-8);
    }

    function getAgentMemoryPath() {
        try {
            const home = (typeof process !== 'undefined' && (process.env.HOME || process.env.USERPROFILE)) || '';
            if (home) {
                const dir = joinPath(home, '.ae-assistant');
                ensureDir(dir);
                return joinPath(dir, 'agent-memory.json');
            }
        } catch (e) {}
        return joinPath(getExtensionPath(), 'agent-memory.json');
    }

    function loadAgentMemory() {
        try {
            if (fs && fileExists(getAgentMemoryPath())) {
                const data = JSON.parse(fs.readFileSync(getAgentMemoryPath(), 'utf8'));
                state.agentMemory = Object.assign({ version: 1, logs: [], scripts: [] }, data || {});
                state.chatHistory = (state.agentMemory.logs || []).slice(-6).map(l => ({
                    request: l.request || '',
                    outcome: l.outcome || '',
                    note: l.note || ''
                }));
            }
        } catch (e) {
            state.agentMemory = { version: 1, logs: [], scripts: [] };
        }
    }

    function saveAgentMemory() {
        if (!fs) return;
        try {
            const mem = state.agentMemory || { version: 1, logs: [], scripts: [] };
            mem.logs = (mem.logs || []).slice(-120);
            mem.scripts = (mem.scripts || []).slice(-80);
            fs.writeFileSync(getAgentMemoryPath(), JSON.stringify(mem, null, 2), 'utf8');
        } catch (e) {
            console.warn('Could not save agent memory:', e);
        }
    }

    function rememberTurn(request, outcome, note) {
        const entry = {
            time: new Date().toISOString(),
            request: compactOneLine(request, 260),
            key: normalizeRequest(request),
            outcome: compactOneLine(outcome, 120),
            note: compactOneLine(note || '', 220)
        };
        state.chatHistory.push(entry);
        if (state.chatHistory.length > 6) state.chatHistory = state.chatHistory.slice(-6);
        state.agentMemory.logs = state.agentMemory.logs || [];
        state.agentMemory.logs.push(entry);
        saveAgentMemory();
    }

    function rememberSuccessfulScript(request, code, source) {
        if (!code) return;
        state.agentMemory.scripts = state.agentMemory.scripts || [];
        const key = normalizeRequest(request);
        const entry = {
            time: new Date().toISOString(),
            key,
            request: compactOneLine(request, 260),
            source: source || 'ai',
            code,
            codeHash: hashString(code),
            usesSelection: /selectedLayers|selectedProperties|activeItem/.test(code),
            hardcodedLayerName: /\.layer\s*\(\s*["']/.test(code)
        };
        state.agentMemory.scripts = state.agentMemory.scripts.filter(s => s.key !== key || s.codeHash !== entry.codeHash);
        state.agentMemory.scripts.push(entry);
        state.agentMemory.scripts = state.agentMemory.scripts.slice(-80);
        saveAgentMemory();
    }

    function findRememberedScript(request) {
        const key = normalizeRequest(request);
        if (!key || key.length < 4) return null;
        const scripts = (state.agentMemory && state.agentMemory.scripts) || [];
        for (let i = scripts.length - 1; i >= 0; i--) {
            const item = scripts[i];
            if (item.key === key && item.code && !item.hardcodedLayerName) return item;
        }
        return null;
    }

    function buildConversationMemory() {
        const logs = ((state.agentMemory && state.agentMemory.logs) || []).slice(-6);
        if (!logs.length && !state.chatHistory.length) return '';
        let out = 'AGENT MEMORY LOGS (use to avoid repeating the same failed process):\n';
        (logs.length ? logs : state.chatHistory).slice(-5).forEach((m, i) => {
            out += `${i + 1}. Request: ${m.request} | Outcome: ${m.outcome}`;
            if (m.note) out += ` | Note: ${m.note}`;
            out += '\n';
        });
        return out;
    }

    function showAgentLogs() {
        const logs = ((state.agentMemory && state.agentMemory.logs) || []).slice(-20).reverse();
        const scripts = ((state.agentMemory && state.agentMemory.scripts) || []).slice(-12).reverse();
        let html = '<h3>Agent Memory Logs</h3>';
        if (!logs.length) html += '<p>No logs yet.</p>';
        else {
            html += '<ul>';
            logs.forEach(l => html += `<li><strong>${escapeHtml(l.outcome || '')}</strong> — ${escapeHtml(l.request || '')}<br><span class="hint">${escapeHtml(l.note || '')}</span></li>`);
            html += '</ul>';
        }
        html += '<h3>Remembered Successful Scripts</h3>';
        if (!scripts.length) html += '<p>No remembered scripts yet.</p>';
        else {
            html += '<ul>';
            scripts.forEach(s => html += `<li>${escapeHtml(s.request || '')} <span class="hint">${escapeHtml(s.source || 'ai')} ${escapeHtml(s.codeHash || '')}</span></li>`);
            html += '</ul>';
        }
        addMessage('assistant', html, false);
    }

    function validateGeneratedJSX(code) {
        const issues = [];
        const text = String(code || '');
        if (!/^\s*\(function\s*\(\s*\)\s*\{/.test(text)) issues.push('Code is not wrapped in (function(){ ... })();');
        if (!/\}\)\(\);\s*$/.test(text)) issues.push('Code does not end with })();');
        if (/\b(let|const)\b/.test(text)) issues.push('Uses let/const; ExtendScript needs var.');
        if (/=>/.test(text)) issues.push('Uses arrow functions; ExtendScript does not support them.');
        if (/\?\./.test(text)) issues.push('Uses optional chaining; ExtendScript does not support it.');
        if (/`/.test(text)) issues.push('Uses template strings; ExtendScript does not support them.');
        if (/\b(require|import|fetch|XMLHttpRequest|document|window|process)\b/.test(text)) issues.push('Uses browser/Node APIs that do not run in AE ExtendScript.');
        if (/\.forEach\s*\(|\.map\s*\(|\.filter\s*\(/.test(text)) issues.push('Uses modern Array methods; use ES3 for loops for reliability.');
        return { ok: issues.length === 0, issues };
    }

    function normalizeGeneratedCode(code) {
        let text = cleanFinalModelText(String(code || ''));
        text = text.replace(/^```(?:jsx|javascript|js)?\s*/i, '').replace(/```\s*$/i, '').trim();
        text = trimToFirstIIFE(text);
        text = text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');
        text = text.replace(/^[\s;]*(?:"use strict"|'use strict');?/i, '');
        // Safe ES3 downgrade for common model mistakes.
        text = text.replace(/\bconst\s+/g, 'var ').replace(/\blet\s+/g, 'var ');
        if (!/^\s*\(function\s*\(\s*\)\s*\{/.test(text)) {
            text = '(function(){\n' + text + '\n})();';
        }
        return text.trim();
    }

    function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

    function hasNode() { return !!(fs && path && cp && http && https); }

    function getExtensionPath() {
        if (typeof __dirname !== 'undefined') return __dirname;
        try {
            const urlPath = decodeURIComponent(window.location.pathname);
            return urlPath.replace(/\/[^/]*$/, '');
        } catch (e) {
            return '.';
        }
    }

    function joinPath() {
        if (path) return path.join.apply(path, arguments);
        return Array.from(arguments).join('/').replace(/\/+/g, '/');
    }

    function fileExists(p) {
        try { return !!p && fs && fs.existsSync(p); } catch (e) { return false; }
    }

    function ensureDir(dir) {
        if (!fs) return;
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    }

    function removeFileSafe(p) {
        try { if (fileExists(p)) fs.unlinkSync(p); } catch (e) {}
    }

    function removeDirSafe(dir) {
        try {
            if (fileExists(dir)) fs.rmSync(dir, { recursive: true, force: true });
        } catch (e) {
            try {
                // Node 12 fallback
                if (fileExists(dir)) {
                    fs.readdirSync(dir).forEach(name => {
                        const full = joinPath(dir, name);
                        const st = fs.statSync(full);
                        if (st.isDirectory()) removeDirSafe(full);
                        else removeFileSafe(full);
                    });
                    fs.rmdirSync(dir);
                }
            } catch (ee) {}
        }
    }

    function getFileSize(p) {
        try { return fs.statSync(p).size; } catch (e) { return 0; }
    }

    function safeBaseName(name) {
        return String(name || 'download').replace(/[^a-zA-Z0-9._-]/g, '_');
    }

    function execFilePromise(cmd, args = [], opts = {}) {
        return new Promise(resolve => {
            if (!cp) return resolve({ ok: false, stdout: '', stderr: 'Node child_process unavailable' });
            cp.execFile(cmd, args, Object.assign({ timeout: 12000, windowsHide: true }, opts), (err, stdout, stderr) => {
                resolve({ ok: !err, code: err && (err.code || err.signal), error: err, stdout: stdout || '', stderr: stderr || '' });
            });
        });
    }

    function execShellPromise(command, opts = {}) {
        return new Promise(resolve => {
            if (!cp) return resolve({ ok: false, stdout: '', stderr: 'Node child_process unavailable' });
            cp.exec(command, Object.assign({ timeout: 12000, windowsHide: true }, opts), (err, stdout, stderr) => {
                resolve({ ok: !err, code: err && (err.code || err.signal), error: err, stdout: stdout || '', stderr: stderr || '' });
            });
        });
    }

    // --- Settings Management ---
    function getSettingsPath() {
        return joinPath(getExtensionPath(), 'settings.json');
    }

    async function loadSettings() {
        state.settings = Object.assign({}, DEFAULT_SETTINGS);
        try {
            if (fs && fileExists(getSettingsPath())) {
                const data = fs.readFileSync(getSettingsPath(), 'utf8');
                const stored = JSON.parse(data);
                state.settings = Object.assign({}, DEFAULT_SETTINGS, stored);

                // v2 enables the model's 128K context by default. Existing installs that
                // still have the old 8K default are upgraded once; users can lower it later.
                if (!stored.settingsVersion || (stored.contextSize === 8192 && stored.settingsVersion < 2)) {
                    state.settings.contextSize = 131072;
                }
                // v3 fixes runaway repeated text by lowering default generation length
                // and enabling stronger anti-repeat sampling. Keep 128K context, but
                // do not force every reply to be extremely long.
                if (!stored.settingsVersion || stored.settingsVersion < 3 || Number(stored.maxOutputTokens || 0) > 8192) {
                    state.settings.maxOutputTokens = 4096;
                }
                if (!stored.settingsVersion || stored.settingsVersion < 4) {
                    state.settings.performanceMode = 'balanced';
                    state.settings.smartContext = true;
                }
                state.settings.settingsVersion = 4;
            }
        } catch (e) {
            state.settings = Object.assign({}, DEFAULT_SETTINGS);
        }
        applySettingsToUI();
    }

    async function saveSettings(silent = false) {
        const modelPathEl = $('#model-path');
        const llamaPathEl = $('#llama-path');
        state.settings = Object.assign({}, state.settings, {
            modelPath: modelPathEl ? modelPathEl.value : state.modelPath,
            llamaPath: llamaPathEl ? llamaPathEl.value : state.llamaPath,
            settingsVersion: 4,
            contextSize: parseInt(($('#context-size') && $('#context-size').value) || state.settings.contextSize || 131072, 10),
            maxOutputTokens: parseInt(($('#max-output-tokens') && $('#max-output-tokens').value) || state.settings.maxOutputTokens || 4096, 10),
            performanceMode: ($('#performance-mode') && $('#performance-mode').value) || state.settings.performanceMode || 'balanced',
            smartContext: $('#smart-context') ? $('#smart-context').checked : state.settings.smartContext !== false,
            gpuLayers: parseInt(($('#gpu-layers') && $('#gpu-layers').value) || state.settings.gpuLayers || -1, 10),
            threads: parseInt(($('#threads') && $('#threads').value) || state.settings.threads || 8, 10),
            autoStartServer: $('#auto-start-server') ? $('#auto-start-server').checked : state.settings.autoStartServer !== false,
            keepServerRunning: $('#keep-server-running') ? $('#keep-server-running').checked : !!state.settings.keepServerRunning,
            llamaBackend: state.settings.llamaBackend || ''
        });

        if (fs) {
            try {
                fs.writeFileSync(getSettingsPath(), JSON.stringify(state.settings, null, 2), 'utf8');
                if (!silent) showToast('Settings saved', 'success');
            } catch (e) {
                showToast('Could not save settings: ' + e.message, 'error');
            }
        }
    }

    function applySettingsToUI() {
        if ($('#model-path')) $('#model-path').value = state.settings.modelPath || state.modelPath || '';
        if ($('#llama-path')) $('#llama-path').value = state.settings.llamaPath || state.llamaPath || '';
        if ($('#context-size')) $('#context-size').value = state.settings.contextSize || 131072;
        if ($('#max-output-tokens')) $('#max-output-tokens').value = state.settings.maxOutputTokens || 4096;
        if ($('#performance-mode')) $('#performance-mode').value = state.settings.performanceMode || 'balanced';
        if ($('#smart-context')) $('#smart-context').checked = state.settings.smartContext !== false;
        if ($('#gpu-layers')) $('#gpu-layers').value = state.settings.gpuLayers ?? -1;
        if ($('#threads')) $('#threads').value = state.settings.threads || 8;
        if ($('#auto-start-server')) $('#auto-start-server').checked = state.settings.autoStartServer !== false;
        if ($('#keep-server-running')) $('#keep-server-running').checked = !!state.settings.keepServerRunning;
    }

    // --- Path / Requirement Detection ---
    function getPlatformFolder() {
        const platform = (typeof process !== 'undefined' && process.platform) || 'browser';
        if (platform === 'win32') return 'win32';
        if (platform === 'darwin') return 'darwin';
        if (platform === 'linux') return 'linux';
        return platform;
    }

    function getBinaryFileName() {
        const platform = (typeof process !== 'undefined' && process.platform) || '';
        return platform === 'win32' ? 'llama-server.exe' : 'llama-server';
    }

    function getBinDir() {
        return joinPath(getExtensionPath(), 'bin', getPlatformFolder());
    }

    function getModelDir() {
        return joinPath(getExtensionPath(), 'models');
    }

    function isValidModelFile(p) {
        if (!p || !fileExists(p)) return false;
        if (!/\.gguf$/i.test(p)) return false;
        const size = getFileSize(p);
        if ((path && path.basename(p).toLowerCase() === MODEL.fileName.toLowerCase()) || p.toLowerCase().includes(MODEL.fileName.toLowerCase())) {
            return size >= MODEL.minExpectedSize;
        }
        return size > 1024 * 1024; // Allow user-selected smaller GGUF models.
    }

    function detectModelPath() {
        const home = (typeof process !== 'undefined' && (process.env.HOME || process.env.USERPROFILE)) || '';
        const candidates = [
            state.settings.modelPath,
            state.modelPath,
            joinPath(getModelDir(), MODEL.fileName),
            joinPath(getExtensionPath(), '..', 'models', MODEL.fileName),
            home ? joinPath(home, 'Models', MODEL.fileName) : '',
            home ? joinPath(home, '.ae-assistant', 'models', MODEL.fileName) : ''
        ].filter(Boolean);
        for (const p of candidates) {
            if (isValidModelFile(p)) return p;
        }
        return '';
    }

    function isValidLlamaBinary(p) {
        if (!p || !fileExists(p)) return false;
        try {
            const st = fs.statSync(p);
            return st.isFile();
        } catch (e) { return false; }
    }

    function detectLlamaPath() {
        const exe = getBinaryFileName();
        const binDir = getBinDir();
        const candidates = [
            state.settings.llamaPath,
            state.llamaPath,
            joinPath(binDir, exe),
            joinPath(binDir, 'llama-server'),
            joinPath(getExtensionPath(), '..', 'bin', getPlatformFolder(), exe),
            joinPath(getExtensionPath(), '..', 'bin', getPlatformFolder(), 'llama-server')
        ].filter(Boolean);
        for (const p of candidates) {
            if (isValidLlamaBinary(p)) return p;
        }
        return '';
    }

    async function refreshInstallState() {
        if (!hasNode()) {
            state.modelDownloaded = false;
            state.llamaInstalled = false;
            return { ready: false, missing: ['Node.js runtime'] };
        }

        state.modelPath = detectModelPath();
        const detectedLlamaPath = detectLlamaPath();
        if (detectedLlamaPath !== state.llamaPath) {
            state.llamaCapabilitiesLoaded = false;
            state.llamaHelp = '';
        }
        state.llamaPath = detectedLlamaPath;
        state.modelDownloaded = isValidModelFile(state.modelPath);
        state.llamaInstalled = isValidLlamaBinary(state.llamaPath);

        if ($('#model-path')) $('#model-path').value = state.modelPath || state.settings.modelPath || '';
        if ($('#llama-path')) $('#llama-path').value = state.llamaPath || state.settings.llamaPath || '';

        const missing = [];
        if (!state.llamaInstalled) missing.push('llama.cpp server');
        if (!state.modelDownloaded) missing.push('AI model');
        return { ready: missing.length === 0, missing };
    }

    // --- HTTP helpers for in-panel installer ---
    function normalizeUrl(base, location) {
        try { return new URL(location, base).toString(); }
        catch (e) { return location; }
    }

    function requestJson(url) {
        return new Promise((resolve, reject) => {
            if (!https || !http) return reject(new Error('Node HTTP runtime unavailable'));
            const lib = url.startsWith('https:') ? https : http;
            const req = lib.request(url, {
                method: 'GET',
                headers: {
                    'User-Agent': 'AE-Assistant-CEP',
                    'Accept': 'application/vnd.github+json, application/json;q=0.9, */*;q=0.8'
                }
            }, res => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode)) {
                    res.resume();
                    return resolve(requestJson(normalizeUrl(url, res.headers.location)));
                }
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    res.resume();
                    return reject(new Error('HTTP ' + res.statusCode));
                }
                let body = '';
                res.setEncoding('utf8');
                res.on('data', chunk => body += chunk);
                res.on('end', () => {
                    try { resolve(JSON.parse(body)); }
                    catch (e) { reject(e); }
                });
            });
            req.on('error', reject);
            req.end();
        });
    }

    function headContentLength(url, redirects = 0) {
        return new Promise(resolve => {
            if (!https || !http || redirects > 8) return resolve(0);
            const lib = url.startsWith('https:') ? https : http;
            const req = lib.request(url, {
                method: 'HEAD',
                headers: { 'User-Agent': 'AE-Assistant-CEP', 'Accept': '*/*' }
            }, res => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                    res.resume();
                    return resolve(headContentLength(normalizeUrl(url, res.headers.location), redirects + 1));
                }
                const len = parseInt(res.headers['content-length'] || '0', 10);
                res.resume();
                resolve(Number.isFinite(len) ? len : 0);
            });
            req.on('error', () => resolve(0));
            req.setTimeout(15000, () => { req.destroy(); resolve(0); });
            req.end();
        });
    }

    function downloadFile(url, destPath, expectedSize, onProgress, redirects = 0) {
        return new Promise((resolve, reject) => {
            if (!https || !http || !fs) return reject(new Error('Node download runtime unavailable'));
            if (redirects > 10) return reject(new Error('Too many redirects'));
            if (state.downloadCancelled) return reject(new Error('Cancelled'));

            ensureDir(path.dirname(destPath));
            const tmpPath = destPath + '.download';
            if (redirects === 0) removeFileSafe(tmpPath);

            const lib = url.startsWith('https:') ? https : http;
            const req = lib.get(url, {
                headers: { 'User-Agent': 'AE-Assistant-CEP', 'Accept': '*/*' }
            }, res => {
                if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
                    res.resume();
                    return resolve(downloadFile(normalizeUrl(url, res.headers.location), destPath, expectedSize, onProgress, redirects + 1));
                }
                if (res.statusCode < 200 || res.statusCode >= 300) {
                    res.resume();
                    return reject(new Error('HTTP ' + res.statusCode));
                }

                const total = parseInt(res.headers['content-length'] || expectedSize || '0', 10) || expectedSize || 0;
                let loaded = 0;
                const stream = fs.createWriteStream(tmpPath);

                res.on('data', chunk => {
                    if (state.downloadCancelled) {
                        req.destroy(new Error('Cancelled'));
                        return;
                    }
                    loaded += chunk.length;
                    if (onProgress) onProgress({ loaded, total });
                    if (!stream.write(chunk)) res.pause();
                });

                stream.on('drain', () => res.resume());
                stream.on('error', err => {
                    res.destroy();
                    reject(err);
                });

                res.on('end', () => {
                    stream.end(() => {
                        if (state.downloadCancelled) {
                            removeFileSafe(tmpPath);
                            return reject(new Error('Cancelled'));
                        }
                        try {
                            fs.renameSync(tmpPath, destPath);
                            resolve({ path: destPath, size: getFileSize(destPath) || loaded || total });
                        } catch (e) {
                            reject(e);
                        }
                    });
                });
            });

            state.currentDownloadRequest = req;
            req.on('error', err => {
                removeFileSafe(destPath + '.download');
                reject(err);
            });
        });
    }

    // --- Hardware and llama.cpp asset selection ---
    async function detectHardware() {
        const platform = (typeof process !== 'undefined' && process.platform) || 'unknown';
        const arch = (typeof process !== 'undefined' && process.arch) || 'x64';
        const info = {
            platform,
            arch,
            gpuNames: [],
            hasNvidia: false,
            cudaVersion: '',
            recommendedBackend: 'cpu',
            recommendedBackendLabel: 'CPU fallback'
        };

        if (!cp) return info;

        if (platform === 'darwin') {
            info.recommendedBackend = 'metal';
            info.recommendedBackendLabel = 'Metal (macOS GPU acceleration)';
            const sp = await execFilePromise('system_profiler', ['SPDisplaysDataType'], { timeout: 8000 });
            if (sp.ok) {
                info.gpuNames = (sp.stdout.match(/Chipset Model:\s*(.+)/g) || [])
                    .map(line => line.replace(/Chipset Model:\s*/, '').trim());
            }
            return info;
        }

        const smi = await execFilePromise('nvidia-smi', ['--query-gpu=name', '--format=csv,noheader'], { timeout: 5000 });
        if (smi.ok && smi.stdout.trim()) {
            info.hasNvidia = true;
            info.gpuNames = smi.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            const smiFull = await execFilePromise('nvidia-smi', [], { timeout: 5000 });
            const match = (smiFull.stdout + smiFull.stderr).match(/CUDA Version:\s*([0-9.]+)/i);
            if (match) info.cudaVersion = match[1];
        }

        if (platform === 'win32' && !info.gpuNames.length) {
            const ps = await execFilePromise('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | ForEach-Object { $_.Name }'], { timeout: 8000 });
            if (ps.ok) info.gpuNames = ps.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        }

        if (platform === 'linux' && !info.gpuNames.length) {
            const lspci = await execShellPromise("lspci | grep -Ei 'vga|3d|display'", { timeout: 5000 });
            if (lspci.ok) info.gpuNames = lspci.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        }

        if (!info.hasNvidia) {
            info.hasNvidia = info.gpuNames.some(n => /nvidia/i.test(n));
        }

        if (platform === 'win32' && info.hasNvidia && arch === 'x64') {
            info.recommendedBackend = 'cuda';
            info.recommendedBackendLabel = 'CUDA (NVIDIA GPU acceleration)';
        } else {
            info.recommendedBackend = 'cpu';
            info.recommendedBackendLabel = 'CPU fallback (no supported NVIDIA CUDA GPU detected)';
        }

        return info;
    }

    async function fetchLlamaRelease() {
        try {
            const data = await requestJson(LLAMA_RELEASE_API);
            if (data && data.assets && data.assets.length) return data;
        } catch (e) {
            console.warn('GitHub release API failed; using fallback asset list:', e);
        }
        return FALLBACK_LLAMA_RELEASE;
    }

    function normalizeAssets(assets) {
        return (assets || []).map(a => ({
            name: a.name,
            size: a.size || 0,
            url: a.browser_download_url || a.url
        })).filter(a => a.name && a.url);
    }

    function findAsset(assets, regex) {
        return assets.find(a => regex.test(a.name));
    }

    function chooseLlamaAssets(assets, hardware) {
        const platform = hardware.platform;
        const arch = hardware.arch === 'arm64' ? 'arm64' : 'x64';
        const result = {
            backend: 'cpu',
            backendLabel: 'CPU fallback',
            artifacts: [],
            notes: []
        };

        if (platform === 'darwin') {
            const asset = findAsset(assets, new RegExp('llama-.*-bin-macos-' + arch + '\\.(tar\\.gz|zip)$', 'i')) ||
                          findAsset(assets, /llama-.*-bin-macos-.*\.(tar\.gz|zip)$/i);
            if (asset) {
                result.backend = 'metal';
                result.backendLabel = 'Metal (macOS GPU acceleration)';
                result.artifacts.push(asset);
                return result;
            }
            result.notes.push('No macOS Metal release asset was found.');
        }

        if (platform === 'win32') {
            if (hardware.hasNvidia && arch === 'x64') {
                // CUDA 12.4 is preferred because it works on a wider set of NVIDIA drivers.
                const cudaMain = findAsset(assets, /llama-.*-bin-win-cuda-12\.4-x64\.zip$/i) ||
                                 findAsset(assets, /llama-.*-bin-win-cuda-[0-9.]+-x64\.zip$/i);
                const cudaRuntime = cudaMain && (/13\.3/.test(cudaMain.name)
                    ? findAsset(assets, /cudart-llama-bin-win-cuda-13\.3-x64\.zip$/i)
                    : findAsset(assets, /cudart-llama-bin-win-cuda-12\.4-x64\.zip$/i));
                if (cudaMain) {
                    result.backend = 'cuda';
                    result.backendLabel = 'CUDA (NVIDIA GPU acceleration)';
                    result.artifacts.push(cudaMain);
                    if (cudaRuntime) result.artifacts.push(cudaRuntime);
                    else result.notes.push('CUDA runtime package was not found; llama.cpp may require installed CUDA runtime DLLs.');
                    return result;
                }
                result.notes.push('NVIDIA GPU detected, but no Windows CUDA llama.cpp asset was found. Falling back to CPU.');
            }

            const cpuAsset = findAsset(assets, new RegExp('llama-.*-bin-win-cpu-' + arch + '\\.zip$', 'i')) ||
                             findAsset(assets, /llama-.*-bin-win-cpu-x64\.zip$/i);
            if (cpuAsset) {
                result.backend = 'cpu';
                result.backendLabel = 'CPU fallback';
                result.artifacts.push(cpuAsset);
                return result;
            }
        }

        if (platform === 'linux') {
            const cpuAsset = findAsset(assets, new RegExp('llama-.*-bin-ubuntu-' + arch + '\\.(tar\\.gz|zip)$', 'i')) ||
                             findAsset(assets, /llama-.*-bin-ubuntu-x64\.(tar\.gz|zip)$/i);
            if (cpuAsset) {
                result.backend = 'cpu';
                result.backendLabel = 'CPU fallback';
                result.artifacts.push(cpuAsset);
                return result;
            }
        }

        return result;
    }

    async function buildInstallPlan(existingStatus) {
        const status = existingStatus || await refreshInstallState();
        const missingBinary = !state.llamaInstalled;
        const missingModel = !state.modelDownloaded;
        const hardware = await detectHardware();
        const artifacts = [];
        const notes = [];
        let backend = state.settings.llamaBackend || 'cpu';
        let backendLabel = 'Existing llama.cpp binary';

        if (missingBinary) {
            const release = await fetchLlamaRelease();
            const selected = chooseLlamaAssets(normalizeAssets(release.assets), hardware);
            backend = selected.backend;
            backendLabel = selected.backendLabel;
            selected.notes.forEach(n => notes.push(n));
            selected.artifacts.forEach(a => artifacts.push(Object.assign({}, a, {
                type: 'llama',
                label: a.name
            })));
            if (!selected.artifacts.length) notes.push('No compatible llama.cpp release asset could be selected automatically.');
        }

        if (missingModel) {
            let modelSize = await headContentLength(MODEL.url);
            if (!modelSize) modelSize = MODEL.fallbackSize;
            artifacts.push({
                type: 'model',
                name: MODEL.fileName,
                label: MODEL.label,
                size: modelSize,
                url: MODEL.url
            });
        }

        const totalBytes = artifacts.reduce((sum, a) => sum + (a.size || 0), 0);
        const missing = [];
        if (missingBinary) missing.push('llama.cpp server');
        if (missingModel) missing.push('AI model');

        return {
            ready: !missingBinary && !missingModel,
            missing,
            missingBinary,
            missingModel,
            hardware,
            backend,
            backendLabel,
            artifacts,
            notes,
            totalBytes,
            canInstall: artifacts.length > 0 && (!missingBinary || artifacts.some(a => a.type === 'llama')) && (!missingModel || artifacts.some(a => a.type === 'model'))
        };
    }

    // --- Archive extraction / binary verification ---
    async function extractArchive(archivePath, destinationDir) {
        ensureDir(destinationDir);
        const lower = archivePath.toLowerCase();
        const platform = (typeof process !== 'undefined' && process.platform) || '';

        if (lower.endsWith('.zip')) {
            if (platform === 'win32') {
                const escArchive = archivePath.replace(/'/g, "''");
                const escDest = destinationDir.replace(/'/g, "''");
                const ps = `Expand-Archive -LiteralPath '${escArchive}' -DestinationPath '${escDest}' -Force`;
                const r = await execFilePromise('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps], { timeout: 180000 });
                if (!r.ok) throw new Error('PowerShell Expand-Archive failed: ' + (r.stderr || r.stdout || r.code));
            } else {
                const r = await execFilePromise('unzip', ['-o', '-q', archivePath, '-d', destinationDir], { timeout: 180000 });
                if (!r.ok) throw new Error('unzip failed: ' + (r.stderr || r.stdout || r.code));
            }
            return;
        }

        if (lower.endsWith('.tar.gz') || lower.endsWith('.tgz')) {
            const r = await execFilePromise('tar', ['-xzf', archivePath, '-C', destinationDir], { timeout: 180000 });
            if (!r.ok) throw new Error('tar extraction failed: ' + (r.stderr || r.stdout || r.code));
            return;
        }

        throw new Error('Unsupported archive type: ' + archivePath);
    }

    function walkFiles(dir, results = []) {
        if (!fileExists(dir)) return results;
        fs.readdirSync(dir).forEach(name => {
            const full = joinPath(dir, name);
            const st = fs.statSync(full);
            if (st.isDirectory()) walkFiles(full, results);
            else results.push(full);
        });
        return results;
    }

    function copyFileToDir(src, dir) {
        ensureDir(dir);
        const dest = joinPath(dir, path.basename(src));
        fs.copyFileSync(src, dest);
        return dest;
    }

    function copyLlamaFilesFromExtract(extractDir, binDir) {
        const exeName = getBinaryFileName().toLowerCase();
        const files = walkFiles(extractDir);
        const exe = files.find(f => path.basename(f).toLowerCase() === exeName);
        let copiedExe = '';

        if (exe) {
            const exeDir = path.dirname(exe);
            fs.readdirSync(exeDir).forEach(name => {
                const full = joinPath(exeDir, name);
                if (fs.statSync(full).isFile()) {
                    const copied = copyFileToDir(full, binDir);
                    if (path.basename(copied).toLowerCase() === exeName) copiedExe = copied;
                }
            });
        }

        // Copy runtime libraries from CUDA/Metal/CPU packages into the executable folder.
        files.forEach(f => {
            const base = path.basename(f).toLowerCase();
            if (/\.(dll|dylib|so)(\.[0-9]+)*$/i.test(base) || /^ggml.*\.(dll|dylib|so)$/i.test(base)) {
                copyFileToDir(f, binDir);
            }
        });

        const expected = joinPath(binDir, getBinaryFileName());
        if (!copiedExe && fileExists(expected)) copiedExe = expected;
        if (copiedExe && process.platform !== 'win32') {
            try { fs.chmodSync(copiedExe, 0o755); } catch (e) {}
        }
        return copiedExe;
    }

    async function clearMacQuarantine(dir) {
        if ((typeof process !== 'undefined' && process.platform) !== 'darwin') return;
        await execFilePromise('xattr', ['-dr', 'com.apple.quarantine', dir], { timeout: 20000 });
    }

    async function verifyLlamaBinary(binaryPath) {
        if (!isValidLlamaBinary(binaryPath)) return { ok: false, error: 'Binary file not found' };
        if (process.platform !== 'win32') {
            try { fs.chmodSync(binaryPath, 0o755); } catch (e) {}
        }
        const result = await execFilePromise(binaryPath, ['--version'], { cwd: path.dirname(binaryPath), timeout: 20000 });
        const output = (result.stdout + '\n' + result.stderr).trim();
        if (result.ok || /llama|ggml|version|build/i.test(output)) {
            return { ok: true, output };
        }
        return { ok: false, error: output || (result.error && result.error.message) || 'llama-server did not run' };
    }

    // --- Offline Assistant Installer ---
    function setDownloadProgress(pct, status, speedText) {
        if ($('#progress-fill')) $('#progress-fill').style.width = Math.max(0, Math.min(100, pct)) + '%';
        if ($('#progress-pct')) $('#progress-pct').textContent = Math.round(Math.max(0, Math.min(100, pct))) + '%';
        if ($('#progress-speed')) $('#progress-speed').textContent = speedText || '';
        if ($('#download-status') && status) $('#download-status').textContent = status;
    }

    function cancelDownload() {
        state.downloadCancelled = true;
        if (state.currentDownloadRequest) {
            try { state.currentDownloadRequest.destroy(new Error('Cancelled')); } catch (e) {}
        }
        setDownloadProgress(parseInt(($('#progress-pct') && $('#progress-pct').textContent) || '0', 10) || 0, 'Cancelling...', '');
    }

    async function installLlama(plan, progress) {
        const binDir = getBinDir();
        const downloadDir = joinPath(binDir, '_downloads');
        const extractRoot = joinPath(binDir, '_extract');
        ensureDir(binDir);
        removeDirSafe(downloadDir);
        removeDirSafe(extractRoot);
        ensureDir(downloadDir);
        ensureDir(extractRoot);

        let finalBinary = '';
        const llamaArtifacts = plan.artifacts.filter(a => a.type === 'llama');
        for (const artifact of llamaArtifacts) {
            if (state.downloadCancelled) throw new Error('Cancelled');
            const archivePath = joinPath(downloadDir, safeBaseName(artifact.name));
            await progress.download(artifact, archivePath);

            const artifactExtract = joinPath(extractRoot, safeBaseName(artifact.name).replace(/\.zip$|\.tar\.gz$|\.tgz$/i, ''));
            ensureDir(artifactExtract);
            setDownloadProgress(progress.percent(), 'Extracting ' + artifact.name + '...', '');
            await extractArchive(archivePath, artifactExtract);
            const copied = copyLlamaFilesFromExtract(artifactExtract, binDir);
            if (copied) finalBinary = copied;
        }

        await clearMacQuarantine(binDir);
        finalBinary = finalBinary || joinPath(binDir, getBinaryFileName());
        const verified = await verifyLlamaBinary(finalBinary);
        if (!verified.ok) {
            throw new Error('llama.cpp verification failed: ' + verified.error);
        }

        state.llamaPath = finalBinary;
        state.llamaInstalled = true;
        state.settings.llamaPath = finalBinary;
        state.settings.llamaBackend = plan.backend;
        state.settings.gpuLayers = plan.backend === 'cpu' ? 0 : -1;
        if ($('#llama-path')) $('#llama-path').value = finalBinary;
        if ($('#gpu-layers')) $('#gpu-layers').value = state.settings.gpuLayers;

        removeDirSafe(downloadDir);
        removeDirSafe(extractRoot);
    }

    async function installModel(plan, progress) {
        const artifact = plan.artifacts.find(a => a.type === 'model');
        if (!artifact) return;
        const modelDir = getModelDir();
        ensureDir(modelDir);
        const modelPath = joinPath(modelDir, MODEL.fileName);
        await progress.download(artifact, modelPath);

        if (!isValidModelFile(modelPath)) {
            throw new Error('Model download is incomplete or invalid.');
        }
        state.modelPath = modelPath;
        state.modelDownloaded = true;
        state.settings.modelPath = modelPath;
        if ($('#model-path')) $('#model-path').value = modelPath;
    }

    function createInstallProgress(plan) {
        const total = plan.totalBytes || plan.artifacts.reduce((sum, a) => sum + (a.size || 0), 0) || 1;
        let completed = 0;
        const startTime = Date.now();
        let currentLoaded = 0;

        function update(artifact, loaded) {
            currentLoaded = loaded || 0;
            const allLoaded = completed + currentLoaded;
            const pct = (allLoaded / total) * 100;
            const elapsed = Math.max(0.1, (Date.now() - startTime) / 1000);
            const speed = allLoaded / elapsed;
            const itemSize = artifact.size || 0;
            const status = `Downloading ${artifact.label || artifact.name}: ${formatBytes(loaded)} / ${formatBytes(itemSize)}`;
            setDownloadProgress(pct, status, formatBytes(speed) + '/s');
        }

        return {
            async download(artifact, destPath) {
                currentLoaded = 0;
                update(artifact, 0);
                const result = await downloadFile(artifact.url, destPath, artifact.size || 0, p => update(artifact, p.loaded));
                completed += artifact.size || result.size || currentLoaded;
                currentLoaded = 0;
            },
            percent() {
                return (completed / total) * 100;
            },
            complete() {
                completed = total;
                setDownloadProgress(100, 'Download complete. Verifying AI connection...', '');
            }
        };
    }

    async function runOfflineAssistantInstall(plan) {
        if (state.installing) return;
        if (!hasNode()) {
            showToast('CEP Node.js is not available. Check manifest --enable-nodejs.', 'error');
            return;
        }

        state.installing = true;
        state.downloadCancelled = false;
        state.currentDownloadRequest = null;
        showScreen('download-screen');
        setDownloadProgress(0, 'Preparing offline assistant download...', '');
        if ($('#btn-cancel-download')) $('#btn-cancel-download').classList.remove('hidden');

        try {
            plan = plan || state.installPlan || await buildInstallPlan();
            if (!plan.canInstall) {
                throw new Error('No compatible download was found for this system. Use Settings to select llama-server and model manually.');
            }
            state.installPlan = plan;

            const detail = plan.backendLabel ? `Selected backend: ${plan.backendLabel}` : 'Selected backend ready';
            if ($('#download-desc')) {
                $('#download-desc').innerHTML = `File size: <strong>${formatBytes(plan.totalBytes)}</strong><br>${escapeHtml(detail)}`;
            }

            const progress = createInstallProgress(plan);
            if (plan.missingBinary) await installLlama(plan, progress);
            if (plan.missingModel) await installModel(plan, progress);
            progress.complete();

            await saveSettings(true);
            await refreshInstallState();

            const ok = await startServer();
            if (!ok) throw new Error('Downloaded files, but llama-server did not start. Check Settings paths.');

            const verified = await verifyAIConnection();
            showScreen('chat-screen');
            if (verified.ok) {
                updateConnectionStatus('connected');
                showToast('Offline Assistant installed and connected.', 'success');
            } else {
                updateConnectionStatus('connected');
                showToast('Server is running, but the test completion failed: ' + verified.error, 'warning', 7000);
            }
        } catch (e) {
            if (String(e.message || e).toLowerCase().includes('cancelled')) {
                showToast('Download cancelled.', 'warning');
            } else {
                console.error('Offline install failed:', e);
                showToast('Offline install failed: ' + (e.message || e), 'error', 9000);
            }
            showScreen('chat-screen');
            await refreshInstallState();
            updateConnectionStatus(state.modelDownloaded || state.llamaInstalled ? 'disconnected' : 'missing');
        } finally {
            state.installing = false;
            state.currentDownloadRequest = null;
            if ($('#btn-cancel-download')) $('#btn-cancel-download').classList.add('hidden');
        }
    }

    // --- Llama Server Management ---
    async function loadLlamaCapabilities(force = false) {
        if (!force && state.llamaCapabilitiesLoaded) return state.llamaHelp || '';
        state.llamaCapabilitiesLoaded = true;
        state.llamaHelp = '';
        if (!state.llamaPath || !fileExists(state.llamaPath)) return '';
        try {
            const result = await execFilePromise(state.llamaPath, ['--help'], { cwd: path.dirname(state.llamaPath), timeout: 20000 });
            state.llamaHelp = (result.stdout + '\n' + result.stderr) || '';
        } catch (e) {
            state.llamaHelp = '';
        }
        return state.llamaHelp;
    }

    function llamaSupports(optionName) {
        const help = state.llamaHelp || '';
        if (!help) return false;
        return help.indexOf(optionName) !== -1;
    }

    function getLlamaArgs() {
        const contextSize = String(state.settings.contextSize || 131072);
        const threads = String(state.settings.threads || 8);
        const args = [
            '-m', state.modelPath,
            '--host', '127.0.0.1',
            '--port', String(state.serverPort),
            '--ctx-size', contextSize,
            '--threads', threads,
            '--batch-size', (state.settings.performanceMode === 'fast' ? '1024' : '512'),
            '--ubatch-size', '512'
        ];
        const gpuLayers = state.settings.gpuLayers ?? (state.settings.llamaBackend === 'cpu' ? 0 : -1);
        const usingGpu = parseInt(gpuLayers, 10) !== 0;
        if (usingGpu) args.push('-ngl', String(gpuLayers));

        // Add speed/memory options only when this llama.cpp build supports them.
        // This avoids startup errors on older binaries.
        if (llamaSupports('--threads-batch')) args.push('--threads-batch', threads);
        if (llamaSupports('--parallel')) args.push('--parallel', '1');
        if (usingGpu && llamaSupports('--flash-attn')) args.push('--flash-attn');
        else if (usingGpu && llamaSupports('-fa')) args.push('-fa');
        if (state.settings.performanceMode === 'fast') {
            if (llamaSupports('--cache-type-k')) args.push('--cache-type-k', 'q8_0');
            if (llamaSupports('--cache-type-v')) args.push('--cache-type-v', 'q8_0');
        }
        if (llamaSupports('--metrics')) args.push('--metrics');
        return args;
    }

    async function isServerHealthy() {
        try {
            const response = await fetch(`http://127.0.0.1:${state.serverPort}/health`, { cache: 'no-store' });
            return response.ok;
        } catch (e) {
            return false;
        }
    }

    async function getRunningServerContextSize() {
        try {
            const response = await fetch(`http://127.0.0.1:${state.serverPort}/props`, { cache: 'no-store' });
            if (!response.ok) return 0;
            const props = await response.json();
            const settings = props.default_generation_settings || props.default_generation_settings_for_props || {};
            return Number(settings.n_ctx || props.n_ctx || props.context_size || 0);
        } catch (e) {
            return 0;
        }
    }

    async function serverHasRequestedContext() {
        const runningCtx = await getRunningServerContextSize();
        if (!runningCtx) return true; // Older llama.cpp builds may not expose /props; do not fail.
        return runningCtx >= Number(state.settings.contextSize || 131072);
    }

    async function waitForServerReady(timeoutMs = 90000) {
        const start = Date.now();
        while (Date.now() - start < timeoutMs) {
            if (await isServerHealthy()) return true;
            await sleep(600);
        }
        return false;
    }

    async function verifyAIConnection() {
        try {
            if (!(await isServerHealthy())) return { ok: false, error: 'llama-server /health is not ready' };
            if (!(await serverHasRequestedContext())) {
                const runningCtx = await getRunningServerContextSize();
                return { ok: false, error: 'server context is ' + formatTokens(runningCtx) + ', expected ' + formatTokens(state.settings.contextSize || 131072) };
            }
            const response = await fetch(`http://127.0.0.1:${state.serverPort}/completion`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    prompt: buildChatPrompt('You are running inside Adobe After Effects through AE Assistant. Reply with exactly OK.', 'Connection test from the After Effects CEP panel.'),
                    n_predict: 4,
                    temperature: 0,
                    stream: false
                })
            });
            if (!response.ok) return { ok: false, error: 'completion endpoint HTTP ' + response.status };
            const data = await response.json().catch(() => ({}));
            if (typeof data.content === 'string' || data.stop === true || data.tokens_predicted >= 0) return { ok: true };
            return { ok: true };
        } catch (e) {
            return { ok: false, error: e.message || String(e) };
        }
    }

    async function startServer() {
        if (state.serverRunning && await isServerHealthy() && await serverHasRequestedContext()) return true;

        const status = await refreshInstallState();
        if (!status.ready) {
            updateConnectionStatus('missing');
            const plan = await buildInstallPlan(status);
            showInstallModal(plan);
            return false;
        }

        const verify = await verifyLlamaBinary(state.llamaPath);
        if (!verify.ok) {
            showToast('llama-server exists but failed verification: ' + verify.error, 'error', 8000);
            updateConnectionStatus('missing');
            return false;
        }

        if (await isServerHealthy()) {
            if (await serverHasRequestedContext()) {
                state.serverRunning = true;
                updateConnectionStatus('connected');
                return true;
            }
            const runningCtx = await getRunningServerContextSize();
            showToast(`A llama-server is already running on port ${state.serverPort} with ${formatTokens(runningCtx)} context. Stop it so AE Assistant can restart with ${formatTokens(state.settings.contextSize || 131072)} context.`, 'warning', 10000);
            updateConnectionStatus('disconnected');
            return false;
        }

        updateConnectionStatus('connecting');
        state.lastServerLog = '';
        await loadLlamaCapabilities();
        const args = getLlamaArgs();

        return new Promise((resolve) => {
            const spawn = cp.spawn;
            state.serverProcess = spawn(state.llamaPath, args, {
                cwd: path.dirname(state.llamaPath),
                stdio: ['ignore', 'pipe', 'pipe'],
                env: Object.assign({}, process.env)
            });

            let resolved = false;
            const appendLog = data => {
                const text = data.toString();
                state.lastServerLog = (state.lastServerLog + text).slice(-5000);
                if (/error|failed|exception/i.test(text)) console.error('[llama-server]', text);
            };

            state.serverProcess.stdout.on('data', appendLog);
            state.serverProcess.stderr.on('data', appendLog);

            state.serverProcess.on('exit', code => {
                state.serverRunning = false;
                state.serverProcess = null;
                if (!resolved) {
                    resolved = true;
                    updateConnectionStatus('disconnected');
                    showToast('llama-server exited before ready. ' + (state.lastServerLog || ('Exit code ' + code)), 'error', 9000);
                    resolve(false);
                } else if (!state.settings.keepServerRunning) {
                    updateConnectionStatus('disconnected');
                }
            });

            state.serverProcess.on('error', err => {
                if (!resolved) {
                    resolved = true;
                    updateConnectionStatus('disconnected');
                    showToast('Failed to start llama-server: ' + err.message, 'error', 9000);
                    resolve(false);
                }
            });

            const startupTimeout = Number(state.settings.contextSize || 131072) >= 65536 ? 180000 : 90000;
            waitForServerReady(startupTimeout).then(ok => {
                if (resolved) return;
                resolved = true;
                if (ok) {
                    state.serverRunning = true;
                    updateConnectionStatus('connected');
                    verifyAIConnection().then(v => {
                        if (v.ok) showToast('AI connected and responding.', 'success');
                        else showToast('AI server started, but test completion failed: ' + v.error, 'warning', 7000);
                    });
                    resolve(true);
                } else {
                    try { if (state.serverProcess) state.serverProcess.kill(); } catch (e) {}
                    state.serverRunning = false;
                    updateConnectionStatus('disconnected');
                    showToast('Server startup timeout. ' + (state.lastServerLog || ''), 'error', 9000);
                    resolve(false);
                }
            });
        });
    }

    function stopServer() {
        if (state.serverProcess) {
            try { state.serverProcess.kill(); } catch (e) {}
            state.serverProcess = null;
        }
        state.serverRunning = false;
        updateConnectionStatus('disconnected');
    }

    function updateConnectionStatus(status) {
        const el = $('#connection-status');
        if (!el) return;
        const classStatus = status === 'missing' ? 'disconnected' : (status === 'sensing' ? 'connecting' : status);
        el.className = 'connection-status ' + classStatus;
        const texts = {
            connected: `AI Ready (${formatTokens(state.settings.contextSize || 131072)} context)`,
            connecting: 'Starting AI...',
            sensing: 'Reading After Effects...',
            disconnected: 'AI Disconnected',
            missing: 'Offline Assistant not installed'
        };
        const textEl = $('.status-text', el);
        if (textEl) textEl.textContent = texts[status] || status;

        const btn = $('#btn-start-server');
        if (btn) {
            if (status === 'missing') {
                btn.textContent = 'Install';
                btn.style.display = 'inline-flex';
            } else if (status === 'disconnected' && state.modelDownloaded && state.llamaInstalled) {
                btn.textContent = 'Start';
                btn.style.display = 'inline-flex';
            } else {
                btn.style.display = 'none';
            }
        }
    }

    // --- AE Communication ---
    async function getAEContext(mode = state.contextMode) {
        return new Promise((resolve) => {
            try {
                const csInterface = new CSInterface();
                csInterface.evalScript(`aeAssistant.getAEContext(${JSON.stringify(mode)})`, (result) => {
                    try { resolve(JSON.parse(result || '{}')); } catch (e) { resolve({}); }
                });
            } catch (e) {
                resolve({});
            }
        });
    }

    async function applyAECode(code) {
        return new Promise((resolve) => {
            try {
                const csInterface = new CSInterface();
                csInterface.evalScript(`aeAssistant.applyAECode(${JSON.stringify(code)})`, (result) => {
                    try { resolve(JSON.parse(result || '{}')); } catch (e) { resolve({ success: false, error: result }); }
                });
            } catch (e) {
                resolve({ success: false, error: e.message });
            }
        });
    }

    async function browseForFile(title, filter) {
        return new Promise((resolve) => {
            try {
                const csInterface = new CSInterface();
                csInterface.evalScript(`aeAssistant.browseForFile(${JSON.stringify(title)}, ${JSON.stringify(filter)})`, (result) => {
                    resolve(result || 'cancel');
                });
            } catch (e) {
                resolve('cancel');
            }
        });
    }

    // --- Instant Agent Actions (no model needed for common AE operations) ---
    function getInstantAgentAction(prompt) {
        const p = normalizeRequest(prompt);
        if (!p) return null;
        if (/\b(log|logs|memory|history|remember)\b/.test(p) && /\b(show|open|view|display)\b/.test(p)) {
            return { type: 'logs' };
        }
        if (/\b(wiggle|shake|random movement|random position)\b/.test(p)) return { type: 'script', source: 'instant-wiggle', code: templateWigglePosition() };
        if (/\b(loopout|loop out|loop|pingpong|ping pong|cycle)\b/.test(p)) return { type: 'script', source: 'instant-loopout', code: templateLoopOut(/ping ?pong/.test(p) ? 'pingpong' : 'cycle') };
        if (/\b(parent chain|chain parent|parent selected|parenting chain)\b/.test(p)) return { type: 'script', source: 'instant-parent-chain', code: templateParentChain() };
        if (/\b(null controller|control null|controller null|master controller)\b/.test(p)) return { type: 'script', source: 'instant-controller', code: templateControllerNull() };
        return null;
    }

    function templateWigglePosition() {
        return `(function(){
var undoOpen = false;
try {
    app.beginUndoGroup('AE Assistant - Wiggle Position'); undoOpen = true;
    if (!app.project || !(app.project.activeItem instanceof CompItem)) { alert('Open a composition first.'); return; }
    var comp = app.project.activeItem;
    var layers = comp.selectedLayers;
    if (!layers || layers.length === 0) { alert('Select one or more layers first.'); return; }
    var ctrl = comp.layers.addNull();
    ctrl.name = 'AEA_Wiggle_CTRL';
    ctrl.label = 10;
    ctrl.guideLayer = true;
    ctrl.property('ADBE Transform Group').property('ADBE Position').setValue([comp.width - 140, 120]);
    var fx = ctrl.property('ADBE Effect Parade');
    var freq = fx.addProperty('ADBE Slider Control'); freq.name = 'Frequency'; freq.property(1).setValue(2);
    var amp = fx.addProperty('ADBE Slider Control'); amp.name = 'Amplitude'; amp.property(1).setValue(35);
    var expr = 'var c = thisComp.layer("' + ctrl.name + '");\\n' +
        'var f = c.effect("Frequency")("Slider");\\n' +
        'var a = c.effect("Amplitude")("Slider");\\n' +
        'wiggle(f, a);';
    for (var i = 0; i < layers.length; i++) {
        if (layers[i].locked) continue;
        var pos = layers[i].property('ADBE Transform Group').property('ADBE Position');
        if (pos && pos.canSetExpression) pos.expression = expr;
    }
} catch (err) { alert('AE Assistant Wiggle error: ' + err.toString()); }
finally { if (undoOpen) app.endUndoGroup(); }
})();`;
    }

    function templateLoopOut(mode) {
        mode = mode || 'cycle';
        return `(function(){
var undoOpen = false;
function applyLoopToProp(p) {
    try {
        if (p && p.canSetExpression && p.numKeys && p.numKeys > 0) p.expression = 'loopOut("${mode}")';
    } catch (e) {}
}
function walk(group) {
    if (!group || !group.numProperties) return;
    for (var i = 1; i <= group.numProperties; i++) {
        var p = group.property(i);
        applyLoopToProp(p);
        walk(p);
    }
}
try {
    app.beginUndoGroup('AE Assistant - loopOut ${mode}'); undoOpen = true;
    if (!app.project || !(app.project.activeItem instanceof CompItem)) { alert('Open a composition first.'); return; }
    var comp = app.project.activeItem;
    var props = comp.selectedProperties;
    var did = false;
    for (var p = 0; p < props.length; p++) { applyLoopToProp(props[p]); did = true; }
    if (!did) {
        var layers = comp.selectedLayers;
        if (!layers || layers.length === 0) { alert('Select animated properties or layers first.'); return; }
        for (var l = 0; l < layers.length; l++) if (!layers[l].locked) walk(layers[l]);
    }
} catch (err) { alert('AE Assistant loopOut error: ' + err.toString()); }
finally { if (undoOpen) app.endUndoGroup(); }
})();`;
    }

    function templateParentChain() {
        return `(function(){
var undoOpen = false;
try {
    app.beginUndoGroup('AE Assistant - Parent Chain'); undoOpen = true;
    if (!app.project || !(app.project.activeItem instanceof CompItem)) { alert('Open a composition first.'); return; }
    var layers = app.project.activeItem.selectedLayers;
    if (!layers || layers.length < 2) { alert('Select at least two layers in the order you want chained.'); return; }
    for (var i = 1; i < layers.length; i++) {
        if (!layers[i].locked) layers[i].parent = layers[i - 1];
    }
} catch (err) { alert('AE Assistant parent-chain error: ' + err.toString()); }
finally { if (undoOpen) app.endUndoGroup(); }
})();`;
    }

    function templateControllerNull() {
        return `(function(){
var undoOpen = false;
try {
    app.beginUndoGroup('AE Assistant - Controller Null'); undoOpen = true;
    if (!app.project || !(app.project.activeItem instanceof CompItem)) { alert('Open a composition first.'); return; }
    var comp = app.project.activeItem;
    var ctrl = comp.layers.addNull();
    ctrl.name = 'AEA_Master_CTRL';
    ctrl.label = 10;
    ctrl.property('ADBE Transform Group').property('ADBE Position').setValue([comp.width/2, comp.height/2]);
    var fx = ctrl.property('ADBE Effect Parade');
    var s = fx.addProperty('ADBE Slider Control'); s.name = 'Progress'; s.property(1).setValue(0);
    var c = fx.addProperty('ADBE Checkbox Control'); c.name = 'Enable'; c.property(1).setValue(1);
} catch (err) { alert('AE Assistant controller error: ' + err.toString()); }
finally { if (undoOpen) app.endUndoGroup(); }
})();`;
    }

    async function runAgentScript(prompt, context, code, msgId, source, allowServerRepair) {
        let codeToApply = normalizeGeneratedCode(code);
        updateMessageContent(msgId, formatResponseWithCode(codeToApply, codeToApply) + `<p class="hint">Agent source: ${escapeHtml(source || 'ai')}</p>`);
        const validation = validateGeneratedJSX(codeToApply);
        if (!validation.ok && allowServerRepair && state.settings.autoRepairErrors !== false) {
            if (!state.serverRunning || !(await isServerHealthy())) await startServer();
            if (state.serverRunning) {
                const fixed = await repairCode(prompt, context, codeToApply, { error: 'Static JSX validation failed', issues: validation.issues });
                if (fixed) codeToApply = normalizeGeneratedCode(fixed);
            }
        }
        const result = await applyAECode(codeToApply);
        if (result.success) {
            rememberTurn(prompt, source === 'memory-cache' ? 'instant memory cache applied' : 'applied to After Effects', source || 'agent');
            rememberSuccessfulScript(prompt, codeToApply, source || 'agent');
            updateMessageContent(msgId, formatResponseWithCode(codeToApply, codeToApply) + `<p class="hint">✓ Agent applied via ${escapeHtml(source || 'agent')}</p>`);
            showToast(source === 'memory-cache' ? 'Used remembered action instantly.' : 'Agent applied to After Effects.', 'success', 4500);
            return { success: true, code: codeToApply };
        }
        if (allowServerRepair && state.settings.autoRepairErrors !== false) {
            showToast('Apply failed. Agent is repairing with AE error...', 'warning', 6000);
            if (!state.serverRunning || !(await isServerHealthy())) await startServer();
            if (state.serverRunning) {
                const repaired = await autoRepairAndApply(prompt, context, codeToApply, result, msgId);
                if (repaired) {
                    rememberTurn(prompt, 'auto-repaired and applied', result.error || source || 'agent');
                    return { success: true, repaired: true };
                }
            }
        }
        rememberTurn(prompt, 'failed', result.error || 'Unknown error');
        showToast('Apply failed: ' + (result.error || 'Unknown error'), 'error', 9000);
        return { success: false, error: result };
    }

    // --- Chat / AI Completion ---
    async function sendPrompt(prompt) {
        if (!prompt || state.isStreaming) return;

        addMessage('user', prompt);
        $('#prompt-input').value = '';
        updateCharCount();

        // Memory/log commands are handled instantly without the model.
        const instantCommand = getInstantAgentAction(prompt);
        if (instantCommand && instantCommand.type === 'logs') {
            showAgentLogs();
            rememberTurn(prompt, 'showed agent logs', 'local memory');
            return;
        }

        let context = buildRuntimeContext();
        let aeContext = null;
        updateConnectionStatus('sensing');
        if (state.contextMode !== 'none') {
            aeContext = await getAEContext(state.contextMode);
            context += '\n\n' + buildContextString(aeContext);
        } else {
            context += '\n\nAE CONTEXT: User disabled detailed context, but the code still runs inside the current Adobe After Effects session.';
        }
        const memory = buildConversationMemory();
        if (memory) context += '\n\n' + memory;
        updateConnectionStatus(state.serverRunning ? 'connected' : 'disconnected');

        const msgId = addMessage('assistant', 'Agent is checking memory and instant actions...', true);

        // 1) Instant deterministic agent actions for common AE operations.
        if (instantCommand && instantCommand.type === 'script') {
            updateStreamingMessage(msgId, 'Using instant After Effects action: ' + instantCommand.source);
            const instantResult = await runAgentScript(prompt, context, instantCommand.code, msgId, instantCommand.source, false);
            if (instantResult.success) return;
            // If the instant action failed, continue to AI with the failure already logged.
        }

        // 2) Persistent remembered successful scripts. This makes repeated requests instant.
        const remembered = findRememberedScript(prompt);
        if (remembered) {
            updateStreamingMessage(msgId, 'Using remembered successful script: ' + remembered.codeHash);
            const cachedResult = await runAgentScript(prompt, context, remembered.code, msgId, 'memory-cache', false);
            if (cachedResult.success) return;
            // If cached script no longer works in this comp, fall through to model and repair.
        }

        // 3) Model agent path only when no local action/cache solved it.
        if (!state.serverRunning || !(await isServerHealthy())) {
            updateStreamingMessage(msgId, 'Starting local AI only because no instant/memory action solved this request...');
            const ok = await startServer();
            if (!ok) {
                updateMessageContent(msgId, '<p>Offline AI is not ready and no instant/memory action could complete this request.</p>');
                return;
            }
        }

        state.isStreaming = true;
        state.abortController = new AbortController();

        try {
            const systemPrompt = buildSystemPrompt();
            const userPrompt = context + '\n\nAGENT OBJECTIVE:\n' +
                '1. Understand the live After Effects context.\n' +
                '2. Produce the smallest correct JSX action that completes the user request.\n' +
                '3. Do not repeat old failed attempts from memory logs.\n' +
                '4. Return only one complete ExtendScript IIFE.\n\n' +
                'USER REQUEST: ' + prompt;

            const payload = applySamplingSettings({
                prompt: buildChatPrompt(systemPrompt, userPrompt),
                n_predict: getMaxOutputTokens(),
                stop: ['<|im_end|>', '<|endoftext|>', '<|im_start|>', '\n\nUSER REQUEST:', '\n\nRUNTIME ENVIRONMENT:'],
                cache_prompt: true,
                stream: true
            });

            const response = await fetch(`http://127.0.0.1:${state.serverPort}/completion`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: state.abortController.signal
            });

            if (!response.ok) throw new Error(`Server error: ${response.status}`);

            const reader = response.body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            let fullResponse = '';

            let stopStream = false;
            while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                buffer += decoder.decode(value, { stream: true });
                const lines = buffer.split('\n');
                buffer = lines.pop();
                for (const line of lines) {
                    if (line.startsWith('data: ')) {
                        const data = line.slice(6).trim();
                        if (!data || data === '[DONE]') { stopStream = true; break; }
                        try {
                            const parsed = JSON.parse(data);
                            const token = parsed.content || parsed.response || parsed.text || '';
                            fullResponse = mergeStreamContent(fullResponse, token);
                            const loop = detectRepetitionLoop(fullResponse);
                            if (loop) {
                                fullResponse = trimRepetitionLoop(fullResponse, loop);
                                updateStreamingMessage(msgId, fullResponse + '\n/* stopped repeated text loop */');
                                stopStream = true;
                                try { await reader.cancel(); } catch (cancelErr) {}
                                break;
                            }
                            updateStreamingMessage(msgId, fullResponse);
                            if (parsed.stop || looksLikeCompleteJSX(fullResponse)) {
                                stopStream = true;
                                try { await reader.cancel(); } catch (cancelErr2) {}
                                break;
                            }
                        } catch (e) {}
                    }
                }
                if (stopStream) break;
            }

            fullResponse = cleanFinalModelText(fullResponse);
            state.isStreaming = false;
            const code = extractCode(fullResponse);
            if (code) {
                const agentResult = await runAgentScript(prompt, context, code, msgId, 'ai-agent', true);
                if (agentResult.success) return;
            } else {
                rememberTurn(prompt, 'no JSX returned', fullResponse.slice(0, 220));
                updateMessageContent(msgId, escapeHtml(fullResponse || 'The model did not return JSX.'));
            }

        } catch (e) {
            state.isStreaming = false;
            if (e.name === 'AbortError') updateMessageContent(msgId, '*[Stream cancelled]*');
            else {
                rememberTurn(prompt, 'AI error', e.message || String(e));
                showToast('AI Error: ' + e.message, 'error');
                updateMessageContent(msgId, '*Error: ' + escapeHtml(e.message) + '*');
            }
        }
    }

    async function requestNonStreamingCompletion(systemPrompt, userPrompt, nPredict = 4096) {
        const payload = applySamplingSettings({
            prompt: buildChatPrompt(systemPrompt, userPrompt),
            n_predict: Math.min(8192, nPredict),
            stop: ['<|im_end|>', '<|endoftext|>', '<|im_start|>', '\n\nUSER REQUEST:', '\n\nRUNTIME ENVIRONMENT:'],
            cache_prompt: true,
            stream: false
        });
        const response = await fetch(`http://127.0.0.1:${state.serverPort}/completion`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error('Repair completion HTTP ' + response.status);
        const data = await response.json().catch(() => ({}));
        if (typeof data.content === 'string') return cleanFinalModelText(data.content);
        if (typeof data.response === 'string') return cleanFinalModelText(data.response);
        if (data.choices && data.choices[0]) return cleanFinalModelText(data.choices[0].text || (data.choices[0].message && data.choices[0].message.content) || '');
        return '';
    }

    async function repairCode(originalPrompt, context, badCode, applyResult) {
        const repairPrompt = [
            context,
            '',
            'The previous After Effects ExtendScript needs correction before it can run inside Adobe After Effects.',
            'Repair it now. Return ONLY the complete corrected ExtendScript IIFE. Do not explain. Do not repeat.',
            '',
            'ORIGINAL USER REQUEST:',
            originalPrompt,
            '',
            'ERROR / VALIDATION JSON:',
            JSON.stringify(applyResult, null, 2),
            '',
            'CODE TO REPAIR:',
            badCode
        ].join('\n');

        const repairedText = await requestNonStreamingCompletion(buildSystemPrompt(), repairPrompt, Math.min(4096, getMaxOutputTokens()));
        const fixedCode = extractCode(repairedText) || trimToFirstIIFE(repairedText);
        if (!fixedCode) return '';
        const validation = validateGeneratedJSX(fixedCode);
        if (!validation.ok && validation.issues.length > 3) return '';
        return fixedCode;
    }

    async function autoRepairAndApply(originalPrompt, context, badCode, applyResult, msgId) {
        try {
            let codeToFix = badCode;
            let lastResult = applyResult;
            for (let attempt = 1; attempt <= 2; attempt++) {
                const fixedCode = await repairCode(originalPrompt, context, codeToFix, lastResult);
                if (!fixedCode) return false;
                const secondResult = await applyAECode(fixedCode);
                if (secondResult.success) {
                    rememberSuccessfulScript(originalPrompt, fixedCode, 'auto-repair-' + attempt);
                    updateMessageContent(msgId, formatResponseWithCode(fixedCode, fixedCode) + `<p class="hint">✓ Agent repaired and applied on attempt ${attempt}.</p>`);
                    showToast('Agent repaired and applied to After Effects.', 'success', 6500);
                    return true;
                }
                codeToFix = fixedCode;
                lastResult = secondResult;
            }
            updateMessageContent(msgId, formatResponseWithCode(codeToFix, codeToFix) + `<p class="hint">Agent repair failed: ${escapeHtml(lastResult.error || 'Unknown error')}</p>`);
            return false;
        } catch (e) {
            console.error('Auto repair failed:', e);
            return false;
        }
    }

    function buildSystemPrompt() {
        return `You are AE Assistant, an expert Adobe After Effects automation engineer.
YOU ARE ALWAYS RUNNING INSIDE ADOBE AFTER EFFECTS through a CEP extension panel.
Your output is executed in After Effects by CSInterface.evalScript() and aeAssistant.applyAECode().
Never assume any other host application. Never write Python, Node.js, browser JavaScript, HTML, CSS, shell commands, or plugin SDK code.

PRIMARY GOAL:
Generate accurate, production-ready After Effects ExtendScript (JSX) that modifies the current AE project/active comp/selected layers as requested.

AFTER EFFECTS EXTENDSCRIPT RULES:
1. Output ONLY one valid ExtendScript code block wrapped in (function(){ ... })(); no markdown and no explanation outside code.
2. When you write the final characters })(); STOP IMMEDIATELY. Do not repeat the code, do not repeat the last line, and do not continue with notes.
3. Use ECMAScript 3 syntax only: var, function, for loops. Do NOT use let, const, arrow functions, classes, optional chaining, template strings, Array.forEach, Array.map, JSON-dependent code, or modern JS APIs in the generated JSX.
4. Always use app.beginUndoGroup('AE Assistant') and always close it safely with app.endUndoGroup().
5. Always check app.project, activeItem, and CompItem before touching comp/layers. If missing, alert() the user inside AE and return.
6. Prefer selected layers/properties from the provided AE context. If no selection is required, operate on the active comp safely.
7. Use After Effects matchName strings when adding effects: ADBE Slider Control, ADBE Checkbox Control, ADBE Angle Control, ADBE Color Control, etc.
8. When adding expressions, assign strings compatible with AE's expression engine and escape quotes/newlines correctly.
9. Create controller nulls/shape controls when useful, name them clearly, and avoid overwriting user layers unless requested.
10. Handle locked layers and unsupported layer types gracefully.
11. Do not call external files, internet, npm modules, or OS commands from generated JSX.
12. Keep code self-contained and undoable. Use helper functions inside the IIFE.
13. If the request is impossible or unsafe, return JSX that alerts the user with the reason instead of failing.

AFTER EFFECTS SCRIPTING MEMORY:
- Active comp pattern: var comp = app.project.activeItem; if (!(comp instanceof CompItem)) { alert('Open a comp first.'); return; }
- Selected layers: comp.selectedLayers is a 0-based JavaScript array, but comp.layer(index) is 1-based.
- Common transform matchNames: ADBE Transform Group, ADBE Anchor Point, ADBE Position, ADBE Scale, ADBE Rotate Z, ADBE Opacity.
- Effects group: layer.property('ADBE Effect Parade'). Add controls with effects.addProperty('ADBE Slider Control').
- Shape contents: layer.property('ADBE Root Vectors Group'). Text document: layer.property('ADBE Text Properties').property('ADBE Text Document').
- Nulls: comp.layers.addNull(); shape layers: comp.layers.addShape(); solids: comp.layers.addSolid(color, name, w, h, pixelAspect, duration).
- Expressions must be strings assigned to prop.expression after checking prop.canSetExpression.

ACCURACY CHECK BEFORE OUTPUT:
- Verify every property path is valid for After Effects ExtendScript.
- Avoid pseudo APIs that do not exist in AE.
- Use 1-based AE layer/property indexes.
- Remember this code is executed immediately in After Effects.`;
    }

    function buildContextString(ctx) {
        if (!ctx || Object.keys(ctx).length === 0) return 'AE CONTEXT: No active composition or selection was returned by After Effects.';
        let str = 'AE CONTEXT FROM THE LIVE AFTER EFFECTS SESSION:\n';
        str += `- After Effects version: ${ctx.appVersion || 'Unknown'}\n`;
        str += `- Host OS: ${ctx.os || 'Unknown'}\n`;
        if (ctx.project) str += `- Project: ${ctx.project.name || 'Unsaved'} | saved: ${ctx.project.saved ? 'yes' : 'no'} | items: ${ctx.project.numItems || 0}\n`;
        if (ctx.comp) {
            str += `- Active comp: "${ctx.comp.name}" (${ctx.comp.width}x${ctx.comp.height}, ${ctx.comp.duration}s @ ${ctx.comp.frameRate}fps)\n`;
            str += `- Current time: ${ctx.comp.currentTime || 0}s | Work area: ${ctx.comp.workAreaStart || 0}s + ${ctx.comp.workAreaDuration || ctx.comp.duration}s\n`;
            str += `- Layers in active comp: ${ctx.comp.numLayers}\n`;
            str += `- Selected layers count: ${ctx.comp.selectedLayers || 0}\n`;
        } else {
            str += '- Active comp: none. Generated JSX must alert the user if a comp is required.\n';
        }
        if (ctx.selection && ctx.selection.length > 0) {
            str += `- Selected layers (${ctx.selection.length}):\n`;
            ctx.selection.forEach((l, i) => {
                str += `  ${i + 1}. index ${l.index}: "${l.name}" [${l.typeName || l.type || l.matchName}] matchName=${l.matchName || ''}`;
                if (l.parent) str += ` | parent layer index: ${l.parent}`;
                if (l.locked) str += ' | locked';
                if (l.threeDLayer) str += ' | 3D';
                if (l.nullLayer) str += ' | null';
                if (l.source && l.source.name) str += ` | source=${compactOneLine(l.source.name, 80)}`;
                if (l.transform) {
                    if (l.transform.position) str += ` | position: ${JSON.stringify(l.transform.position)}`;
                    if (l.transform.scale) str += ` | scale: ${JSON.stringify(l.transform.scale)}`;
                    if (l.transform.rotation !== undefined) str += ` | rotation: ${l.transform.rotation}`;
                }
                if (l.effects && l.effects.length) str += ` | effects: ${l.effects.map(e => e.name + ' (' + e.matchName + ')').join(', ')}`;
                if (l.text && l.text.value) str += ` | text: ${JSON.stringify(compactOneLine(l.text.value, 140))}`;
                str += '\n';
            });
        } else {
            str += '- No layers selected. Generated JSX must check selection before selection-based actions.\n';
        }
        if (ctx.compLayers && ctx.compLayers.length) {
            const layerLimit = state.settings.smartContext === false ? ctx.compLayers.length : Math.min(ctx.compLayers.length, 40);
            str += `- Active comp layer stack (${ctx.compLayers.length}, showing ${layerLimit}):\n`;
            ctx.compLayers.slice(0, layerLimit).forEach(l => {
                if (l.more) { str += `  ... ${l.more} more layers\n`; return; }
                str += `  ${l.index}. "${l.name}" [${l.typeName || l.matchName}]${l.selected ? ' SELECTED' : ''}${l.locked ? ' locked' : ''}`;
                if (l.parent) str += ` parent=${l.parent}`;
                str += ` in=${l.inPoint} out=${l.outPoint}\n`;
            });
        }
        if (ctx.selectedProperties && ctx.selectedProperties.length) {
            str += `- Selected properties (${ctx.selectedProperties.length}):\n`;
            ctx.selectedProperties.forEach((p, i) => {
                str += `  ${i + 1}. layer ${p.layerIndex || '?'} "${p.layerName || ''}" > ${p.path || p.name} | matchName=${p.matchName || ''} | value=${compactOneLine(p.value || '', 120)} | keys=${p.numKeys || 0} | canExpression=${p.canSetExpression ? 'yes' : 'no'}`;
                if (p.expression) str += ` | expression=${compactOneLine(p.expression, 180)}`;
                if (p.keySamples && p.keySamples.length) str += ` | keySamples=${compactOneLine(JSON.stringify(p.keySamples), 220)}`;
                str += '\n';
            });
        }
        if (ctx.projectItems && ctx.projectItems.length) {
            str += `- Project items summary (${ctx.projectItems.length}):\n`;
            ctx.projectItems.forEach((item, i) => {
                str += `  ${i + 1}. ${item.index}. "${item.name}" [${item.type}]`;
                if (item.width && item.height) str += ` ${item.width}x${item.height}`;
                if (item.duration) str += ` duration=${item.duration}s`;
                if (item.numLayers) str += ` layers=${item.numLayers}`;
                str += '\n';
            });
        }
        if (ctx.error) str += `- Context collection warning: ${ctx.error}\n`;
        return str;
    }

    function trimToFirstIIFE(text) {
        text = String(text || '').trim();
        const start = text.search(/\(function\s*\(\s*\)\s*\{/);
        if (start < 0) return text;
        const sliced = text.slice(start);
        const end = sliced.indexOf('})();');
        if (end >= 0) return sliced.slice(0, end + 5).trim();
        return sliced.trim();
    }

    function extractCode(text) {
        text = cleanFinalModelText(String(text || ''));
        const fenceMatch = text.match(/```(?:jsx|javascript|js)?\n([\s\S]*?)\n```/);
        if (fenceMatch) return trimToFirstIIFE(fenceMatch[1]);
        if (/\(function\s*\(\s*\)\s*\{/.test(text)) return trimToFirstIIFE(text);
        if (text.includes('app.beginUndoGroup') || text.includes('app.project.activeItem') || text.includes('comp.layers.add')) return text.trim();
        return null;
    }

    function formatResponseWithCode(fullText, code) {
        const explanation = fullText.replace(code, '').replace(/```[\s\S]*?```/, '').trim();
        let html = '';
        if (explanation) html += `<p>${escapeHtml(explanation)}</p>`;
        html += `<pre><code>${escapeHtml(code)}</code></pre>`;
        html += `<p class="hint">✓ Code applied to After Effects</p>`;
        return html;
    }

    // --- Message UI ---
    function addMessage(role, content, streaming = false) {
        const id = 'msg-' + (++state.messageId);
        const messagesEl = $('#messages');
        const msgEl = createEl('div', { class: `message ${role}${streaming ? ' streaming' : ''}`, id });
        const avatar = createEl('div', { class: 'message-avatar' }, [
            createEl('span', {}, [role === 'user' ? 'U' : 'AI'])
        ]);
        const contentEl = createEl('div', { class: 'message-content' });
        if (role !== 'user' && typeof content === 'string' && /<\/?[a-z][\s\S]*>/i.test(content)) contentEl.innerHTML = content;
        else contentEl.textContent = content;
        if (role === 'user') msgEl.append(contentEl, avatar);
        else msgEl.append(avatar, contentEl);
        messagesEl.appendChild(msgEl);
        scrollToBottom();
        return id;
    }

    function updateStreamingMessage(id, text) {
        const el = $('#' + id + ' .message-content');
        if (el) {
            el.textContent = text.slice(-3000);
            scrollToBottom();
        }
    }

    function updateMessageContent(id, html) {
        const el = $('#' + id);
        if (el) {
            el.classList.remove('streaming');
            const contentEl = $('.message-content', el);
            if (contentEl) contentEl.innerHTML = html;
            scrollToBottom();
        }
    }

    function scrollToBottom() {
        const el = $('#messages');
        if (el) el.scrollTop = el.scrollHeight;
    }

    // --- Event Handlers ---
    function bindEvents() {
        if (bindEvents.bound) return;
        bindEvents.bound = true;

        $('#btn-send').addEventListener('click', () => sendPrompt($('#prompt-input').value.trim()));
        $('#prompt-input').addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendPrompt($('#prompt-input').value.trim());
            }
        });
        $('#prompt-input').addEventListener('input', updateCharCount);

        $$('.quick-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const prompt = btn.dataset.prompt;
                $('#prompt-input').value = prompt;
                updateCharCount();
                sendPrompt(prompt);
            });
        });

        $('#btn-attach-context').addEventListener('click', () => setContextMode('selection'));
        $('#btn-attach-project').addEventListener('click', () => setContextMode('project'));
        $('#btn-clear-chat').addEventListener('click', clearChat);

        $('#btn-settings').addEventListener('click', () => showScreen('settings-screen'));
        $('#btn-back-from-settings').addEventListener('click', async () => {
            await refreshInstallState();
            showScreen('chat-screen');
            updateConnectionStatus(state.modelDownloaded && state.llamaInstalled ? 'disconnected' : 'missing');
        });
        $('#btn-save-settings').addEventListener('click', async () => {
            const oldContextSize = state.settings.contextSize;
            const oldPerformanceMode = state.settings.performanceMode;
            await saveSettings(false);
            if (state.serverRunning && (Number(oldContextSize) !== Number(state.settings.contextSize) || oldPerformanceMode !== state.settings.performanceMode)) {
                showToast('Server performance settings changed. Restarting llama-server...', 'info', 5000);
                stopServer();
                await sleep(700);
            }
            await refreshInstallState();
            if (state.modelDownloaded && state.llamaInstalled && state.settings.autoStartServer) await startServer();
        });
        $('#btn-browse-model').addEventListener('click', browseModel);
        $('#btn-browse-llama').addEventListener('click', browseLlama);

        $('#btn-modal-download').addEventListener('click', async () => {
            hideModal();
            await runOfflineAssistantInstall(state.installPlan || await buildInstallPlan());
        });
        $('#btn-modal-browse').addEventListener('click', () => {
            hideModal();
            showScreen('settings-screen');
            showToast('Select existing model and llama-server paths, then Save Settings.', 'info', 6500);
        });
        $('#btn-modal-cancel').addEventListener('click', hideModal);
        $('#modal-overlay').addEventListener('click', (e) => { if (e.target === e.currentTarget) hideModal(); });

        $('#btn-minimize').addEventListener('click', () => {
            // CEP panels cannot be programmatically minimized reliably; keep button harmless.
            showToast('Panel is dockable from the After Effects UI.', 'info', 2500);
        });

        $('#btn-start-server').addEventListener('click', async () => {
            const status = await refreshInstallState();
            if (!status.ready) {
                const plan = await buildInstallPlan(status);
                showInstallModal(plan);
                return;
            }
            await startServer();
        });

        $('#btn-cancel-download').addEventListener('click', cancelDownload);
    }

    function setContextMode(mode) {
        state.contextMode = mode;
        $('#btn-attach-context').classList.toggle('active', mode === 'selection');
        $('#btn-attach-context').setAttribute('aria-pressed', mode === 'selection');
        $('#btn-attach-project').classList.toggle('active', mode === 'project');
        $('#btn-attach-project').setAttribute('aria-pressed', mode === 'project');
        if (mode === 'none') {
            $('#btn-attach-context').classList.remove('active');
            $('#btn-attach-project').classList.remove('active');
        }
    }

    function clearChat() {
        $('#messages').innerHTML = '';
        state.messageId = 0;
        addMessage('assistant', 'Chat cleared. Ask me anything!', false);
    }

    function updateCharCount() {
        const len = ($('#prompt-input') && $('#prompt-input').value.length) || 0;
        if ($('#char-count')) $('#char-count').textContent = len;
    }

    async function browseModel() {
        const p = await browseForFile('Select GGUF Model File', '*.gguf');
        if (p && p !== 'cancel') {
            $('#model-path').value = p;
            state.modelPath = p;
            state.settings.modelPath = p;
            await saveSettings(true);
            await refreshInstallState();
            showToast('Model selected.', 'success');
        }
    }

    async function browseLlama() {
        const filter = (typeof process !== 'undefined' && process.platform === 'win32') ? '*.exe' : '*';
        const p = await browseForFile('Select llama-server binary', filter);
        if (p && p !== 'cancel') {
            $('#llama-path').value = p;
            state.llamaPath = p;
            state.settings.llamaPath = p;
            await saveSettings(true);
            await refreshInstallState();
            showToast('llama-server selected.', 'success');
        }
    }

    function showInstallModal(plan) {
        state.installPlan = plan;
        const missing = plan.missing.length ? plan.missing.join(' + ') : 'nothing';
        const gpuNames = plan.hardware && plan.hardware.gpuNames && plan.hardware.gpuNames.length
            ? plan.hardware.gpuNames.join(', ')
            : 'not detected';
        const notes = plan.notes && plan.notes.length ? '<br><span class="modal-note">' + plan.notes.map(escapeHtml).join('<br>') + '</span>' : '';

        $('#modal-title').textContent = 'Download Offline Assistant';
        $('#modal-message').innerHTML =
            `Missing: <strong>${escapeHtml(missing)}</strong><br>` +
            `Setup: <strong>${escapeHtml(plan.backendLabel || 'Automatic')}</strong><br>` +
            `GPU: ${escapeHtml(gpuNames)}<br>` +
            `Download size: <strong>${formatBytes(plan.totalBytes)}</strong>${notes}`;
        $('#btn-modal-download').textContent = plan.canInstall ? `Download Offline Assistant (${formatBytes(plan.totalBytes)})` : 'Download Unavailable';
        $('#btn-modal-download').disabled = !plan.canInstall;
        $('#btn-modal-browse').textContent = 'Browse Existing Files';
        $('#modal-overlay').classList.remove('hidden');
    }

    function hideModal() {
        $('#modal-overlay').classList.add('hidden');
    }

    // --- Initialization ---
    async function init() {
        await new Promise(r => {
            if (window.CSInterface) r();
            else document.addEventListener('cepready', r);
        });

        const ids = ['download-screen','settings-screen','chat-screen','connection-status','messages',
            'prompt-input','btn-send','char-count','model-path','llama-path','context-size','max-output-tokens','performance-mode','smart-context',
            'gpu-layers','threads','auto-start-server','keep-server-running',
            'btn-settings','btn-minimize','btn-back-from-settings','btn-save-settings',
            'btn-browse-model','btn-browse-llama','btn-attach-context','btn-attach-project',
            'btn-clear-chat','btn-cancel-download','btn-modal-download','btn-modal-browse',
            'btn-modal-cancel','modal-overlay','progress-fill','progress-pct','progress-speed',
            'download-status','toast-container','quick-actions'];
        ids.forEach(id => { els[id] = $('#' + id); });

        bindEvents();
        await loadSettings();
        showScreen('chat-screen');

        if (!hasNode()) {
            updateConnectionStatus('missing');
            showToast('CEP Node.js is not available. Make sure manifest.xml includes --enable-nodejs.', 'error', 9000);
            return;
        }

        loadAgentMemory();
        const status = await refreshInstallState();
        if (!status.ready) {
            updateConnectionStatus('missing');
            const plan = await buildInstallPlan(status);
            showInstallModal(plan);
            return;
        }

        if (state.settings.autoStartServer) await startServer();
        else updateConnectionStatus('disconnected');

        try {
            const csInterface = new CSInterface();
            csInterface.addEventListener('com.adobe.csxs.events.ThemeChanged', () => {});
        } catch (e) {}
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
