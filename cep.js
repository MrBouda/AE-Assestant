/* ============================================================
   CEP Interface Polyfill / Shim
   Provides CSInterface when running in browser for development
   ============================================================ */

(function() {
    'use strict';

    // Check if already defined (in actual CEP environment)
    if (window.CSInterface) return;

    // Mock CSInterface for browser development
    window.CSInterface = function() {
        this.hostEnvironment = {
            appName: 'AEFT',
            appVersion: '24.0',
            appLocale: 'en_US',
            appUiLocale: 'en_US',
            appId: 'AEFT',
            isAppOnline: true
        };
    };

    window.CSInterface.prototype.evalScript = function(script, callback) {
        console.log('[CEP Mock] evalScript:', script);
        // Simulate async response
        setTimeout(() => {
            if (callback) {
                if (script.includes('getAEContext')) {
                    callback(JSON.stringify({
                        appVersion: '24.0',
                        project: { name: 'Test Project.aep', saved: true },
                        comp: { name: 'Main Comp', width: 1920, height: 1080, duration: 10, frameRate: 30, numLayers: 5 },
                        selection: [
                            { index: 1, name: 'Layer 1', matchName: 'ADBE Vector Layer', transform: { position: [960,540], scale: [100,100], rotation: 0, opacity: 100, anchorPoint: [0,0] } }
                        ]
                    }));
                } else if (script.includes('applyAECode')) {
                    callback(JSON.stringify({ success: true }));
                } else if (script.includes('browseForFile')) {
                    callback('cancel');
                } else if (script.includes('browseForFolder')) {
                    callback('cancel');
                } else {
                    callback('{}');
                }
            }
        }, 10);
    };

    window.CSInterface.prototype.addEventListener = function(type, callback) {
        console.log('[CEP Mock] addEventListener:', type);
    };

    window.CSInterface.prototype.removeEventListener = function(type, callback) {};

    window.CSInterface.prototype.hostEvaluateScript = function(script) {
        console.log('[CEP Mock] hostEvaluateScript:', script);
    };

    window.CSInterface.prototype.getSystemPath = function(pathType) {
        return '/mock/path';
    };

    // Dispatch "cepready" event for initialization
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            document.dispatchEvent(new CustomEvent('cepready'));
        });
    } else {
        setTimeout(() => document.dispatchEvent(new CustomEvent('cepready')), 0);
    }

    // Mock cep.fs for file operations (Node.js only in real CEP)
    if (typeof module !== 'undefined' && module.exports) {
        // In Node.js (CEP with --enable-nodejs), use real fs
        window.cep = {
            fs: require('fs'),
            path: require('path')
        };
    } else {
        // Browser mock
        window.cep = {
            fs: {
                readFile: (path) => Promise.reject(new Error('Not available in browser')),
                writeFile: (path, data) => Promise.reject(new Error('Not available in browser')),
                existsSync: () => false,
                mkdirSync: () => {},
                createWriteStream: () => ({ write: () => {}, end: () => {}, on: () => {} }),
                unlinkSync: () => {}
            },
            path: {
                join: (...args) => args.join('/'),
                dirname: (p) => p.split('/').slice(0, -1).join('/')
            }
        };
    }
})();