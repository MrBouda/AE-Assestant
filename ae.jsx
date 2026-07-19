// ============================================================
// AE Assistant — ExtendScript Host
// Runs inside After Effects, provides DOM access & code execution
// NOTE: Keep this file ES3-compatible for ExtendScript.
// ============================================================

(function () {
    // --- Utility helpers ---
    function safeGet(obj, path, def) {
        try {
            var parts = path.split('.');
            var cur = obj;
            for (var i = 0; i < parts.length; i++) {
                if (cur === undefined || cur === null) return def;
                cur = cur[parts[i]];
            }
            return (cur === undefined || cur === null) ? def : cur;
        } catch (e) {
            return def;
        }
    }

    function trimString(s) {
        return String(s).replace(/^\s+|\s+$/g, '');
    }

    function valueToArray(v) {
        try {
            if (v instanceof Array) {
                var out = [];
                for (var i = 0; i < v.length; i++) out.push(v[i]);
                return out;
            }
            return [v];
        } catch (e) {
            return [];
        }
    }

    function valueSummary(v, maxChars) {
        maxChars = maxChars || 180;
        try {
            var s;
            if (v instanceof Array) {
                var parts = [];
                for (var i = 0; i < v.length; i++) parts.push(String(v[i]));
                s = '[' + parts.join(', ') + ']';
            } else if (v && v.text !== undefined) {
                s = String(v.text);
            } else {
                s = String(v);
            }
            if (s.length > maxChars) s = s.substring(0, maxChars) + '...';
            return s;
        } catch (e) {
            return '';
        }
    }

    function getKeySamples(prop, maxKeys) {
        var keys = [];
        try {
            var n = Math.min(prop.numKeys, maxKeys || 6);
            for (var i = 1; i <= n; i++) {
                keys.push({
                    index: i,
                    time: prop.keyTime(i),
                    value: valueSummary(prop.keyValue(i), 120)
                });
            }
            if (prop.numKeys > n) keys.push({ more: prop.numKeys - n });
        } catch (e) {}
        return keys;
    }

    function getLayerType(layer) {
        try {
            if (layer.matchName === 'ADBE Camera Layer') return 'Camera';
            if (layer.matchName === 'ADBE Light Layer') return 'Light';
            if (layer.matchName === 'ADBE Text Layer') return 'Text';
            if (layer.matchName === 'ADBE Vector Layer') return 'Shape';
            if (layer.nullLayer) return 'Null';
            if (layer.adjustmentLayer) return 'Adjustment';
            if (layer.hasVideo) return 'AV';
        } catch (e) {}
        return 'Layer';
    }

    function stringify(obj) {
        try {
            if (typeof JSON !== 'undefined' && JSON.stringify) return JSON.stringify(obj);
        } catch (e) {}
        // Fallback for very old ExtendScript engines.
        try { return obj.toSource(); } catch (ee) { return '{}'; }
    }

    function getPropertyPath(prop) {
        var names = [];
        var cur = prop;
        var guard = 0;
        while (cur && guard < 25) {
            try {
                if (cur.name) names.unshift(cur.name);
                if (!cur.propertyGroup) break;
                cur = cur.propertyGroup(1);
            } catch (e) {
                break;
            }
            guard++;
        }
        return names.join(' > ');
    }

    function findOwningLayer(prop) {
        var cur = prop;
        for (var i = 0; i < 25; i++) {
            try {
                if (cur && cur.index !== undefined && cur.containingComp !== undefined) return cur;
                if (!cur || !cur.propertyGroup) return null;
                cur = cur.propertyGroup(1);
            } catch (e) {
                return null;
            }
        }
        return null;
    }

    function getProjectItemType(item) {
        try {
            if (item instanceof CompItem) return 'CompItem';
            if (item instanceof FolderItem) return 'FolderItem';
            if (item instanceof FootageItem) return 'FootageItem';
        } catch (e) {}
        return 'Item';
    }

    // --- Get AE Context for AI ---
    function getAEContext(mode) {
        mode = mode || 'selection';
        var result = {
            appVersion: app.version,
            os: $.os,
            mode: mode,
            project: null,
            comp: null,
            selection: [],
            selectedProperties: [],
            compLayers: [],
            projectItems: []
        };

        try {
            if (app.project && app.project.file) {
                result.project = {
                    name: app.project.file.name,
                    path: app.project.file.fsName,
                    saved: true,
                    bitsPerChannel: app.project.bitsPerChannel,
                    numItems: app.project.numItems
                };
            } else {
                result.project = { name: '(unsaved)', saved: false, numItems: app.project ? app.project.numItems : 0 };
            }

            var comp = app.project ? app.project.activeItem : null;
            if (comp && comp instanceof CompItem) {
                result.comp = {
                    name: comp.name,
                    width: comp.width,
                    height: comp.height,
                    duration: comp.duration,
                    frameRate: comp.frameRate,
                    bgColor: [comp.bgColor[0], comp.bgColor[1], comp.bgColor[2]],
                    numLayers: comp.numLayers,
                    currentTime: comp.time,
                    displayStartTime: comp.displayStartTime,
                    workAreaStart: comp.workAreaStart,
                    workAreaDuration: comp.workAreaDuration,
                    selectedLayers: comp.selectedLayers.length
                };

                for (var i = 0; i < comp.selectedLayers.length; i++) {
                    var lyr = comp.selectedLayers[i];
                    var ldata = {
                        index: lyr.index,
                        name: lyr.name,
                        matchName: lyr.matchName,
                        typeName: getLayerType(lyr),
                        enabled: lyr.enabled,
                        solo: lyr.solo,
                        shy: lyr.shy,
                        locked: lyr.locked,
                        label: lyr.label,
                        startTime: lyr.startTime,
                        inPoint: lyr.inPoint,
                        outPoint: lyr.outPoint,
                        stretch: lyr.stretch,
                        parent: lyr.parent ? lyr.parent.index : null,
                        threeDLayer: safeGet(lyr, 'threeDLayer', false),
                        motionBlur: safeGet(lyr, 'motionBlur', false),
                        adjustmentLayer: safeGet(lyr, 'adjustmentLayer', false),
                        nullLayer: safeGet(lyr, 'nullLayer', false),
                        guideLayer: safeGet(lyr, 'guideLayer', false),
                        blendMode: String(safeGet(lyr, 'blendingMode', '')),
                        source: null,
                        transform: {},
                        effects: [],
                        masks: [],
                        shapes: [],
                        text: null
                    };

                    try {
                        if (lyr.source) {
                            ldata.source = {
                                name: lyr.source.name,
                                type: getProjectItemType(lyr.source),
                                width: safeGet(lyr.source, 'width', 0),
                                height: safeGet(lyr.source, 'height', 0),
                                duration: safeGet(lyr.source, 'duration', 0)
                            };
                        }
                    } catch (srcErr) {}

                    try {
                        var tr = lyr.property('ADBE Transform Group');
                        if (tr) {
                            var pos = tr.property('ADBE Position');
                            var scale = tr.property('ADBE Scale');
                            var rot = tr.property('ADBE Rotate Z') || tr.property('ADBE Rotation');
                            var opacity = tr.property('ADBE Opacity');
                            var anchor = tr.property('ADBE Anchor Point');
                            if (pos) ldata.transform.position = valueToArray(pos.value);
                            if (scale) ldata.transform.scale = valueToArray(scale.value);
                            if (rot) ldata.transform.rotation = rot.value;
                            if (opacity) ldata.transform.opacity = opacity.value;
                            if (anchor) ldata.transform.anchorPoint = valueToArray(anchor.value);
                        }
                    } catch (e1) {}

                    try {
                        var effects = lyr.property('ADBE Effect Parade');
                        if (effects) {
                            for (var e = 1; e <= effects.numProperties; e++) {
                                var eff = effects.property(e);
                                ldata.effects.push({
                                    name: eff.name,
                                    matchName: eff.matchName,
                                    enabled: eff.enabled,
                                    numProps: eff.numProperties
                                });
                            }
                        }
                    } catch (e2) {}

                    try {
                        var masks = lyr.property('ADBE Mask Parade');
                        if (masks) {
                            for (var m = 1; m <= masks.numProperties; m++) {
                                var mask = masks.property(m);
                                ldata.masks.push({
                                    name: mask.name,
                                    enabled: mask.enabled,
                                    maskMode: mask.maskMode
                                });
                            }
                        }
                    } catch (e3) {}

                    if (lyr.matchName === 'ADBE Vector Layer') {
                        try {
                            var contents = lyr.property('ADBE Root Vectors Group');
                            if (contents) {
                                for (var c = 1; c <= contents.numProperties; c++) {
                                    var grp = contents.property(c);
                                    ldata.shapes.push({
                                        name: grp.name,
                                        matchName: grp.matchName,
                                        numProps: grp.numProperties
                                    });
                                }
                            }
                        } catch (e4) {}
                    }

                    if (lyr.matchName === 'ADBE Text Layer') {
                        try {
                            var srcText = lyr.property('ADBE Text Properties').property('ADBE Text Document');
                            var doc = srcText.value;
                            ldata.text = {
                                value: String(doc.text).substring(0, 250),
                                font: safeGet(doc, 'font', ''),
                                fontSize: safeGet(doc, 'fontSize', 0),
                                fillColor: valueToArray(safeGet(doc, 'fillColor', []))
                            };
                        } catch (e5) {}
                    }

                    result.selection.push(ldata);
                }

                // Selected properties give the model more accurate targets for expressions/keyframes.
                try {
                    var selectedProps = comp.selectedProperties;
                    var maxProps = Math.min(selectedProps.length, 120);
                    for (var sp = 0; sp < maxProps; sp++) {
                        var prop = selectedProps[sp];
                        var owner = findOwningLayer(prop);
                        var pdata = {
                            name: prop.name,
                            matchName: prop.matchName,
                            path: getPropertyPath(prop),
                            propertyValueType: String(safeGet(prop, 'propertyValueType', '')),
                            value: '',
                            numKeys: safeGet(prop, 'numKeys', 0),
                            keySamples: [],
                            canSetExpression: safeGet(prop, 'canSetExpression', false),
                            expressionEnabled: safeGet(prop, 'expressionEnabled', false),
                            expression: '',
                            layerIndex: owner ? owner.index : null,
                            layerName: owner ? owner.name : ''
                        };
                        try { pdata.value = valueSummary(prop.value, 160); } catch (pv) {}
                        try { pdata.keySamples = getKeySamples(prop, 6); } catch (pk) {}
                        try { if (prop.canSetExpression && prop.expression) pdata.expression = valueSummary(prop.expression, 260); } catch (pe) {}
                        result.selectedProperties.push(pdata);
                    }
                } catch (e6) {}

                // Lightweight active comp layer stack so the model feels the comp even with no selection.
                try {
                    var maxLayers = Math.min(comp.numLayers, 100);
                    for (var li = 1; li <= maxLayers; li++) {
                        var cl = comp.layer(li);
                        result.compLayers.push({
                            index: cl.index,
                            name: cl.name,
                            typeName: getLayerType(cl),
                            matchName: cl.matchName,
                            enabled: cl.enabled,
                            locked: cl.locked,
                            shy: cl.shy,
                            parent: cl.parent ? cl.parent.index : null,
                            inPoint: cl.inPoint,
                            outPoint: cl.outPoint,
                            selected: cl.selected
                        });
                    }
                    if (comp.numLayers > maxLayers) result.compLayers.push({ more: comp.numLayers - maxLayers });
                } catch (e7) {}
            }

            if (mode === 'project' && app.project) {
                var maxItems = Math.min(app.project.numItems, 300);
                for (var pi = 1; pi <= maxItems; pi++) {
                    try {
                        var item = app.project.item(pi);
                        var idata = {
                            index: pi,
                            name: item.name,
                            type: getProjectItemType(item)
                        };
                        try { idata.width = item.width; } catch (ie1) {}
                        try { idata.height = item.height; } catch (ie2) {}
                        try { idata.duration = item.duration; } catch (ie3) {}
                        try { idata.frameRate = item.frameRate; } catch (ie4) {}
                        try { idata.numLayers = item.numLayers; } catch (ie5) {}
                        result.projectItems.push(idata);
                    } catch (ie) {}
                }
            }
        } catch (e) {
            result.error = e.message;
            result.line = e.line;
        }

        return stringify(result);
    }

    // --- Apply Generated Code to AE ---
    function applyAECode(code) {
        var result = { success: false, error: null, details: '' };
        var undoOpen = false;
        try {
            app.beginUndoGroup('AE Assistant: Apply AI Code');
            undoOpen = true;

            var wrappedCode = trimString(code);
            if (!/^\(function\s*\(\s*\)\s*\{/.test(wrappedCode)) {
                wrappedCode = '(function(){\n' + wrappedCode + '\n})();';
            }

            eval(wrappedCode);
            app.endUndoGroup();
            undoOpen = false;
            result.success = true;
        } catch (e) {
            try { if (undoOpen) app.endUndoGroup(); } catch (ee) {}
            result.success = false;
            result.error = e.message;
            result.line = e.line;
            result.details = 'Error applying code: ' + e.message + '\n\nCode:\n' + code;
        }
        return stringify(result);
    }

    // --- Browse helpers ---
    function browseForFile(title, filter) {
        var f = File.openDialog(title, filter);
        return f ? f.fsName : 'cancel';
    }

    function browseForFolder(title) {
        var f = Folder.selectDialog(title);
        return f ? f.fsName : 'cancel';
    }

    // Export functions globally for CEP evalScript().
    $.global.aeAssistant = {
        getAEContext: getAEContext,
        applyAECode: applyAECode,
        browseForFile: browseForFile,
        browseForFolder: browseForFolder
    };
})();
