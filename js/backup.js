/*
 * CT Fields – Sicherung (Export / Import der Board-Einstellungen)
 *
 *   ctSchema  Felder, Optionen, Farben
 *   ctPromo   Beförderungskriterien, Fortbildungsmatrix, Strike-Labels
 *   ctForum   Forumstext-Vorlage
 *
 * Dateiformat (unverändert): { format: 'ct-fields-settings', version: 1,
 *   exportedAt, board: { id, name }, data: { ctSchema, ctPromo, ctForum }, labels }
 */
(function () {
    'use strict';

    const CT = window.CT;
    const { html, raw, icon } = CT.ui;

    const FORMAT = 'ct-fields-settings';
    const VERSION = 1;
    const LIMIT = 4096;
    const KEYS = ['ctSchema', 'ctPromo', 'ctForum'];
    const NAMES = { ctSchema: 'Felder und Optionen', ctPromo: 'Beförderungskriterien', ctForum: 'Forumstext-Vorlage' };

    let api = null;
    let root = null;
    let pending = null;   // { backup, parts: [{ key, state, value, notes }] }

    const same = (a, b) => JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b);

    function exportData() {
        const current = api.current();
        return {
            format: FORMAT,
            version: VERSION,
            exportedAt: new Date().toISOString(),
            board: { id: current.board.id, name: current.board.name },
            data: { ctSchema: current.shared.ctSchema || null, ctPromo: current.shared.ctPromo || null, ctForum: current.shared.ctForum || null },
            labels: (current.labels || []).map((label) => ({ id: label.id, name: label.name || '', color: label.color || '' }))
        };
    }

    /* Strike-Labels gehören zu einem Board: fremde IDs über den Namen zuordnen */
    function mapStrikeLabels(rawPromo, fileLabels, boardLabels) {
        const result = { promo: rawPromo, kept: [], mapped: [], lost: [] };
        if (!rawPromo || !Array.isArray(rawPromo.l)) return result;

        const byId = {};
        (boardLabels || []).forEach((label) => { byId[label.id] = label; });
        const fileById = {};
        (fileLabels || []).forEach((label) => { fileById[label.id] = label; });

        const ids = [];
        rawPromo.l.forEach((id) => {
            if (byId[id]) {
                ids.push(id);
                result.kept.push(byId[id].name || id);
                return;
            }
            const name = fileById[id] ? String(fileById[id].name || '').trim().toLowerCase() : '';
            const match = name && (boardLabels || []).find((label) => String(label.name || '').trim().toLowerCase() === name);
            if (match) {
                ids.push(match.id);
                result.mapped.push(match.name);
            } else {
                result.lost.push(fileById[id] ? fileById[id].name || id : id);
            }
        });

        result.promo = Object.assign({}, rawPromo, { l: ids.filter((id, i) => ids.indexOf(id) === i) });
        return result;
    }

    /* Optionen, die es nach dem Import nicht mehr gäbe */
    function removedOptions(currentRaw, fileRaw) {
        if (!CT.schema.hasFields(currentRaw) || !CT.schema.hasFields(fileRaw)) return [];
        const current = CT.schema.decode(currentRaw);
        const next = CT.schema.decode(fileRaw);
        const notes = [];
        current.fields.forEach((field) => {
            const other = next.fields.find((f) => f.id === field.id);
            if (!other) {
                notes.push('Feld „' + field.label + '“ fehlt in der Datei');
                return;
            }
            const gone = (field.options || []).filter((o) => !(other.options || []).some((x) => x.id === o.id));
            if (gone.length) notes.push(field.label + ': ' + gone.map((o) => o.label).join(', ') + ' entfällt');
        });
        return notes;
    }

    function parse(text) {
        let backup;
        try {
            backup = JSON.parse(text);
        } catch (error) {
            throw new Error('Das ist keine gültige JSON-Datei.');
        }
        if (!backup || backup.format !== FORMAT || !backup.data) throw new Error('Das ist keine CT-Fields-Sicherung.');
        if (backup.version > VERSION) throw new Error('Die Sicherung stammt aus einer neueren Version von CT Fields.');
        if (backup.data.ctSchema && !CT.schema.hasFields(backup.data.ctSchema)) throw new Error('Die Felder in der Sicherung sind beschädigt.');
        return backup;
    }

    function prepare(text) {
        const backup = parse(text);
        const current = api.current();
        const labelInfo = mapStrikeLabels(backup.data.ctPromo, backup.labels, current.labels);
        const values = { ctSchema: backup.data.ctSchema, ctPromo: labelInfo.promo, ctForum: backup.data.ctForum };

        const parts = KEYS.map((key) => {
            const value = values[key] == null ? null : values[key];
            const status = value == null ? 'none' : same(value, current.shared[key]) ? 'same' : 'diff';
            const notes = [];
            if (key === 'ctSchema' && status === 'diff') removedOptions(current.shared.ctSchema, value).forEach((n) => notes.push(n));
            if (key === 'ctPromo' && value != null) {
                if (labelInfo.mapped.length) notes.push('Strike-Labels über den Namen zugeordnet: ' + labelInfo.mapped.join(', '));
                if (labelInfo.lost.length) notes.push('Strike-Labels nicht auf diesem Board: ' + labelInfo.lost.join(', '));
            }
            return { key, status, value, notes, chosen: status === 'diff' };
        });

        pending = { backup, parts };
    }

    function draw() {
        const exported = exportData();
        const json = JSON.stringify(exported, null, 2);
        const board = api.current().board;

        const importPanel = pending ? (() => {
            const when = pending.backup.exportedAt ? new Date(pending.backup.exportedAt).toLocaleString('de-AT') : '';
            const from = pending.backup.board && pending.backup.board.name;
            return html`<section class="panel"><div class="panel-head"><div><h3>Sicherung einspielen</h3><p>${from ? 'Von „' + from + '“' : 'Unbekanntes Board'}${when ? ', ' + when : ''}</p></div></div>
                <div class="panel-body stack">
                    ${pending.parts.map((part) => html`<label class="part">
                        <input type="checkbox" data-part="${part.key}"${part.chosen ? raw(' checked') : ''}${part.status !== 'diff' ? raw(' disabled') : ''}>
                        <span><strong>${NAMES[part.key]}</strong> ${part.status === 'same' ? CT.ui.html`<span class="tag ready">gleich wie jetzt</span>` : part.status === 'none' ? CT.ui.html`<span class="tag">nicht in der Datei</span>` : CT.ui.html`<span class="tag wait">abweichend</span>`}
                            ${part.notes.map((note) => html`<p>${note}</p>`)}</span>
                    </label>`)}
                    <div class="pick" style="display:flex;gap:8px">
                        <button type="button" class="btn btn-primary" data-apply>${icon('upload')}Ausgewählte übernehmen</button>
                        <button type="button" class="btn" data-discard>Verwerfen</button>
                    </div>
                </div></section>`;
        })() : html`<section class="panel"><div class="panel-head"><div><h3>Importieren</h3><p>Datei wählen oder Inhalt einfügen. Vor dem Übernehmen siehst du, was sich ändert.</p></div></div>
            <div class="panel-body stack">
                <label class="drop" data-drop>${icon('upload')}<span><strong>JSON-Datei wählen</strong> oder hierher ziehen</span><input type="file" accept=".json,application/json" data-file hidden></label>
                <label class="form-field"><span>…oder Inhalt einfügen</span><textarea class="textarea" data-paste placeholder='{ "format": "ct-fields-settings", … }'></textarea></label>
                <div><button type="button" class="btn" data-check>Prüfen</button></div>
                <p class="form-error" data-import-error hidden></p>
            </div></section>`;

        root.innerHTML = String(html`${api.head('Sicherung', 'Felder, Beförderungskriterien und Forumstext-Vorlage als Datei sichern oder auf dieses bzw. ein anderes Board übertragen. Kartenwerte sind nicht enthalten.')}
            <div class="split">
                <section class="panel"><div class="panel-head"><div><h3>Exportieren</h3><p>Gespeicherter Stand von „${board.name || 'diesem Board'}“ (${json.length} Zeichen).</p></div></div>
                    <div class="panel-body stack">
                        <div class="pick" style="display:flex;gap:8px"><button type="button" class="btn btn-primary" data-download>${icon('download')}Datei herunterladen</button><button type="button" class="btn" data-copy>${icon('copy')}Kopieren</button></div>
                        <textarea class="textarea" readonly data-export aria-label="Export">${json}</textarea>
                        ${api.dirty() ? html`<p class="hint">Hinweis: Ungespeicherte Änderungen in den anderen Tabs sind nicht enthalten.</p>` : ''}
                    </div></section>
                ${importPanel}
            </div>`);
    }

    function showError(text) {
        const el = root.querySelector('[data-import-error]');
        if (el) {
            el.textContent = text;
            el.hidden = false;
        } else {
            CT.ui.toast(text, { kind: 'error' });
        }
    }

    function check(text) {
        try {
            prepare(text);
            draw();
        } catch (error) {
            showError(error.message);
        }
    }

    function readFile(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => check(String(reader.result || ''));
        reader.onerror = () => showError('Datei konnte nicht gelesen werden.');
        reader.readAsText(file);
    }

    async function apply(button) {
        const chosen = pending.parts.filter((part) => part.chosen && part.status === 'diff');
        if (!chosen.length) return CT.ui.toast('Nichts ausgewählt.', { kind: 'info' });

        const ok = await CT.ui.confirm({
            kicker: 'Import', title: chosen.map((p) => NAMES[p.key]).join(', ') + ' übernehmen?',
            text: 'Die aktuellen Einstellungen dieses Boards werden ersetzt – für alle Mitglieder.' + (api.dirty() ? ' Ungespeicherte Änderungen in den anderen Tabs gehen verloren.' : ''),
            warnings: chosen.reduce((list, part) => list.concat(part.notes), []),
            yes: 'Übernehmen', kind: 'danger'
        });
        if (!ok) return;

        const update = {};
        chosen.forEach((part) => { update[part.key] = part.value; });

        // Größe nur mit den gewählten Teilen prüfen (früher: immer alle)
        const projected = Object.assign({}, api.current().shared, update);
        delete projected.ctConfig;
        const size = JSON.stringify(projected).length;
        if (size > LIMIT) return CT.ui.toast('Zu groß für den Board-Speicher (' + size + ' von ' + LIMIT + ' Zeichen).', { kind: 'error', duration: 8000 });

        await CT.ui.busy(button, 'Übernehme…', async () => {
            try {
                await api.t.set('board', 'shared', update);
                pending = null;
                CT.ui.toast('Sicherung übernommen');
                await api.reload();
            } catch (error) {
                CT.ui.toast(error.message || 'Import fehlgeschlagen', { kind: 'error', duration: 8000 });
            }
        });
    }

    function bind() {
        root.addEventListener('click', async (event) => {
            if (!root.querySelector('[data-export]')) return;   // anderer Tab
            const target = event.target;
            let el;
            if ((el = target.closest('[data-download]'))) {
                const board = api.current().board;
                const name = CT.text.slug(board.name || 'board') || 'board';
                CT.ui.download('ct-fields-' + name + '-' + CT.util.isoToday() + '.json', JSON.stringify(exportData(), null, 2));
                return CT.ui.toast('Sicherung heruntergeladen');
            }
            if (target.closest('[data-copy]')) {
                try {
                    await CT.ui.copyText(JSON.stringify(exportData(), null, 2));
                    CT.ui.toast('In die Zwischenablage kopiert');
                } catch (error) {
                    CT.ui.toast('Kopieren fehlgeschlagen – bitte im Feld markieren.', { kind: 'error' });
                }
                return;
            }
            if (target.closest('[data-check]')) return check(root.querySelector('[data-paste]').value);
            if (target.closest('[data-discard]')) { pending = null; return draw(); }
            if ((el = target.closest('[data-apply]'))) return apply(el);
        });
        root.addEventListener('change', (event) => {
            if (!root.querySelector('[data-export]')) return;
            if (event.target.matches('[data-file]')) readFile(event.target.files[0]);
            if (event.target.matches('[data-part]') && pending) {
                const part = pending.parts.find((p) => p.key === event.target.getAttribute('data-part'));
                if (part) part.chosen = event.target.checked;
            }
        });
        root.addEventListener('dragover', (event) => {
            const drop = event.target.closest('[data-drop]');
            if (drop) { event.preventDefault(); drop.classList.add('over'); }
        });
        root.addEventListener('dragleave', (event) => {
            const drop = event.target.closest('[data-drop]');
            if (drop) drop.classList.remove('over');
        });
        root.addEventListener('drop', (event) => {
            const drop = event.target.closest('[data-drop]');
            if (!drop) return;
            event.preventDefault();
            drop.classList.remove('over');
            readFile(event.dataTransfer.files[0]);
        });
    }

    CT.backup = {
        render(el, options) {
            api = options;
            if (root !== el) {
                root = el;
                bind();
            }
            draw();
        },
        // für Tests
        mapStrikeLabels, removedOptions, parse
    };
})();
