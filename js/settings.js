/*
 * CT Fields – Einstellungen
 *
 *   Felder             Kategorien, Typen, Farben, Optionen
 *   Beförderung        Allgemein (Checkliste, Strike-Labels) · Ränge · Fortbildungen
 *   Daten / Sicherung  Export + Import (js/backup.js)
 *
 * Gespeichert wird in board/shared: ctSchema + ctPromo (Kompaktformat,
 * zusammen mit ctForum max. 4096 Zeichen). Eine alte ctConfig wird
 * übernommen und beim Speichern entfernt.
 */
(function () {
    'use strict';

    const CT = window.CT;
    const util = CT.util;
    const { html, raw, icon } = CT.ui;
    const cfg = CT.config;
    const t = window.TrelloPowerUp.iframe({ appKey: cfg.trello.appKey, appName: cfg.trello.appName });

    const LIMIT = 4096;
    const SAVE_TIMEOUT = 8000;
    const SYSTEM_FIELDS = {
        rank: 'Rangleiter, Beförderung, Plausibilität', unit: 'Untereinheiten in „Allgemeines“', position: 'Plausibilität, Befördern',
        adjutant: 'Spalte „Adjutanten“', promotion: 'Wartezeit, Befördern', testUntil: 'Testzeiten', ctId: 'Doppelte IDs'
    };
    const TABS = [
        { id: 'fields', label: 'Felder', icon: 'fields' },
        { group: 'Beförderung' },
        { id: 'promo-general', label: 'Allgemein', icon: 'sliders' },
        { id: 'promo-ranks', label: 'Ränge', icon: 'ranks' },
        { id: 'promo-training', label: 'Fortbildungen', icon: 'list' },
        { group: 'Daten' },
        { id: 'backup', label: 'Sicherung', icon: 'download' }
    ];
    const TYPES = [['select', 'Auswahl'], ['text', 'Text'], ['date', 'Datum']];

    const $ = (id) => document.getElementById(id);
    const els = { tabs: $('tabs'), size: $('size'), notices: $('notices'), loading: $('loading'), view: $('view'), bar: $('bar'), barState: $('barState'), save: $('save'), defaults: $('defaults') };

    const state = {
        tab: 'fields',
        schema: null,
        promo: null,
        labels: [],
        board: {},
        shared: {},
        dirty: false,
        notices: [],
        errors: [],
        training: { status: 'idle', error: '', note: '' }
    };

    const createId = (prefix) => prefix + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const colorHex = CT.schema.colorHex;
    const rankField = () => CT.ladder.rankField(state.schema);


    // ==================================================================
    // LADEN
    // ==================================================================

    /* Alte ctConfig (frühere Version) -> Schema */
    function migrateLegacy(legacy) {
        if (!legacy || typeof legacy !== 'object') return null;
        if (![legacy.units, legacy.ranks, legacy.positions, legacy.adjutants].some(Array.isArray)) return null;
        const options = (items) => (Array.isArray(items) ? items : []).map((item) => ({
            id: item.id || createId('legacy-option'), label: item.label || item.name || item.id || 'Unbekannt', color: item.color || 'light-gray'
        }));
        const fixed = legacy.fixedColors || {};
        return {
            version: 2,
            fields: [
                { id: 'unit', label: 'Untereinheit', type: 'select', color: 'light-gray', options: options(legacy.units) },
                { id: 'rank', label: 'Rang', type: 'select', color: 'light-gray', options: options(legacy.ranks) },
                { id: 'position', label: 'Position', type: 'select', color: 'light-gray', options: options(legacy.positions) },
                { id: 'adjutant', label: 'Adjutant', type: 'select', color: 'light-gray', options: options(legacy.adjutants) },
                { id: 'promotion', label: 'Letzte Beförderung', type: 'date', color: fixed.promotion || 'red', options: [] },
                { id: 'testUntil', label: 'Testzeit', type: 'date', color: fixed.testUntil || 'yellow', options: [] },
                { id: 'ctId', label: 'ID', type: 'text', color: fixed.ctId || 'light-gray', options: [] }
            ]
        };
    }

    async function load() {
        els.loading.hidden = false;
        els.view.hidden = true;
        state.notices = [];

        try {
            const [shared, board] = await Promise.all([t.get('board', 'shared'), t.board('id', 'name', 'labels').catch(() => ({ labels: [] }))]);
            state.shared = shared || {};
            state.board = board || {};
            state.labels = (board && board.labels) || [];
            state.dirty = false;

            if (CT.schema.hasFields(state.shared.ctSchema)) {
                state.schema = CT.schema.decode(state.shared.ctSchema);
            } else {
                const migrated = migrateLegacy(state.shared.ctConfig);
                if (migrated) {
                    state.schema = migrated;
                    state.dirty = true;
                    state.notices.push({ kind: 'warn', text: 'Einstellungen aus der alten Version übernommen. Bitte prüfen und speichern.' });
                } else {
                    state.schema = CT.schema.defaults();
                    state.dirty = true;
                    state.notices.push({ kind: 'warn', text: 'Auf diesem Board ist noch nichts gespeichert. Die Standard-Felder sind geladen – zum Übernehmen speichern.' });
                }
            }

            state.promo = CT.promo.decode(state.shared.ctPromo, state.schema, state.labels);
            if (state.promo.isDefault) state.notices.push({ kind: '', text: 'Für die Beförderung gelten noch die Standard-Kriterien.' });
            if (!canWriteBoard()) state.notices.push({ kind: 'error', text: 'Du hast auf diesem Board keine Schreibrechte – Änderungen lassen sich nicht speichern.' });

            state.training = { status: 'idle', error: '', note: '' };
            els.loading.hidden = true;
            els.view.hidden = false;
            render();
        } catch (error) {
            console.error('CT Fields Einstellungen:', error);
            els.loading.hidden = true;
            els.notices.innerHTML = html`<div class="notice error">${icon('alert')}<p><strong>Einstellungen konnten nicht geladen werden:</strong> ${error.message || 'unbekannter Fehler'}</p><button type="button" class="btn btn-sm" data-reload>Erneut versuchen</button></div>`;
        }
    }

    function canWriteBoard() {
        try {
            const context = t.getContext() || {};
            return !context.permissions || context.permissions.board === 'write';
        } catch (error) {
            return true;
        }
    }


    // ==================================================================
    // ÄNDERUNGEN
    // ==================================================================

    function markDirty() {
        state.dirty = true;
        state.errors = [];
        renderBar();
        renderSize();
    }

    /* Kriterien an das (evtl. geänderte) Rang-Feld anpassen */
    function alignPromo() {
        state.promo = Object.assign(CT.promo.decode(CT.promo.encode(state.promo), state.schema, state.labels), { isDefault: state.promo.isDefault });
    }

    function encoded() {
        const schema = util.clone(state.schema);
        schema.fields.forEach((field) => {
            field.label = String(field.label || '').trim();
            if (field.type !== 'select') field.options = [];
            (field.options || []).forEach((option) => { option.label = String(option.label || '').trim(); });
        });
        alignPromo();
        return { ctSchema: CT.schema.encode(schema), ctPromo: CT.promo.encode(state.promo) };
    }

    function projectedSize(parts) {
        const projected = Object.assign({}, state.shared, parts || encoded());
        delete projected.ctConfig;
        return JSON.stringify(projected).length;
    }

    function validate() {
        const errors = [];
        const fields = state.schema.fields;
        if (!fields.length) errors.push({ text: 'Mindestens ein Feld wird gebraucht.', tab: 'fields' });

        const labels = {};
        fields.forEach((field, f) => {
            const label = String(field.label || '').trim().toLowerCase();
            if (!label) errors.push({ text: 'Ein Feld hat keinen Namen.', tab: 'fields', sel: '[data-f="' + f + '"][data-prop="label"]' });
            else if (labels[label]) errors.push({ text: 'Feldname „' + field.label + '“ kommt doppelt vor.', tab: 'fields', sel: '[data-f="' + f + '"][data-prop="label"]' });
            labels[label] = true;

            if (field.type === 'select') {
                const seen = {};
                (field.options || []).forEach((option, o) => {
                    const name = String(option.label || '').trim().toLowerCase();
                    const sel = '[data-f="' + f + '"][data-o="' + o + '"][data-prop="label"]';
                    if (!name) errors.push({ text: 'Eine Option in „' + field.label + '“ hat keinen Namen.', tab: 'fields', sel });
                    else if (seen[name]) errors.push({ text: 'Option „' + option.label + '“ kommt in „' + field.label + '“ doppelt vor.', tab: 'fields', sel });
                    seen[name] = true;
                });
            }
        });

        alignPromo();
        const promo = state.promo;
        if (CT.promo.needsChecklists(promo) && !String(promo.checklist || '').trim()) {
            errors.push({ text: 'Bitte den Namen der Fortbildungs-Checkliste eintragen.', tab: 'promo-general', sel: '[data-promo="checklist"]' });
        }
        const abbrs = {};
        promo.ranks.forEach((rank, r) => {
            const days = Number(rank.days);
            if (!Number.isInteger(days) || days < 0 || days > 3650) {
                errors.push({ text: 'Wartezeit für ' + rankName(rank.id) + ' muss zwischen 0 und 3650 Tagen liegen.', tab: 'promo-ranks', sel: '[data-r="' + r + '"][data-prop="days"]' });
            }
            CT.promo.splitAbbr(rank.abbr).forEach((abbr) => {
                if (abbrs[abbr]) errors.push({ text: 'Kürzel „' + abbr + '“ ist doppelt (' + abbrs[abbr] + ', ' + rankName(rank.id) + ').', tab: 'promo-ranks', sel: '[data-r="' + r + '"][data-prop="abbr"]' });
                abbrs[abbr] = rankName(rank.id);
            });
        });

        return errors;
    }

    const withTimeout = (promise, ms) => Promise.race([promise, new Promise((resolve, reject) =>
        setTimeout(() => reject(new Error('Trello antwortet nicht (Zeitüberschreitung). Bitte erneut versuchen.')), ms))]);

    async function save() {
        if (!canWriteBoard()) return CT.ui.toast('Keine Schreibrechte auf diesem Board.', { kind: 'error' });

        state.errors = validate();
        if (state.errors.length) {
            const first = state.errors[0];
            if (first.tab !== state.tab) setTab(first.tab);
            else render();
            const el = first.sel && els.view.querySelector(first.sel);
            if (el) { el.focus(); el.scrollIntoView({ block: 'center' }); }
            return CT.ui.toast(first.text, { kind: 'error' });
        }

        const parts = encoded();
        const size = projectedSize(parts);
        if (size > LIMIT) {
            return CT.ui.toast('Zu groß für den Board-Speicher (' + size + ' von ' + LIMIT + ' Zeichen). Bitte Optionen oder Fortbildungen kürzen.', { kind: 'error', duration: 8000 });
        }

        await CT.ui.busy(els.save, 'Speichere…', async () => {
            try {
                await withTimeout(t.set('board', 'shared', parts), SAVE_TIMEOUT);
                if (state.shared.ctConfig !== undefined) await withTimeout(t.remove('board', 'shared', 'ctConfig'), SAVE_TIMEOUT);

                const back = (await t.get('board', 'shared')) || {};
                if (JSON.stringify(back.ctSchema) !== JSON.stringify(parts.ctSchema) || JSON.stringify(back.ctPromo) !== JSON.stringify(parts.ctPromo)) {
                    throw new Error('Trello hat die Einstellungen nicht vollständig übernommen.');
                }

                state.shared = back;
                state.schema = CT.schema.decode(back.ctSchema);
                state.promo = CT.promo.decode(back.ctPromo, state.schema, state.labels);
                state.dirty = false;
                state.notices = state.notices.filter((n) => n.kind === 'error');
                render();
                CT.ui.toast('Einstellungen gespeichert');
            } catch (error) {
                console.error('CT Fields Speichern:', error);
                state.errors = [{ text: error.message || 'Speichern fehlgeschlagen' }];
                renderBar();
                CT.ui.toast(error.message || 'Speichern fehlgeschlagen', { kind: 'error', duration: 8000 });
            }
        });
    }

    async function restoreDefaults() {
        const promoTab = state.tab.startsWith('promo');
        const ok = await CT.ui.confirm({
            title: promoTab ? 'Standard-Kriterien wiederherstellen?' : 'Standard-Felder wiederherstellen?',
            text: promoTab
                ? 'Wartezeiten, Kürzel, Strike-Labels und die Fortbildungsmatrix werden zurückgesetzt. Erst „Speichern“ übernimmt das.'
                : 'Alle Felder und Optionen werden durch die Standardwerte ersetzt. Kartenwerte zu gelöschten Optionen bleiben als Altwert erhalten. Erst „Speichern“ übernimmt das.',
            yes: 'Zurücksetzen', kind: 'danger'
        });
        if (!ok) return;
        if (promoTab) {
            state.promo = CT.promo.defaults(state.schema, state.labels);
        } else {
            state.schema = CT.schema.defaults();
            alignPromo();
        }
        markDirty();
        render();
    }


    // ==================================================================
    // RENDER
    // ==================================================================

    function setTab(tab) {
        if (state.tab === 'fields' && tab !== 'fields') alignPromo();
        state.tab = tab;
        CT.ui.store.set('ctSettingsTab', tab);
        render();
        window.scrollTo(0, 0);
        if (tab === 'promo-training' && state.training.status === 'idle') loadTrainings();
    }

    function render() {
        renderTabs();
        renderNotices();
        const views = { fields: renderFields, 'promo-general': renderGeneral, 'promo-ranks': renderRanks, 'promo-training': renderTraining, backup: renderBackup };
        const out = (views[state.tab] || renderFields)();
        if (out !== undefined) els.view.innerHTML = String(out);
        markInvalid();
        renderBar();
        renderSize();
    }

    function renderTabs() {
        const counts = {
            fields: state.schema.fields.length,
            'promo-ranks': state.promo.ranks.filter((r) => r.on).length,
            'promo-training': state.promo.items.length
        };
        els.tabs.innerHTML = html`${TABS.map((tab) => tab.group
            ? html`<div class="group kicker">${tab.group}</div>`
            : html`<button type="button" class="tab" role="tab" data-tab="${tab.id}" aria-selected="${state.tab === tab.id ? 'true' : 'false'}">${icon(tab.icon)}<span class="label">${tab.label}</span>${counts[tab.id] ? html`<span class="n">${counts[tab.id]}</span>` : ''}</button>`)}`;
    }

    function renderNotices() {
        els.notices.innerHTML = html`${state.notices.map((n) => html`<div class="notice ${n.kind}">${icon(n.kind ? 'alert' : 'info')}<p>${n.text}</p></div>`)}`;
    }

    function renderBar() {
        els.bar.hidden = state.tab === 'backup';
        const error = state.errors[0];
        els.barState.className = 'state' + (error ? ' err' : state.dirty ? ' dirty' : '');
        els.barState.innerHTML = html`${icon(error ? 'alert' : state.dirty ? 'dot' : 'checkCircle')}<span>${error ? error.text + (state.errors.length > 1 ? ' (+' + (state.errors.length - 1) + ' weitere)' : '') : state.dirty ? 'Ungespeicherte Änderungen' : 'Alles gespeichert'}</span>`;
        els.defaults.textContent = state.tab.startsWith('promo') ? 'Standard-Kriterien' : 'Standard-Felder';
        els.save.disabled = !canWriteBoard();
        els.save.innerHTML = html`Speichern <kbd>Strg S</kbd>`;
    }

    function renderSize() {
        let size = 0;
        try { size = projectedSize(); } catch (error) { /* während der Eingabe */ }
        const pct = Math.round(size / LIMIT * 100);
        const color = pct > 100 ? 'var(--block)' : pct > 85 ? 'var(--wait)' : 'var(--ready)';
        els.size.innerHTML = html`<span class="num">${size} / ${LIMIT} Zeichen (${pct} %)</span><div class="meter" style="--c:${color}"><span style="width:${Math.min(100, pct)}%"></span></div>`;
    }

    function markInvalid() {
        state.errors.forEach((error) => {
            const el = error.sel && els.view.querySelector(error.sel);
            if (el) el.setAttribute('aria-invalid', 'true');
        });
    }

    const head = (title, sub) => html`<div class="view-head"><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div>`;

    function swatches(current, attrs) {
        return html`<span class="swatches" role="radiogroup" aria-label="Farbe">${CT.schema.colors().map((color) =>
            html`<button type="button" ${raw(attrs)} data-color="${color.value}" style="--c:${color.hex}" title="${color.label}" aria-label="${color.label}" aria-pressed="${current === color.value ? 'true' : 'false'}"></button>`)}</span>`;
    }


    // ---------- Felder ----------

    function renderFields() {
        const fields = state.schema.fields;
        return html`${head('Felder', 'Kategorien auf der Kartenrückseite. Reihenfolge = Anzeige. Felder mit fester Bedeutung sind markiert – ihre ID bleibt beim Umbenennen erhalten.')}
            <div class="stack">${fields.map((field, f) => {
                const system = SYSTEM_FIELDS[field.id];
                const optionsColor = field.type === 'select' ? (field.options[0] ? field.options[0].color : field.color) : field.color;
                return html`<div class="field-card" data-card-f="${f}">
                    <div class="field-head">
                        <span class="preview" style="--c:${colorHex(optionsColor)}"></span>
                        <input class="input" type="text" value="${field.label}" data-f="${f}" data-prop="label" aria-label="Feldname" placeholder="Feldname">
                        <select class="select" data-f="${f}" data-prop="type" aria-label="Typ">${TYPES.map(([value, label]) => html`<option value="${value}"${field.type === value ? raw(' selected') : ''}>${label}</option>`)}</select>
                        <span>${system ? html`<span class="tag info sys" title="${'Feste Bedeutung: ' + system}">System</span>` : ''}</span>
                        <span class="field-tools">
                            <button type="button" class="icon-btn" data-move-f="${f}" data-dir="-1" aria-label="Nach oben"${f === 0 ? raw(' disabled') : ''}>${icon('arrowUp')}</button>
                            <button type="button" class="icon-btn" data-move-f="${f}" data-dir="1" aria-label="Nach unten"${f === fields.length - 1 ? raw(' disabled') : ''}>${icon('arrowDown')}</button>
                            <button type="button" class="icon-btn" data-remove-f="${f}" aria-label="Feld löschen">${icon('trash')}</button>
                        </span>
                    </div>
                    <div class="field-meta">
                        ${field.type !== 'select' ? html`<span class="form-label">Farbe</span>${swatches(field.color, 'data-f="' + f + '"')}` : html`<span class="form-label">Ersatzfarbe</span>${swatches(field.color, 'data-f="' + f + '"')}`}
                        <label class="switch"><input type="checkbox" data-f="${f}" data-prop="hideBadge"${field.hideBadge ? raw(' checked') : ''}><span class="track"></span><span class="form-help">Kein Badge auf der Karte</span></label>
                        <span class="faint" style="font-size:12px">ID: <code>${field.id}</code></span>
                    </div>
                    ${field.type === 'select' ? html`<div class="options">
                        ${field.options.map((option, o) => html`<div class="option-row">
                            <span class="dot" style="--c:${colorHex(option.color)}"></span>
                            <input class="input input-sm" type="text" value="${option.label}" data-f="${f}" data-o="${o}" data-prop="label" aria-label="Option" placeholder="Option">
                            ${swatches(option.color, 'data-f="' + f + '" data-o="' + o + '"')}
                            <span class="field-tools">
                                <button type="button" class="icon-btn sm" data-move-o="${o}" data-f="${f}" data-dir="-1" aria-label="Nach oben"${o === 0 ? raw(' disabled') : ''}>${icon('arrowUp')}</button>
                                <button type="button" class="icon-btn sm" data-move-o="${o}" data-f="${f}" data-dir="1" aria-label="Nach unten"${o === field.options.length - 1 ? raw(' disabled') : ''}>${icon('arrowDown')}</button>
                                <button type="button" class="icon-btn sm" data-remove-o="${o}" data-f="${f}" aria-label="Option löschen">${icon('x')}</button>
                            </span>
                        </div>`)}
                        <div><button type="button" class="btn btn-sm btn-ghost" data-add-o="${f}">${icon('plus')}Option hinzufügen</button></div>
                    </div>` : ''}
                </div>`;
            })}
            <div><button type="button" class="btn" data-add-f>${icon('plus')}Feld hinzufügen</button></div></div>`;
    }


    // ---------- Beförderung: Allgemein ----------

    const rankName = (id) => { const option = (rankField() ? rankField().options : []).find((o) => o.id === id); return option ? option.label : id; };

    function renderGeneral() {
        const promo = state.promo;
        return html`${head('Beförderung – Allgemein', 'Gilt für die Auswertung im CT Overview und die Statuszeile auf den Karten.')}
            <section class="panel"><div class="panel-head"><div><h3>Fortbildungen</h3><p>Name der Checkliste auf den Karten. Punkte mit „(ab SGT)“ zählen erst ab diesem Rang.</p></div></div>
                <div class="panel-body"><label class="form-field" style="max-width:360px"><span>Checkliste</span><input class="input" type="text" value="${promo.checklist}" data-promo="checklist"></label></div></section>
            <section class="panel"><div class="panel-head"><div><h3>Strike-Labels</h3><p>Diese Labels blockieren die Beförderung (bei „Kein Strike“) und werden beim Strike vergeben. Labels mit „Strike“ im Namen zählen immer.</p></div></div>
                <div class="panel-body">${state.labels.length ? html`<div class="labels">${state.labels.map((label) => html`<label class="label-pick">
                    <input type="checkbox" data-strike-label="${label.id}"${promo.strikeLabels.includes(label.id) ? raw(' checked') : ''}>
                    <span class="swatch" style="--c:${colorHex(label.color) || 'var(--neutral)'}"></span><span>${label.name || '(ohne Namen)'}</span></label>`)}</div>`
                    : html`<p class="muted">Auf dem Board gibt es keine Labels.</p>`}</div></section>`;
    }


    // ---------- Beförderung: Ränge ----------

    function renderRanks() {
        alignPromo();
        const ranks = state.promo.ranks;
        const check = (r, prop, value, disabled) => html`<td class="c"><input type="checkbox" data-r="${r}" data-prop="${prop}"${value ? raw(' checked') : ''}${disabled ? raw(' disabled') : ''} aria-label="${prop}"></td>`;

        return html`${head('Beförderung – Ränge', 'Kriterien für den Schritt vom jeweiligen Rang zum nächsten. Kürzel (z. B. SGT) werden für „(ab …)“ in Checklisten und im Forumstext genutzt; mehrere mit Komma.')}
            ${state.promo.isDefault ? html`<div class="notice" style="margin-bottom:14px">${icon('info')}<p>Noch nicht gespeichert – es gelten die Standardwerte.</p></div>` : ''}
            <section class="panel"><div class="table-wrap"><table>
                <thead><tr><th>Rang</th><th class="c">Prüfen</th><th>Kürzel</th><th>Wartezeit</th><th class="c">Kein Strike</th><th class="c">Fortbildungen</th><th class="c">Keine Plausi-Fehler</th><th class="c">Pflichtfelder</th></tr></thead>
                <tbody>${ranks.map((rank, r) => {
                    const last = r === ranks.length - 1;
                    const option = rankField().options[r];
                    const off = last || !rank.on;
                    return html`<tr class="${off ? 'off' : ''}">
                        <td><span class="rank-name"><span class="swatch" style="--c:${colorHex(option.color)}"></span>${option.label}</span>${last ? html`<span class="cell-sub faint" style="font-size:12px">höchster Rang</span>` : ''}</td>
                        <td class="c"><label class="switch"><input type="checkbox" data-r="${r}" data-prop="on"${rank.on && !last ? raw(' checked') : ''}${last ? raw(' disabled') : ''} aria-label="Beförderung prüfen"><span class="track"></span></label></td>
                        <td><input class="input input-sm input-abbr" type="text" value="${rank.abbr}" data-r="${r}" data-prop="abbr" aria-label="Kürzel"></td>
                        <td><input class="input input-sm input-num" type="number" min="0" max="3650" value="${rank.days}" data-r="${r}" data-prop="days" aria-label="Wartezeit in Tagen"${off ? raw(' disabled') : ''}> <span class="faint">Tage</span></td>
                        ${check(r, 'strike', rank.strike, off)}${check(r, 'training', rank.training, off)}${check(r, 'plaus', rank.plaus, off)}${check(r, 'complete', rank.complete, off)}
                    </tr>`;
                })}</tbody>
            </table></div></section>`;
    }


    // ---------- Beförderung: Fortbildungen ----------

    async function loadTrainings() {
        state.training = { status: 'loading', error: '', note: '' };
        if (state.tab === 'promo-training') render();

        if (!CT.rest.hasKey()) {
            state.training.status = 'no-key';
        } else {
            try {
                const info = await CT.rest.tokenInfo(t);
                if (!info.token) {
                    state.training.status = 'unauthorized';
                } else {
                    const lists = await CT.rest.boardChecklists(t, info.token);
                    syncItems(CT.promo.collectItems(lists, state.promo.checklist));
                    state.training.status = 'ok';
                }
            } catch (error) {
                if (error.status === 401 || error.status === 403) {
                    await CT.rest.clearToken(t);
                    state.training.status = 'unauthorized';
                } else {
                    state.training.status = 'error';
                    state.training.error = error.message || String(error);
                }
            }
        }
        if (state.tab === 'promo-training') render();
    }

    /* Punkte der Checklisten übernehmen: bekannte bleiben, neue kommen dazu (Pflicht laut „(ab …)“), fehlende fallen weg */
    function syncItems(found) {
        const key = CT.promo.normalizeItemName;
        const promo = state.promo;
        const old = promo.items || [];
        const keep = old.filter((name) => found.some((f) => key(f) === key(name)));
        const added = found.filter((f) => !old.some((name) => key(name) === key(f)));
        const removed = old.filter((name) => !keep.includes(name));
        const abbrIndex = CT.promo.abbrIndex(promo);

        promo.items = keep.concat(added);
        promo.ranks.forEach((rank, index) => {
            if (!Array.isArray(rank.req)) {
                rank.req = promo.items.filter((name) => CT.promo.autoRequired(name, index, abbrIndex));
            } else {
                rank.req = rank.req.filter((name) => keep.some((k) => key(k) === key(name)))
                    .concat(added.filter((name) => CT.promo.autoRequired(name, index, abbrIndex)));
            }
        });

        if (added.length || removed.length) {
            state.training.note = [added.length ? plural(added.length, 'neue Fortbildung', 'neue Fortbildungen') + ' übernommen' : '', removed.length ? plural(removed.length, 'nicht mehr vorhandene entfernt', 'nicht mehr vorhandene entfernt') : ''].filter(Boolean).join(', ') + '.';
            markDirty();
        }
    }

    const plural = util.plural;

    function renderTraining() {
        alignPromo();
        const promo = state.promo;
        const status = state.training.status;
        const intro = head('Beförderung – Fortbildungen', 'Welche Punkte der Checkliste „' + promo.checklist + '“ für welchen Schritt Pflicht sind. Die Liste kommt aus allen offenen Karten des Boards.');

        if (status === 'idle' || status === 'loading') return html`${intro}<section class="panel"><div class="empty"><span class="spinner"></span><span>Lade Checklisten vom Board…</span></div></section>`;
        if (status === 'unauthorized') return html`${intro}<div class="notice warn">${icon('key')}<p><strong>Trello-Zugriff fehlt.</strong> Zum Lesen der Checklisten braucht CT Fields einmalig deine Erlaubnis.</p><button type="button" class="btn btn-sm" data-authorize>Zugriff erlauben</button></div>`;
        if (status === 'no-key') return html`${intro}<div class="notice warn">${icon('alert')}<p><strong>Kein Trello API-Key eingetragen</strong> (config.js → trello.appKey).</p></div>`;
        if (status === 'error') return html`${intro}<div class="notice error">${icon('alert')}<p><strong>Checklisten konnten nicht geladen werden:</strong> ${state.training.error}</p><button type="button" class="btn btn-sm" data-retry>Erneut versuchen</button></div>`;
        if (!promo.items.length) return html`${intro}<section class="panel">${CT.ui.raw('')}<div class="empty">${icon('list')}<strong>Keine Fortbildungen gefunden</strong><span>Keine Karte hat eine Checkliste „${promo.checklist}“ mit Punkten.</span><button type="button" class="btn btn-sm" data-retry>Neu laden</button></div></section>`;

        const options = rankField().options;
        const steps = promo.ranks.map((rank, index) => ({ rank, index })).filter(({ rank, index }) => rank.on && rank.training && index < options.length - 1);
        const abbrIndex = CT.promo.abbrIndex(promo);
        const short = (id) => { const r = promo.ranks.find((x) => x.id === id); return (r && CT.promo.splitAbbr(r.abbr)[0]) || rankName(id); };

        return html`${intro}
            ${state.training.note ? html`<div class="notice ok" style="margin-bottom:14px">${icon('checkCircle')}<p>${state.training.note}</p></div>` : ''}
            <div class="toolbar" style="display:flex;gap:8px;margin-bottom:12px">
                <button type="button" class="btn btn-sm" data-retry>${icon('refresh')}Neu einlesen</button>
                <button type="button" class="btn btn-sm btn-ghost" data-reset-matrix>Auf „(ab …)“-Regel zurücksetzen</button>
            </div>
            ${steps.length ? html`<section class="panel"><div class="table-wrap"><table class="matrix">
                <thead><tr><th>Fortbildung</th>${steps.map(({ rank, index }) => html`<th class="step">${short(rank.id)} → ${short(options[index + 1].id)}
                    <small><button type="button" class="link-btn" data-col="${index}" data-val="1">alle</button><button type="button" class="link-btn" data-col="${index}" data-val="0">keine</button></small></th>`)}<th></th></tr></thead>
                <tbody>${promo.items.map((name, i) => {
                    const tag = CT.promo.parseRankTag(name, abbrIndex);
                    return html`<tr draggable="true" data-item="${i}">
                        <td class="item"><span class="item-name">${icon('grip')}<span>${name}</span>${tag ? html`<span class="tag ${tag.index === -1 ? 'wait' : ''}" title="${tag.index === -1 ? 'Unbekanntes Kürzel' : ''}">ab ${tag.abbr}</span>` : ''}</span></td>
                        ${steps.map(({ rank, index }) => html`<td class="c"><input type="checkbox" data-cell="${index}" data-name="${name}"${(rank.req || []).some((n) => CT.promo.normalizeItemName(n) === CT.promo.normalizeItemName(name)) ? raw(' checked') : ''} aria-label="${name}: Pflicht für ${short(rank.id)}"></td>`)}
                        <td><span class="field-tools"><button type="button" class="icon-btn sm" data-move-i="${i}" data-dir="-1" aria-label="Nach oben"${i === 0 ? raw(' disabled') : ''}>${icon('arrowUp')}</button><button type="button" class="icon-btn sm" data-move-i="${i}" data-dir="1" aria-label="Nach unten"${i === promo.items.length - 1 ? raw(' disabled') : ''}>${icon('arrowDown')}</button></span></td>
                    </tr>`;
                })}</tbody>
            </table></div></section>` : html`<div class="notice">${icon('info')}<p>Bei keinem Rang ist „Fortbildungen“ als Kriterium aktiv (Tab „Ränge“).</p></div>`}`;
    }


    // ---------- Sicherung ----------

    function renderBackup() {
        CT.backup.render(els.view, {
            t,
            head,
            current: () => ({ shared: state.shared, board: state.board, labels: state.labels }),
            dirty: () => state.dirty,
            reload: async () => { await load(); setTab('backup'); }
        });
        return undefined;
    }


    // ==================================================================
    // EREIGNISSE
    // ==================================================================

    els.tabs.addEventListener('click', (event) => {
        const tab = event.target.closest('[data-tab]');
        if (tab) setTab(tab.getAttribute('data-tab'));
    });

    const reloadChecklist = CT.ui.debounce(() => {
        state.training.status = 'idle';
        if (state.tab === 'promo-training') loadTrainings();
    }, 600);

    els.view.addEventListener('input', (event) => {
        const el = event.target;
        const f = el.getAttribute('data-f');
        const r = el.getAttribute('data-r');
        const prop = el.getAttribute('data-prop');
        el.removeAttribute('aria-invalid');

        if (f !== null && prop === 'label') {
            const field = state.schema.fields[+f];
            const o = el.getAttribute('data-o');
            if (o !== null) field.options[+o].label = el.value;
            else field.label = el.value;
            markDirty();
        } else if (r !== null && (prop === 'abbr' || prop === 'days')) {
            state.promo.ranks[+r][prop] = prop === 'days' ? (el.value === '' ? '' : Number(el.value)) : el.value;
            markDirty();
        } else if (el.matches('[data-promo="checklist"]')) {
            state.promo.checklist = el.value;
            markDirty();
            reloadChecklist();
        }
    });

    els.view.addEventListener('change', (event) => {
        const el = event.target;
        const f = el.getAttribute('data-f');
        const r = el.getAttribute('data-r');
        const prop = el.getAttribute('data-prop');

        if (f !== null && prop === 'type') {
            const field = state.schema.fields[+f];
            field.type = el.value;
            if (field.type === 'select' && !field.options.length) field.options.push({ id: createId('option'), label: '', color: 'light-gray' });
            markDirty();
            return render();
        }
        if (f !== null && prop === 'hideBadge') {
            state.schema.fields[+f].hideBadge = el.checked;
            return markDirty();
        }
        if (r !== null && ['on', 'strike', 'training', 'plaus', 'complete'].includes(prop)) {
            state.promo.ranks[+r][prop] = el.checked;
            markDirty();
            return render();
        }
        if (el.matches('[data-strike-label]')) {
            const id = el.getAttribute('data-strike-label');
            state.promo.strikeLabels = state.promo.strikeLabels.filter((x) => x !== id).concat(el.checked ? [id] : []);
            return markDirty();
        }
        if (el.matches('[data-cell]')) {
            const rank = state.promo.ranks[+el.getAttribute('data-cell')];
            const name = el.getAttribute('data-name');
            const key = CT.promo.normalizeItemName;
            rank.req = (rank.req || []).filter((n) => key(n) !== key(name)).concat(el.checked ? [name] : []);
            return markDirty();
        }
    });

    function move(list, index, dir) {
        const target = index + dir;
        if (target < 0 || target >= list.length) return false;
        list.splice(target, 0, list.splice(index, 1)[0]);
        return true;
    }

    els.view.addEventListener('click', async (event) => {
        const target = event.target;
        let el;

        if ((el = target.closest('[data-color]'))) {
            const field = state.schema.fields[+el.getAttribute('data-f')];
            const o = el.getAttribute('data-o');
            if (o !== null) field.options[+o].color = el.getAttribute('data-color');
            else field.color = el.getAttribute('data-color');
            markDirty();
            return render();
        }
        if (target.closest('[data-add-f]')) {
            state.schema.fields.push({ id: createId('field'), label: '', type: 'text', color: 'light-gray', options: [] });
            markDirty();
            render();
            const inputs = els.view.querySelectorAll('[data-prop="label"]:not([data-o])');
            if (inputs.length) inputs[inputs.length - 1].focus();
            return;
        }
        if ((el = target.closest('[data-move-f]'))) {
            const index = +el.getAttribute('data-move-f');
            if (move(state.schema.fields, index, +el.getAttribute('data-dir'))) { markDirty(); render(); }
            return;
        }
        if ((el = target.closest('[data-remove-f]'))) {
            const field = state.schema.fields[+el.getAttribute('data-remove-f')];
            const system = SYSTEM_FIELDS[field.id];
            const ok = await CT.ui.confirm({
                title: 'Feld „' + (field.label || 'ohne Namen') + '“ löschen?',
                text: system
                    ? 'Achtung: Dieses Feld hat eine feste Bedeutung (' + system + '). Ohne es funktionieren diese Teile nicht mehr. Die Werte auf den Karten bleiben gespeichert.'
                    : 'Die Werte auf den Karten bleiben gespeichert, werden aber nicht mehr angezeigt.',
                yes: 'Löschen', kind: 'danger'
            });
            if (ok) { state.schema.fields.splice(state.schema.fields.indexOf(field), 1); markDirty(); render(); }
            return;
        }
        if ((el = target.closest('[data-add-o]'))) {
            const f = +el.getAttribute('data-add-o');
            state.schema.fields[f].options.push({ id: createId('option'), label: '', color: 'light-gray' });
            markDirty();
            render();
            const inputs = els.view.querySelectorAll('[data-f="' + f + '"][data-o][data-prop="label"]');
            if (inputs.length) inputs[inputs.length - 1].focus();
            return;
        }
        if ((el = target.closest('[data-move-o]'))) {
            const field = state.schema.fields[+el.getAttribute('data-f')];
            if (move(field.options, +el.getAttribute('data-move-o'), +el.getAttribute('data-dir'))) { markDirty(); render(); }
            return;
        }
        if ((el = target.closest('[data-remove-o]'))) {
            const field = state.schema.fields[+el.getAttribute('data-f')];
            const option = field.options[+el.getAttribute('data-remove-o')];
            const ok = !option.label || await CT.ui.confirm({ title: 'Option „' + option.label + '“ löschen?', text: 'Karten mit diesem Wert zeigen ihn danach als „(Altwert)“.', yes: 'Löschen', kind: 'danger' });
            if (ok) { field.options.splice(field.options.indexOf(option), 1); markDirty(); render(); }
            return;
        }
        if ((el = target.closest('[data-col]'))) {
            const rank = state.promo.ranks[+el.getAttribute('data-col')];
            rank.req = el.getAttribute('data-val') === '1' ? state.promo.items.slice() : [];
            markDirty();
            return render();
        }
        if ((el = target.closest('[data-move-i]'))) {
            if (move(state.promo.items, +el.getAttribute('data-move-i'), +el.getAttribute('data-dir'))) { markDirty(); render(); }
            return;
        }
        if (target.closest('[data-reset-matrix]')) {
            const ok = await CT.ui.confirm({ title: 'Matrix zurücksetzen?', text: 'Pflicht wird wieder aus „(ab …)“ in den Punkten abgeleitet. Erst „Speichern“ übernimmt das.', yes: 'Zurücksetzen' });
            if (!ok) return;
            const abbrIndex = CT.promo.abbrIndex(state.promo);
            state.promo.ranks.forEach((rank, index) => { rank.req = state.promo.items.filter((name) => CT.promo.autoRequired(name, index, abbrIndex)); });
            markDirty();
            return render();
        }
        if (target.closest('[data-retry]')) return loadTrainings();
        if ((el = target.closest('[data-authorize]'))) {
            await CT.ui.busy(el, 'Warte auf Trello…', async () => {
                try {
                    await CT.rest.authorize(t);
                    loadTrainings();
                } catch (error) {
                    CT.ui.toast(error.message || 'Zugriff nicht erteilt', { kind: 'error', duration: 8000 });
                }
            });
        }
    });

    // Fortbildungen per Drag & Drop sortieren
    let dragIndex = null;
    els.view.addEventListener('dragstart', (event) => {
        const row = event.target.closest('tr[data-item]');
        if (!row) return;
        dragIndex = +row.getAttribute('data-item');
        row.classList.add('dragging');
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', String(dragIndex));
    });
    els.view.addEventListener('dragover', (event) => {
        const row = event.target.closest('tr[data-item]');
        if (dragIndex === null || !row) return;
        event.preventDefault();
        els.view.querySelectorAll('.drop-before').forEach((r) => r.classList.remove('drop-before'));
        row.classList.add('drop-before');
    });
    els.view.addEventListener('drop', (event) => {
        const row = event.target.closest('tr[data-item]');
        if (dragIndex === null || !row) return;
        event.preventDefault();
        let to = +row.getAttribute('data-item');
        const items = state.promo.items;
        const [moved] = items.splice(dragIndex, 1);
        if (to > dragIndex) to--;
        items.splice(to, 0, moved);
        dragIndex = null;
        markDirty();
        render();
    });
    els.view.addEventListener('dragend', () => {
        dragIndex = null;
        els.view.querySelectorAll('.dragging, .drop-before').forEach((r) => r.classList.remove('dragging', 'drop-before'));
    });

    els.save.addEventListener('click', save);
    els.defaults.addEventListener('click', restoreDefaults);
    els.notices.addEventListener('click', (event) => { if (event.target.closest('[data-reload]')) load(); });

    document.addEventListener('keydown', (event) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
            event.preventDefault();
            if (state.tab !== 'backup' && !els.save.disabled) save();
        }
    });

    window.addEventListener('beforeunload', (event) => {
        if (state.dirty) {
            event.preventDefault();
            event.returnValue = '';
        }
    });


    // ==================================================================
    // START
    // ==================================================================

    CT.ui.theme(t);
    $('brandMark').innerHTML = String(icon('settings'));
    const savedTab = CT.ui.store.get('ctSettingsTab', 'fields');
    state.tab = TABS.some((tab) => tab.id === savedTab) ? savedTab : 'fields';
    load().then(() => { if (state.tab === 'promo-training') loadTrainings(); });
})();
