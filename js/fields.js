/*
 * CT Fields – Kartenrückseite
 *
 * Felder anzeigen und automatisch speichern. Darunter eine Statuszeile:
 * Plausibilität, fehlende Pflichtfelder, Beförderung, Testzeit, Strike.
 *
 * Speichern liest die Kartendaten vorher neu und ändert nur das eine Feld –
 * so überschreibt niemand die Änderung eines anderen.
 */
(function () {
    'use strict';

    const CT = window.CT;
    const util = CT.util;
    const { html, icon } = CT.ui;
    const t = window.TrelloPowerUp.iframe({ appKey: CT.config.trello.appKey, appName: CT.config.trello.appName });

    const els = {
        grid: document.getElementById('grid'),
        slot: document.getElementById('slot'),
        statusRow: document.getElementById('statusRow'),
        foot: document.getElementById('foot')
    };

    const state = {
        schema: null,
        promo: null,
        values: {},
        card: null,
        listKey: '',
        canWrite: false,
        loaded: false,
        pendingRender: false
    };

    let footTimer = null;

    const idleText = () => (state.canWrite ? 'Änderungen werden automatisch gespeichert.' : 'Nur-Lese-Ansicht');

    function setFoot(text, kind, resetAfter) {
        clearTimeout(footTimer);
        els.foot.className = 'foot' + (kind ? ' ' + kind : '');
        els.foot.innerHTML = html`${icon(kind === 'ok' ? 'check' : kind === 'err' ? 'alert' : state.canWrite ? 'clock' : 'info')}<span>${text}</span>`;
        if (resetAfter) footTimer = setTimeout(() => setFoot(idleText()), resetAfter);
    }

    const size = () => t.sizeTo('#ctFields').catch(() => {});


    // ==================================================================
    // FELDER
    // ==================================================================

    function paint(control, field) {
        const value = control.value;
        control.classList.toggle('set', !!value);
        control.style.setProperty('--c', CT.schema.colorHex(value ? (field.type === 'select' ? CT.schema.valueColor(field, value) : field.color) : 'light-gray'));
    }

    function fieldHtml(field) {
        const stored = state.values[field.id] || '';
        const id = 'f-' + field.id;
        const disabled = state.canWrite ? '' : CT.ui.raw(' disabled');

        if (field.type === 'select') {
            const current = CT.schema.normalizeValue(field, stored);
            const known = (field.options || []).some((option) => option.id === current);
            return html`<div class="f" data-field="${field.id}">
                <label for="${id}" title="${field.label}">${field.label}</label>
                <select class="fc" id="${id}"${disabled}>
                    <option value="">– Keine Auswahl –</option>
                    ${(field.options || []).map((option) => html`<option value="${option.id}"${option.id === current ? CT.ui.raw(' selected') : ''}>${option.label}</option>`)}
                    ${current && !known ? html`<option value="${current}" selected>${current} (Altwert)</option>` : ''}
                </select>
            </div>`;
        }

        return html`<div class="f" data-field="${field.id}">
            <label for="${id}" title="${field.label}">${field.label}</label>
            <input class="fc" id="${id}" type="${field.type === 'date' ? 'date' : 'text'}" value="${stored}" autocomplete="off"${disabled}>
        </div>`;
    }

    function renderFields() {
        els.grid.classList.remove('loading-grid');
        els.grid.innerHTML = html`${state.schema.fields.map(fieldHtml)}`;
        state.schema.fields.forEach((field) => {
            const control = document.getElementById('f-' + field.id);
            if (control) paint(control, field);
        });
    }

    function fieldOf(control) {
        const wrap = control.closest('[data-field]');
        return wrap ? CT.schema.field(state.schema, wrap.getAttribute('data-field')) : null;
    }

    async function save(field, value, wrap) {
        if (!state.loaded || !state.canWrite) return;

        wrap.classList.remove('saved');
        wrap.classList.add('saving');
        setFoot('Speichere…');

        try {
            const fresh = CT.schema.extractValues(await t.get('card', 'shared', 'characterData', {}));
            fresh[field.id] = value;
            await t.set('card', 'shared', 'characterData', CT.schema.wrapValues(fresh));
            state.values = fresh;
            wrap.classList.add('saved');
            setTimeout(() => wrap.classList.remove('saved'), 900);
            setFoot('Gespeichert ✓', 'ok', 1400);
        } catch (error) {
            console.error('CT Fields Speichern:', error);
            setFoot('Fehler beim Speichern', 'err', 3000);
        } finally {
            wrap.classList.remove('saving');
            renderStatus();
        }
    }

    els.grid.addEventListener('input', (event) => {
        const field = fieldOf(event.target);
        if (field && field.type !== 'select') paint(event.target, field);
    });

    els.grid.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target.matches('input[type="text"]')) {
            event.preventDefault();
            event.target.blur();
        }
    });

    els.grid.addEventListener('change', async (event) => {
        const control = event.target;
        const field = fieldOf(control);
        if (!field) return;

        const wrap = control.closest('[data-field]');
        const previous = state.values[field.id] || '';
        const next = field.type === 'select' ? control.value : control.value.trim();

        paint(control, field);
        els.slot.hidden = true;

        // Adjutant: erst prüfen, ob in der Gruppe noch ein Platz frei ist
        if (field.id === 'adjutant' && next && next !== CT.schema.normalizeValue(field, previous)) {
            control.disabled = true;
            setFoot('Prüfe freie Adjutanten-Plätze…');
            let full = null;
            try {
                full = await adjutantFull(next);
            } catch (error) {
                console.warn('CT Fields Adjutanten-Prüfung:', error);   // nicht blockieren
            }
            control.disabled = false;

            if (full) {
                control.value = CT.schema.normalizeValue(field, previous);
                paint(control, field);
                els.slot.innerHTML = html`${icon('alert')}<p><strong>${full.label} ist schon voll (${full.count - 1}/${full.max}).</strong> Nicht gespeichert.</p>`;
                els.slot.hidden = false;
                setFoot('Nicht gespeichert', 'err', 4000);
                size();
                return;
            }
        }

        state.values[field.id] = next;
        renderStatus();
        save(field, next, wrap);
    });

    // Neu laden erst, wenn niemand mehr tippt
    els.grid.addEventListener('focusout', () => {
        setTimeout(() => {
            if (state.pendingRender && !els.grid.contains(document.activeElement)) load();
        }, 0);
    });


    /* Wäre die Adjutanten-Gruppe danach überbelegt? Gleiche Rechnung wie die Automatik. */
    async function adjutantFull(optionId) {
        const [cards, lists, me] = await Promise.all([t.cards('id', 'name', 'idList'), t.lists('id', 'name'), t.card('id')]);
        const memberKeys = {};
        CT.ladder.build(state.schema).forEach((rung) => { memberKeys[rung.listKey] = true; });
        const listKey = {};
        (lists || []).forEach((list) => { listKey[list.id] = util.normalize(list.name); });

        const values = {};
        await Promise.all((cards || []).filter((card) => memberKeys[listKey[card.idList]]).map((card) =>
            t.get(card.id, 'shared', 'characterData', {}).then((data) => { values[card.id] = CT.schema.extractValues(data); })));

        values[me.id] = Object.assign({}, values[me.id] || {}, state.values, { adjutant: optionId });

        const entry = CT.sync.plan(cards || [], lists || [], values, state.schema)
            .find((item) => item.kind === 'adjutant:' + optionId);
        return entry && entry.max && entry.count > entry.max ? entry : null;
    }


    // ==================================================================
    // STATUSZEILE
    // ==================================================================

    function renderStatus() {
        const schema = state.schema;
        const values = state.values;
        const tags = [];

        CT.rules.plausibility(schema, values, state.listKey).forEach((issue) => {
            tags.push(html`<span class="tag wait dot" title="${issue.detail}">⚠ ${issue.detail}</span>`);
        });

        if (CT.ladder.rankByList(schema)[state.listKey]) {
            const missing = CT.rules.missing(schema, values, state.listKey);
            if (missing.length) tags.push(html`<span class="tag dot">Fehlt: ${missing.join(', ')}</span>`);
        }

        const test = util.hasValue(values.testUntil) ? CT.analysis.testStatus(values.testUntil) : null;
        if (test) {
            const kind = test.id === 'expired' ? 'block' : test.id === 'soon' ? 'wait' : 'info';
            tags.push(html`<span class="tag ${kind} dot">${test.id === 'expired' ? 'Testzeit abgelaufen (' + util.formatDate(values.testUntil) + ')' : 'Testzeit bis ' + util.formatDate(values.testUntil)}</span>`);
        }

        if (state.card) {
            const strikeField = CT.sync.findStrikeField(schema);
            const strike = CT.analysis.strikeInfo({ card: state.card, values }, strikeField, state.promo);
            if (strike && strike.labels.length) {
                tags.push(html`<span class="tag block dot" title="${strike.reason ? 'Grund: ' + strike.reason : ''}">${strike.labels.join(', ')}${strike.end ? ' bis ' + util.formatDate(strike.end) : ''}</span>`);
            }
        }

        const promotion = evaluatePromotion();
        if (promotion) {
            const title = promotion.checks.map((check) => (check.ok ? '✓ ' : '✗ ') + check.text).join('\n');
            const target = promotion.toLabel;
            if (promotion.status === 'ready') {
                tags.push(html`<span class="tag ready dot" title="${title}">Beförderung zum ${target} möglich</span>`);
            } else if (promotion.status === 'waiting') {
                tags.push(html`<span class="tag wait dot" title="${title}">${target} ab ${util.formatDate(promotion.earliest)}</span>`);
            } else {
                const reasons = promotion.reasons.filter((r) => r.type !== 'wait').map((r) => r.text);
                tags.push(html`<span class="tag block dot" title="${title}">${target}: ${reasons.join(', ') || 'blockiert'}</span>`);
            }
        }

        els.statusRow.innerHTML = html`${tags}`;
        els.statusRow.hidden = !tags.length;
        size();
    }

    function evaluatePromotion() {
        if (!state.promo || !state.card) return null;
        const listRank = CT.ladder.rankByList(state.schema)[state.listKey];
        if (!listRank) return null;

        const values = state.values;
        const rankField = CT.ladder.rankField(state.schema);
        return CT.promo.evaluate({
            schema: state.schema,
            promo: state.promo,
            rankId: rankField && values.rank ? CT.schema.normalizeValue(rankField, values.rank) : '',
            promotionDate: values.promotion || '',
            testUntil: values.testUntil || '',
            labels: state.card.labels || [],
            checklists: state.card.checklists || [],
            plausibilityCount: CT.rules.plausibility(state.schema, values, state.listKey).length,
            missingCount: CT.rules.missing(state.schema, values, state.listKey).length,
            today: util.today()
        });
    }

    /* Checklisten: Trello liefert sie im Power-Up nicht immer vollständig -> per REST oder als "nicht lesbar" markieren */
    async function loadChecklists(card) {
        const loaded = (card.checklists || []).reduce((sum, list) => sum + (Array.isArray(list.checkItems) ? list.checkItems.length : 0), 0);
        const expected = card.badges && typeof card.badges.checkItems === 'number' ? card.badges.checkItems : null;
        if (expected !== null && expected === loaded) return card.checklists || [];

        try {
            const info = await CT.rest.tokenInfo(t);
            if (info.token) return await CT.rest.cardChecklists(info.token, card.id);
        } catch (error) { /* fällt auf "nicht lesbar" zurück */ }

        return (card.checklists || []).map((list) => ({ name: list.name, checkItems: undefined }));
    }


    // ==================================================================
    // LADEN
    // ==================================================================

    async function load() {
        if (els.grid.contains(document.activeElement)) {
            state.pendingRender = true;
            return;
        }
        state.pendingRender = false;
        state.loaded = false;
        CT.ui.theme(t);

        try {
            state.canWrite = t.memberCanWriteToModel('card');

            const [rawSchema, data, list, rawPromo, board, card] = await Promise.all([
                t.get('board', 'shared', 'ctSchema', null),
                t.get('card', 'shared', 'characterData', {}),
                t.list('name'),
                t.get('board', 'shared', 'ctPromo', null),
                t.board('labels').catch(() => ({ labels: [] })),
                t.card('id', 'labels', 'checklists', 'badges').catch(() => null)
            ]);

            state.schema = CT.schema.decode(rawSchema);
            state.values = CT.schema.extractValues(data);
            state.listKey = util.normalize(list && list.name);
            state.promo = CT.promo.decode(rawPromo, state.schema, (board && board.labels) || []);
            state.card = card;

            renderFields();
            setFoot(idleText());
            state.loaded = true;
            renderStatus();

            if (card && CT.promo.needsChecklists(state.promo) && CT.ladder.rankByList(state.schema)[state.listKey]) {
                card.checklists = await loadChecklists(card);
                renderStatus();
            }
        } catch (error) {
            console.error('CT Fields Laden:', error);
            els.grid.classList.remove('loading-grid');
            els.grid.innerHTML = '';
            setFoot('CT Fields konnten nicht geladen werden.', 'err');
            size();
        }
    }

    t.render(load);
})();
