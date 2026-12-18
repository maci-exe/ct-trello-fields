/*
 * CT Fields – Sicherung der Einstellungen (Export / Import)
 *
 * Gesichert wird der GESPEICHERTE Stand dieser Board-Einträge:
 *   ctSchema  Felder, Kategorien, Optionen, Farben
 *   ctPromo   Beförderungskriterien, Fortbildungsmatrix, Strike-Labels
 *   ctForum   Forumstext-Vorlage
 *
 * Nicht enthalten: Kartenwerte, Trello-Inhalte, persönliche Tokens.
 *
 * Strike-Labels werden als ID gespeichert. Damit der Import auch auf
 * einem anderen Board funktioniert (Test <-> Live), stehen die Label-Namen
 * mit in der Datei; fehlende IDs werden über den Namen zugeordnet.
 *
 * Wird nach settings.js geladen und nutzt dessen t, switchTab, isDirty.
 */

(function () {

    var FORMAT = 'ct-fields-settings';
    var VERSION = 1;
    var KEYS = ['ctSchema', 'ctPromo', 'ctForum'];

    var PARTS = {
        ctSchema: 'Felder und Optionen',
        ctPromo: 'Beförderungskriterien',
        ctForum: 'Forumstext-Vorlage'
    };

    var els = {
        exportButton: document.getElementById('backupExportButton'),
        copyButton: document.getElementById('backupCopyButton'),
        exportText: document.getElementById('backupExportText'),
        exportInfo: document.getElementById('backupExportInfo'),
        file: document.getElementById('backupFile'),
        importText: document.getElementById('backupImportText'),
        checkButton: document.getElementById('backupCheckButton'),
        preview: document.getElementById('backupPreview'),
        message: document.getElementById('backupMessage')
    };

    if (!els.exportButton) {
        return;
    }

    var pending = null;   // geprüfte Import-Datei


    // ------------------------------------------------------
    // Hilfen
    // ------------------------------------------------------

    function esc(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function same(a, b) {
        return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);
    }

    function message(text, kind) {
        els.message.hidden = !text;
        els.message.className = 'backup-message ' + (kind || 'info');
        els.message.textContent = text || '';
    }

    function today() {
        var d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function slug(text) {
        return String(text || 'Board').replace(/[^A-Za-z0-9ÄÖÜäöüß]+/g, '-').replace(/^-|-$/g, '') || 'Board';
    }

    function loadCurrent() {
        return Promise.all([
            t.get('board', 'shared', 'ctSchema', null),
            t.get('board', 'shared', 'ctPromo', null),
            t.get('board', 'shared', 'ctForum', null),
            t.board('id', 'name', 'labels')
        ]).then(function (values) {
            return {
                data: { ctSchema: values[0], ctPromo: values[1], ctForum: values[2] },
                board: values[3] || {}
            };
        });
    }


    // ------------------------------------------------------
    // Export
    // ------------------------------------------------------

    function buildExport() {

        return loadCurrent().then(function (current) {

            var labels = (current.board.labels || []).map(function (label) {
                return { id: label.id, name: label.name || '', color: label.color || '' };
            });

            return {
                format: FORMAT,
                version: VERSION,
                exportedAt: new Date().toISOString(),
                board: { id: current.board.id, name: current.board.name },
                data: current.data,
                labels: labels
            };
        });
    }

    els.exportButton.addEventListener('click', function () {

        els.exportButton.disabled = true;

        buildExport().then(function (backup) {

            var json = JSON.stringify(backup, null, 2);
            var name = 'CT-Fields-Einstellungen_' + slug(backup.board.name) + '_' + today() + '.json';

            els.exportText.value = json;
            els.exportText.hidden = false;
            els.copyButton.hidden = false;

            var missing = KEYS.filter(function (key) { return backup.data[key] == null; });

            els.exportInfo.textContent =
                'Gespeicherter Stand vom ' + new Date().toLocaleString('de-AT') + '. ' +
                (missing.length
                    ? 'Noch nie gespeichert (Standardwerte): ' + missing.map(function (key) { return PARTS[key]; }).join(', ') + '. '
                    : '') +
                (typeof isDirty !== 'undefined' && isDirty ? 'Ungespeicherte Änderungen sind NICHT enthalten. ' : '') +
                'Falls kein Download startet: Text kopieren und als .json-Datei speichern.';

            try {
                var blob = new Blob([json], { type: 'application/json' });
                var link = document.createElement('a');
                link.href = URL.createObjectURL(blob);
                link.download = name;
                document.body.appendChild(link);
                link.click();
                setTimeout(function () {
                    URL.revokeObjectURL(link.href);
                    link.remove();
                }, 1000);
            } catch (error) {
                // Download im Iframe gesperrt: Text zum Kopieren bleibt sichtbar
            }

        }).catch(function (error) {
            message('Export fehlgeschlagen: ' + (error && error.message ? error.message : error), 'error');
        }).then(function () {
            els.exportButton.disabled = false;
        });
    });

    els.copyButton.addEventListener('click', function () {

        els.exportText.focus();
        els.exportText.select();

        var done = function () { els.copyButton.textContent = 'Kopiert ✓'; };

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(els.exportText.value).then(done, function () {
                if (document.execCommand('copy')) { done(); }
            });
        } else if (document.execCommand('copy')) {
            done();
        }

        setTimeout(function () { els.copyButton.textContent = 'Text kopieren'; }, 2000);
    });


    // ------------------------------------------------------
    // Import: prüfen
    // ------------------------------------------------------

    els.file.addEventListener('change', function () {

        var file = els.file.files && els.file.files[0];

        if (!file) {
            return;
        }

        var reader = new FileReader();

        reader.onload = function () {
            els.importText.value = String(reader.result || '');
            check();
        };

        reader.onerror = function () {
            message('Datei konnte nicht gelesen werden.', 'error');
        };

        reader.readAsText(file);
    });

    els.checkButton.addEventListener('click', check);


    function parse(text) {

        var backup;

        try {
            backup = JSON.parse(text);
        } catch (error) {
            throw new Error('Das ist keine gültige Sicherungsdatei (kein JSON).');
        }

        if (!backup || backup.format !== FORMAT || !backup.data) {
            throw new Error('Das ist keine CT-Fields-Sicherung.');
        }

        if (backup.version > VERSION) {
            throw new Error('Die Datei stammt aus einer neueren CT-Fields-Version. Bitte zuerst CT Fields aktualisieren.');
        }

        const {ctSchema,ctPromo,ctForum} = backup.data;
        const isText = value => typeof value === 'string' && value.trim();
        const validId = id => isText(id) && !(id in Object.prototype);
        const distinct = rows => new Set(rows.map(r=>r.id)).size === rows.length;
        if (ctSchema != null) {
            if (!(ctSchema.v === 2 && Array.isArray(ctSchema.f) || ctSchema.version === 2 && Array.isArray(ctSchema.fields)))
                throw new Error('Unbekanntes Feldformat.');
            const fields = ctDecodeSchema(ctSchema).fields;
            if (!fields.length || !distinct(fields) || fields.some(f => !validId(f.id) || !isText(f.label) ||
                !['date','text','select'].includes(f.type) || !Array.isArray(f.options || []) ||
                !distinct(f.options || []) || (f.options || []).some(o=>!validId(o.id)||!isText(o.label))))
                throw new Error('Felder oder Optionen sind ungültig oder doppelt.');
        }
        if (ctPromo != null && (ctPromo.v !== 1 || !Array.isArray(ctPromo.r) ||
            ctPromo.r.some(r=>!Array.isArray(r)||!validId(r[0])||!Number.isInteger(r[2])||r[2]<0) ||
            [ctPromo.i,ctPromo.l].some(a=>a!=null && (!Array.isArray(a)||!a.every(isText)))))
            throw new Error('Ungültige Beförderungskriterien.');
        if (ctForum != null && (typeof ctForum !== 'object' || Array.isArray(ctForum) ||
            Object.entries(ctForum).some(([k,v])=>!validId(k)||typeof v !== 'string')))
            throw new Error('Ungültige Forumsvorlage.');
        return backup;
    }


    // Strike-Labels auf dieses Board übertragen
    function mapStrikeLabels(rawPromo, fileLabels, boardLabels) {

        var result = { promo: rawPromo, kept: [], mapped: [], lost: [] };

        if (!rawPromo || !Array.isArray(rawPromo.l)) {
            return result;
        }

        var byId = {};
        (boardLabels || []).forEach(function (label) { byId[label.id] = label; });

        var fileById = {};
        (fileLabels || []).forEach(function (label) { fileById[label.id] = label; });

        var ids = [];

        rawPromo.l.forEach(function (id) {

            if (byId[id]) {
                ids.push(id);
                result.kept.push(byId[id].name || id);
                return;
            }

            var name = fileById[id] ? String(fileById[id].name || '').trim().toLowerCase() : '';

            var match = name && (boardLabels || []).find(function (label) {
                return String(label.name || '').trim().toLowerCase() === name;
            });

            if (match) {
                ids.push(match.id);
                result.mapped.push(match.name);
            } else {
                result.lost.push(fileById[id] ? fileById[id].name || 'ohne Namen' : 'unbekanntes Label');
            }
        });

        var copy = JSON.parse(JSON.stringify(rawPromo));
        copy.l = ids.filter(function (id, index) { return ids.indexOf(id) === index; });
        result.promo = copy;

        return result;
    }


    // Optionen, die es jetzt gibt, in der Datei aber nicht
    function removedOptions(currentRaw, importRaw) {

        var current = ctDecodeSchema(currentRaw);
        var incoming = ctDecodeSchema(importRaw);
        var removed = [];

        (current.fields || []).forEach(function (field) {

            var other = (incoming.fields || []).find(function (item) { return item.id === field.id; });

            if (!other) {
                removed.push('Kategorie „' + field.label + '“');
                return;
            }

            (field.options || []).forEach(function (option) {
                var exists = (other.options || []).some(function (item) { return item.id === option.id; });
                if (!exists) {
                    removed.push(field.label + ': „' + option.label + '“');
                }
            });
        });

        return { removed: removed, fields: (incoming.fields || []).length };
    }


    let checkId = 0;
    els.importText.addEventListener('input', () => {
        ++checkId;
        pending = null;
        els.preview.replaceChildren();
        message('');
    });
    function check() {
        const version = ++checkId;

        message('');
        els.preview.innerHTML = '';
        pending = null;

        var backup;

        try {
            backup = parse(els.importText.value.trim());
        } catch (error) {
            message(error.message, 'error');
            return;
        }

        loadCurrent().then(function (current) {

            if (version !== checkId) return;
            var labelInfo = mapStrikeLabels(backup.data.ctPromo, backup.labels, current.board.labels);

            var incoming = {
                ctSchema: backup.data.ctSchema,
                ctPromo: labelInfo.promo,
                ctForum: backup.data.ctForum
            };

            var rows = KEYS.map(function (key) {

                var value = incoming[key];
                var notes = [];
                var state;

                if (value == null) {
                    state = 'none';
                } else if (same(value, current.data[key])) {
                    state = 'same';
                } else {
                    state = 'diff';
                }

                if (key === 'ctSchema' && state === 'diff') {
                    var info = removedOptions(current.data.ctSchema, value);
                    notes.push(info.fields + ' Kategorien in der Datei.');
                    if (info.removed.length) {
                        notes.push('<strong>Fällt weg:</strong> ' + info.removed.map(esc).join(', ') +
                            '. Karten mit diesen Werten zeigen sie danach nicht mehr an.');
                    }
                }

                if (key === 'ctPromo' && value != null) {
                    if (labelInfo.mapped.length) {
                        notes.push('Strike-Labels über den Namen zugeordnet: ' + labelInfo.mapped.map(esc).join(', ') + '.');
                    }
                    if (labelInfo.lost.length) {
                        notes.push('<strong>Nicht gefunden:</strong> ' + labelInfo.lost.map(esc).join(', ') +
                            '. Danach unter „Beförderung → Allgemein“ prüfen.');
                    }
                }

                return { key: key, state: state, notes: notes };
            });

            pending = { incoming, rows, current: current.data };

            var from = backup.board && backup.board.name ? backup.board.name : 'unbekanntes Board';
            var when = backup.exportedAt ? new Date(backup.exportedAt).toLocaleString('de-AT') : '';

            var html =
                '<p class="backup-source">Sicherung von <strong>' + esc(from) + '</strong>' +
                (when ? ', erstellt am ' + esc(when) : '') +
                (backup.board && backup.board.id && backup.board.id !== current.board.id ? ' (anderes Board)' : '') +
                '</p>' +
                '<div class="backup-rows">' +
                rows.map(function (row) {
                    var label =
                        row.state === 'same' ? '<span class="pill ok">gleich wie jetzt</span>' :
                        row.state === 'none' ? '<span class="pill muted">nicht in der Datei</span>' :
                        '<span class="pill diff">wird geändert</span>';

                    return (
                        '<label class="backup-row' + (row.state !== 'diff' ? ' is-off' : '') + '">' +
                            '<input type="checkbox" data-key="' + row.key + '"' +
                                (row.state === 'diff' ? ' checked' : ' disabled') + '>' +
                            '<span class="backup-row-main">' +
                                '<span class="backup-row-title">' + esc(PARTS[row.key]) + ' ' + label + '</span>' +
                                (row.notes.length ? '<span class="backup-row-notes">' + row.notes.join(' ') + '</span>' : '') +
                            '</span>' +
                        '</label>'
                    );
                }).join('') +
                '</div>';

            var anyDiff = rows.some(function (row) { return row.state === 'diff'; });

            html += anyDiff
                ? '<div class="backup-actions"><button type="button" class="mod-primary" id="backupApplyButton">Ausgewählte übernehmen</button></div>'
                : '<p class="backup-source">Nichts zu tun: Die Einstellungen entsprechen schon der Datei.</p>';

            els.preview.innerHTML = html;

            var apply = document.getElementById('backupApplyButton');

            if (apply) {
                apply.addEventListener('click', applyImport);
            }

        }).catch(function (error) {
            message('Prüfen fehlgeschlagen: ' + (error && error.message ? error.message : error), 'error');
        });
    }


    // ------------------------------------------------------
    // Import: übernehmen
    // ------------------------------------------------------

    function applyImport() {

        if (!pending) {
            return;
        }

        var chosen = Array.prototype.slice.call(els.preview.querySelectorAll('input[data-key]:checked')).map(function (box) {
            return box.getAttribute('data-key');
        });

        if (!chosen.length) {
            message('Nichts ausgewählt.', 'error');
            return;
        }

        var text =
            'Diese Einstellungen werden auf dem Board überschrieben:\n\n' +
            chosen.map(function (key) { return '• ' + PARTS[key]; }).join('\n') +
            (typeof isDirty !== 'undefined' && isDirty ? '\n\nUngespeicherte Änderungen auf dieser Seite gehen verloren.' : '') +
            '\n\nTipp: Vorher den aktuellen Stand exportieren.\n\nFortfahren?';

        if (!window.confirm(text)) {
            return;
        }

        var values = {};
        chosen.forEach(function (key) { values[key] = pending.incoming[key]; });

        const baseline = pending.current;
        if (t.getContext().permissions?.board !== 'write') {
            message('Keine Schreibberechtigung.','error');
            return;
        }
        var button = document.getElementById('backupApplyButton');
        if (button) {
            button.disabled = true;
            button.textContent = 'Wird übernommen…';
        }

        t.get('board','shared').then(async shared => {
            shared = shared || {};
            if (chosen.some(key => !same(shared[key] ?? null,baseline[key] ?? null)))
                throw new Error('Der Board-Stand hat sich verändert. Bitte erneut prüfen.');
            const size = JSON.stringify({...shared,...values}).length;
            if (size > 4096) throw new Error('Zu groß für das Board ('+size+' / 4096 Zeichen).');
            await t.set('board','shared',values);
            const saved = await t.get('board','shared');
            if (chosen.some(key=>!same(saved?.[key],values[key]))) throw new Error('Import nicht bestätigt. Bitte neu laden.');
        }).then(function () {

            message('Übernommen ✓ Die Einstellungen werden neu geladen…', 'ok');

            try {
                window.localStorage.setItem('ctSettingsTab', 'backup');
            } catch (error) {
                // egal
            }

            setTimeout(function () { window.location.reload(); }, 900);

        }).catch(function (error) {

            message('Übernehmen fehlgeschlagen: ' + (error && error.message ? error.message : error), 'error');

            if (button) {
                button.disabled = false;
                button.textContent = 'Ausgewählte übernehmen';
            }
        });
    }


    // ------------------------------------------------------
    // Speichern-Leiste im Bereich "Sicherung" ausblenden
    // ------------------------------------------------------

    var stickyBar = document.querySelector('.sticky-bar');

    function syncStickyBar() {
        if (stickyBar) {
            var current = document.querySelector('.nav[aria-current="page"]');
            stickyBar.hidden = !!current && current.getAttribute('data-tab') === 'backup';
        }
    }

    // reagiert auf jeden Wechsel, auch auf den gemerkten Bereich beim Öffnen
    if (window.MutationObserver) {
        new MutationObserver(syncStickyBar).observe(document.querySelector('.side nav') || document.body, {
            subtree: true,
            attributes: true,
            attributeFilter: ['aria-current']
        });
    }

    syncStickyBar();

})();
