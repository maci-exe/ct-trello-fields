/*
 * CT Overview
 *
 * Ansichten: Übersicht · Beförderungen (Möglich, Rang voll, Bald möglich,
 * Blockiert) · Testzeiten · Strikes · Daten prüfen · Personal · Forumstext.
 *
 * Aktionen (Befördern, Degradieren, Testzeit, Strike) schreiben Karte,
 * Werte und Beschreibung und landen im Protokoll für den Forumstext –
 * jede lässt sich rückgängig machen.
 */
(function () {
    'use strict';

    const CT = window.CT;
    const util = CT.util;
    const { html, raw, icon } = CT.ui;
    const cfg = CT.config;
    const t = window.TrelloPowerUp.iframe({ appKey: cfg.trello.appKey, appName: cfg.trello.appName });

    const LOG_LIMIT = 3900;
    const BOARD_LIMIT = 4096;
    const PIP_LIMIT = 12;
    const CHANGED_KEYS = ['rank', 'promotion', 'position', 'testUntil'];
    const PROMO_VIEWS = ['ready', 'full', 'soon', 'blocked'];
    const VIEWS = ['start', 'ready', 'full', 'soon', 'blocked', 'test', 'strike', 'data', 'people', 'forum'];
    const KEY_VIEWS = ['start', 'ready', 'test', 'strike', 'data', 'people', 'forum'];

    const RANK_MODES = {
        up:   { title: ' befördern', button: 'Befördern', busy: 'Wird befördert…', kind: 'p', done: 'befördert' },
        down: { title: ' degradieren', button: 'Degradieren', busy: 'Wird degradiert…', kind: 'd', done: 'degradiert' },
        fail: { title: ': Testzeit nicht bestanden', button: 'Degradieren', busy: 'Wird degradiert…', kind: 'tn', done: 'degradiert' }
    };

    const KIND_LABEL = { p: 'Beförderung', d: 'Degradierung', tb: 'Testzeit bestanden', tn: 'Testzeit nicht bestanden', tv: 'Testzeit verlängert', s: 'Strike' };

    const PROMO_TABS = [['ready', 'Möglich', 'var(--ready)', 'ready'], ['full', 'Rang voll', 'var(--full)', 'full'], ['soon', 'Bald möglich', 'var(--wait)', 'wait'], ['blocked', 'Blockiert', 'var(--block)', 'block']];

    const PROMO_INFO = {
        ready: 'Alle Kriterien erfüllt und im Zielrang ist Platz.',
        full: 'Alle Kriterien erfüllt, aber der Zielrang ist laut Listenlimit voll.',
        soon: 'Es fehlt nur noch Zeit: Wartezeit oder Testzeit.',
        blocked: 'Mindestens ein Kriterium ist offen.'
    };

    const PROMO_EMPTY = {
        ready: 'Gerade ist niemand beförderbar.',
        full: 'Niemand wartet auf einen freien Platz.',
        soon: 'Niemand wartet nur noch auf Zeit.',
        blocked: 'Niemand ist blockiert.'
    };

    const PEOPLE_FILTERS = [['all', 'Alle'], ['ready', 'Beförderung möglich'], ['full', 'Rang voll'], ['soon', 'Bald möglich'], ['blocked', 'Blockiert'], ['test', 'Testzeit'], ['strike', 'Strike'], ['data', 'Datenfehler']];

    const TEMPLATE_FIELDS = [['h', 'Erste Zeile'], ['f', 'Letzte Zeile'], ['p', 'Beförderung'], ['pt', 'Beförderung mit Testzeit'], ['d', 'Degradierung'], ['tn', 'Testzeit nicht bestanden'], ['tb', 'Testzeit bestanden'], ['tv', 'Testzeit verlängert'], ['s', 'Strike', true]];

    const PLACEHOLDERS = ['name', 'rangAlt', 'rangNeu', 'rang', 'rangAltKurz', 'rangNeuKurz', 'rangKurz', 'testzeit', 'datum', 'strike', 'grund', 'bis'];

    const $ = (id) => document.getElementById(id);
    const els = {
        nav: $('nav'), summary: $('summary'), summarySub: $('summarySub'), boardName: $('boardName'),
        search: $('search'), refresh: $('refresh'), updated: $('updated'),
        notices: $('notices'), loading: $('loading'), error: $('error'), view: $('view')
    };

    const state = {
        loading: false, reload: false,
        schema: null, promo: null, abbrIndex: {}, boardLabels: [],
        result: null, ladder: [], headcount: [], strikeField: null, lastUpdated: null,
        view: 'start', promoOpen: false, search: '',
        strikeTab: 'current', strikeRange: '3m',
        peopleFilter: 'all', rankFilter: null,
        action: null,
        rest: 'ok', restError: '', token: null, canWrite: false, limits: null, authError: '',
        forumLog: [], template: null, forumError: '', tplDraft: null
    };


    // ==================================================================
    // HELFER
    // ==================================================================

    const tag = (text, kind, title) => html`<span class="tag ${kind || ''}" title="${title || ''}">${text}</span>`;
    const plural = util.plural;
    const fmt = util.formatDate;
    const short = util.shortDate;

    const rankField = () => CT.ladder.rankField(state.schema);
    const rankOption = (id) => { const field = rankField(); return field ? (field.options || []).find((o) => o.id === id) : null; };
    const rankLabel = (id) => (CT.ladder.isFirstRank(id) ? cfg.ladder.firstRankLabel : (rankOption(id) || {}).label || '');
    const rankHex = (id) => { const option = rankOption(id); return option ? CT.schema.colorHex(option.color) : 'var(--neutral)'; };
    const rankIndexOf = (id) => { const field = rankField(); return field ? (field.options || []).findIndex((o) => o.id === id) : -1; };
    const rungFor = (id) => state.ladder.find((rung) => rung.rankId === id);
    const findItem = (id) => state.result && state.result.items.find((item) => item.card.id === id);
    const listName = (item) => util.cleanListName(item.list.name);
    const dataProblems = (item) => item.problems.filter((p) => !/^test-/.test(p.kind || ''));
    const sortByRankDesc = (a, b) => rankIndexOf(b.rankId) - rankIndexOf(a.rankId) || a.card.name.localeCompare(b.card.name, 'de');
    const problemKind = (p) => (p.severity === 'error' ? 'block' : p.severity === 'warning' ? 'wait' : '');

    function abbr(id) {
        const rank = state.promo && state.promo.ranks.find((r) => r.id === id);
        return (rank && CT.promo.splitAbbr(rank.abbr)[0]) || rankLabel(id);
    }

    function optionLabel(fieldId, value) {
        const field = CT.schema.field(state.schema, fieldId);
        return field && value ? CT.schema.displayValue(field, CT.schema.normalizeValue(field, value)) : '';
    }

    /* Position zum Rang – nur, wenn es die Option im Feld gibt */
    function positionFor(rankId) {
        const position = CT.rules.positionFor(rankId);
        const field = CT.schema.field(state.schema, 'position');
        return field && position && (field.options || []).some((o) => o.id === position) ? position : '';
    }

    /* Zielränge nach oben/unten, nächster zuerst */
    function rankChoices(item, dir) {
        const ids = state.ladder.slice().reverse().map((rung) => rung.rankId);
        const index = ids.indexOf(item.rankId);
        if (index === -1) return [];
        return dir === 'up' ? ids.slice(index + 1) : ids.slice(0, index).reverse();
    }

    const step = (fromId, toId) => html`<span class="step">${rankLabel(fromId)}${icon('arrowRight')}${rankLabel(toId)}</span>`;

    function daysText(days, future) {
        const n = Math.abs(days);
        if (!future) return 'seit ' + plural(n, 'Tag', 'Tagen') + ' abgelaufen';
        return n === 0 ? 'endet heute' : null;
    }

    function testText(item) {
        const status = item.testStatus;
        const days = Math.abs(status.days);
        if (status.id === 'expired') return daysText(days, false);
        if (days === 0) return 'endet heute';
        return status.id === 'soon' ? 'endet in ' + plural(days, 'Tag', 'Tagen') : 'noch ' + plural(days, 'Tag', 'Tage');
    }

    function strikeText(strike) {
        if (strike.status === 'nodate') return 'Enddatum fehlt';
        const days = Math.abs(strike.days);
        if (strike.status === 'expired') return daysText(days, false);
        if (days === 0) return 'endet heute';
        return strike.status === 'soon' ? 'endet in ' + plural(days, 'Tag', 'Tagen') : 'noch ' + plural(days, 'Tag', 'Tage');
    }

    function friendlyError(error) {
        if (error && (error.status === 401 || error.status === 403)) {
            return 'Trello hat die Änderung abgelehnt. Erlaube den Schreibzugriff erneut und versuche es noch einmal.';
        }
        return (error && error.message) || 'Unbekannter Fehler';
    }

    function openCard(card) {
        t.showCard(card.shortLink || card.id).then(() => t.closeModal()).catch((error) => console.error('Karte öffnen:', error));
    }


    // ==================================================================
    // FILTER
    // ==================================================================

    function matchesSearch(item) {
        const query = state.search.trim().toLowerCase();
        return !query || item.card.name.toLowerCase().includes(query) || String(item.ctId || '').toLowerCase().includes(query);
    }

    function matchesFilter(item, filter) {
        const status = item.promotion ? item.promotion.status : null;
        switch (filter) {
            case 'ready': return status === 'ready';
            case 'full': return status === 'full';
            case 'soon': return status === 'waiting';
            case 'blocked': return status === 'blocked';
            case 'test': return !!item.testStatus;
            case 'strike': return !!item.strike;
            case 'data': return dataProblems(item).length > 0;
            default: return true;
        }
    }

    const countOf = (filter) => (state.result ? state.result.items.filter((item) => matchesFilter(item, filter)).length : 0);
    const visibleItems = (filter) => state.result.items.filter((item) => matchesSearch(item) && matchesFilter(item, filter));
    const noMatch = (fallback) => (state.search ? 'Niemand passt zu „' + state.search + '“.' : fallback);

    const strikeNeedsAction = () => state.result.items.some((item) =>
        item.strike && (item.strike.status === 'expired' || item.strike.status === 'nodate' || item.strike.noLabel));


    // ==================================================================
    // NAVIGATION
    // ==================================================================

    function go(view, options) {
        options = options || {};
        state.view = VIEWS.includes(view) ? view : 'start';
        state.action = null;
        if (PROMO_VIEWS.includes(state.view)) state.promoOpen = true;
        if (options.rank !== undefined) state.rankFilter = options.rank;
        if (options.filter !== undefined) state.peopleFilter = options.filter;
        CT.ui.store.set('ctView', state.view);
        render();
        window.scrollTo(0, 0);
    }

    function navButton(view, label, iconHtml, count, kind) {
        const current = state.view === view;
        return html`<button type="button" class="nav-btn" data-go="${view}"${current ? raw(' aria-current="page"') : ''}>
            ${iconHtml}<span class="label">${label}</span>${count ? html`<span class="count ${kind || ''}">${count}</span>` : ''}
        </button>`;
    }

    function renderNav() {
        const expired = state.result.items.filter((item) => item.testStatus && item.testStatus.id === 'expired').length;
        const inPromo = PROMO_VIEWS.includes(state.view);
        const ready = countOf('ready');

        els.nav.innerHTML = html`
            ${navButton('start', 'Übersicht', icon('overview'))}
            <button type="button" class="nav-btn" data-toggle="promo" aria-expanded="${state.promoOpen ? 'true' : 'false'}"${inPromo && !state.promoOpen ? raw(' aria-current="page"') : ''}>
                ${icon('promo')}<span class="label">Beförderungen</span>
                ${!state.promoOpen && ready ? html`<span class="count ready">${ready}</span>` : icon('chevronDown', 'chev')}
            </button>
            ${state.promoOpen ? html`<div class="sub">${PROMO_TABS.map(([view, label, color, kind]) =>
                navButton(view, label, html`<span class="dot" style="--c:${color}"></span>`, countOf(view), kind))}</div>` : ''}
            ${navButton('test', 'Testzeiten', icon('test'), countOf('test'), expired ? 'block' : 'wait')}
            ${navButton('strike', 'Strikes', icon('strike'), countOf('strike'), strikeNeedsAction() ? 'block' : 'wait')}
            ${navButton('data', 'Daten prüfen', icon('data'), countOf('data'), 'wait')}
            ${navButton('people', 'Personal', icon('people'), state.result.items.length)}
            ${navButton('forum', 'Forumstext', icon('forum'), state.forumLog.length, 'info')}`;
    }

    els.nav.addEventListener('click', (event) => {
        if (event.target.closest('[data-toggle]')) {
            state.promoOpen = !state.promoOpen;
            if (state.promoOpen && !PROMO_VIEWS.includes(state.view)) return go('ready');
            return renderNav();
        }
        const button = event.target.closest('[data-go]');
        if (button) {
            const view = button.getAttribute('data-go');
            go(view, view === 'people' ? { rank: null, filter: 'all' } : {});
        }
    });


    // ==================================================================
    // RENDER
    // ==================================================================

    function render() {
        if (!state.result) return;

        const active = document.activeElement;
        const focusKey = active && active.getAttribute ? active.getAttribute('data-k') : null;

        renderSummary();
        renderNav();
        renderNotices();

        const views = {
            start: renderStart, ready: renderPromo, full: renderPromo, soon: renderPromo, blocked: renderPromo,
            test: renderTests, strike: renderStrikes, data: renderData, people: renderPeople, forum: renderForum
        };
        els.view.innerHTML = String((views[state.view] || renderStart)());

        if (focusKey) {
            const again = els.view.querySelector('[data-k="' + focusKey + '"]');
            if (again) again.focus();
        }
        const panel = els.view.querySelector('[data-action-panel]');
        if (panel && !panel.contains(document.activeElement) && state.action && !state.action.busy && !state.action.scrolled) {
            state.action.scrolled = true;
            panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
    }

    const viewHead = (title, sub, actions) => html`<div class="view-head"><div><h2>${title}</h2>${sub ? html`<p>${sub}</p>` : ''}</div>${actions || ''}</div>`;
    const empty = (text, iconName) => html`<div class="empty">${icon(iconName || 'checkCircle')}<span>${text}</span></div>`;

    function renderSummary() {
        const first = rungFor(cfg.ladder.firstRank);
        els.summary.textContent = plural(state.result.memberCount, 'Mitglied', 'Mitglieder');
        els.summarySub.textContent = plural(first ? first.count : 0, 'Interessent', 'Interessenten') + ' dazu';
    }

    function renderNotices() {
        const notices = [];

        if (state.rest === 'unauthorized') {
            notices.push({ kind: 'warn', text: html`<strong>Trello-Zugriff fehlt noch.</strong> Für abgehakte Fortbildungen, Listenlimits und das Verschieben beim Befördern braucht CT Fields einmalig deine Erlaubnis.`, action: 'Trello-Zugriff erlauben' });
        }
        if (state.rest === 'no-key') {
            notices.push({ kind: 'warn', text: html`<strong>Kein Trello API-Key eingetragen.</strong> Ohne <code>trello.appKey</code> in config.js fehlen Fortbildungen, Listenlimits und das Befördern.` });
        }
        if (state.rest === 'error') {
            notices.push({ kind: 'error', text: html`<strong>Trello-Daten konnten nicht geladen werden:</strong> ${state.restError || 'Unbekannter Fehler'}`, action: 'Zugriff neu erlauben' });
        }
        if (state.authError) {
            notices.push({ kind: 'error', text: html`<strong>Zugriff nicht erteilt:</strong> ${state.authError}`, action: 'Erneut versuchen' });
        }
        if (state.promo && state.promo.isDefault) {
            notices.push({ kind: '', text: html`Es gelten die Standard-Kriterien (7 Tage Wartezeit, kein Strike, Fortbildungen). Anpassen unter <strong>CT Fields → Beförderung</strong>.` });
        }

        const unconfigured = new Set();
        const unknown = new Set();
        state.result.items.forEach((item) => {
            if (!item.promotion) return;
            item.promotion.unconfiguredItems.forEach((name) => unconfigured.add(name));
            item.promotion.unknownTags.forEach((name) => unknown.add(name));
        });
        if (unconfigured.size) {
            notices.push({ kind: 'warn', text: html`Neue Fortbildungen ohne Zuordnung: ${[...unconfigured].map((n, i) => html`${i ? ', ' : ''}<strong>${n}</strong>`)}. Sie zählen vorerst nach der „(ab …)“-Regel.` });
        }
        if (unknown.size) {
            notices.push({ kind: 'warn', text: html`Unbekannte Rang-Kürzel in Checklisten: ${[...unknown].map((n, i) => html`${i ? ', ' : ''}<strong>(ab ${n})</strong>`)}. Diese Punkte zählen vorerst als Pflicht.` });
        }

        els.notices.innerHTML = html`${notices.map((n) => html`<div class="notice ${n.kind}">
            ${icon(n.kind === 'error' || n.kind === 'warn' ? 'alert' : 'info')}<p>${n.text}</p>
            ${n.action ? html`<button class="btn btn-sm" type="button" data-authorize>${n.action}</button>` : ''}
        </div>`)}`;
    }


    // ---------- Übersicht ----------

    function capacity(rung) {
        if (rung.limit == null) return html`<span></span>`;
        if (rung.limit > PIP_LIMIT) {
            return html`<span class="meter" style="--c:${rung.hex}"><span style="width:${Math.min(100, Math.round(rung.count / rung.limit * 100))}%"></span></span>`;
        }
        const pips = [];
        for (let i = 0; i < Math.max(rung.limit, rung.count); i++) {
            pips.push(html`<span class="pip${i >= rung.count ? ' free' : ''}${i >= rung.limit ? ' over' : ''}"></span>`);
        }
        return html`<span class="pips" style="--c:${rung.hex}" aria-hidden="true">${pips}</span>`;
    }

    const tile = (view, kind, label, value, sub) => html`<button type="button" class="tile ${kind}" data-go="${view}"><span>${label}</span><strong>${value}</strong><small>${sub}</small></button>`;

    function renderStart() {
        const items = state.result.items;
        const ready = countOf('ready');
        const full = countOf('full');
        const tests = countOf('test');
        const data = countOf('data');
        const expired = items.filter((i) => i.testStatus && i.testStatus.id === 'expired').length;
        const first = rungFor(cfg.ladder.firstRank);
        const strikesActive = items.filter((i) => i.strike && i.strike.status !== 'expired' && !i.strike.noLabel).length;
        const strikesSoon = items.filter((i) => i.strike && i.strike.status === 'soon').length;

        const tiles = html`<div class="tiles">
            ${tile('people', 'calm', 'Mitglieder', state.result.memberCount, plural(first ? first.count : 0, 'Interessent', 'Interessenten') + ' dazu')}
            ${tile('ready', 'ready', 'Beförderung möglich', ready, full ? plural(full, 'weiterer', 'weitere') + ' ohne Platz' : 'alle Kriterien erfüllt')}
            ${tile('test', expired ? 'block' : tests ? 'wait' : 'calm', 'Testzeiten', tests, expired ? expired + ' abgelaufen' : 'keine abgelaufen')}
            ${tile('data', data ? 'wait' : 'calm', 'Datenfehler', data, data ? 'Karten prüfen' : 'alles vollständig')}
            ${tile('strike', strikesSoon ? 'wait' : strikesActive ? 'block' : 'calm', 'Aktive Strikes', strikesActive, strikesSoon ? plural(strikesSoon, 'endet', 'enden') + ' in ' + (cfg.overview.strikeSoonDays || 3) + ' Tagen' : 'keiner endet bald')}
        </div>`;

        const ranks = html`<section class="panel">
            <div class="panel-head"><div><h3>Ränge</h3><p>Belegung laut Listenlimit. Klick zeigt die Personen.</p></div></div>
            <div>${state.ladder.map((rung) => {
                const over = rung.limit != null && rung.count > rung.limit;
                const isFull = rung.limit != null && rung.count >= rung.limit;
                return html`<button type="button" class="rank-line" data-rank="${rung.rankId}">
                    <span class="dot" style="--c:${rung.hex}"></span>
                    <span class="name">${rung.label}</span>
                    ${capacity(rung)}
                    <span>${rung.ready.length ? tag(rung.ready.length + ' bereit', 'ready') : ''}</span>
                    <span class="cnt${over ? ' over' : isFull ? ' full' : ''}">${rung.limit != null ? rung.count + '/' + rung.limit : rung.count}</span>
                </button>`;
            })}</div>
        </section>`;

        const titled = state.headcount.filter((entry) => entry.group === 'unit');
        const units = titled.length
            ? titled.map((entry) => ({ label: entry.label, count: entry.count, limit: entry.max, color: entry.color }))
            : state.result.units.filter((unit) => unit.count > 0);
        const max = Math.max(1, ...units.map((u) => u.limit || u.count));

        const unitPanel = html`<section class="panel">
            <div class="panel-head"><div><h3>Untereinheiten</h3>${titled.length ? html`<p>Belegte Plätze laut „Allgemeines“. Major und Commander zählen nicht.</p>` : ''}</div></div>
            ${units.length ? units.map((unit) => html`<div class="unit-line">
                <span>${unit.label}</span>
                <span class="meter" style="--c:${CT.schema.colorHex(unit.color)}"><span style="width:${Math.min(100, Math.round(unit.count / (unit.limit || max) * 100))}%"></span></span>
                <b>${unit.limit ? unit.count + '/' + unit.limit : unit.count}</b>
            </div>`) : empty('Noch niemand einer Untereinheit zugeordnet.', 'people')}
        </section>`;

        return html`${viewHead('Übersicht', state.lastUpdated ? 'Stand ' + CT.ui.formatTime(state.lastUpdated) + ' Uhr' : '')}${tiles}
            <div class="start-grid"><div>${ranks}</div><div>${nextPanel()}${unitPanel}</div></div>`;
    }

    function nextPanel() {
        const items = state.result.items;
        const rows = [];

        items.filter((i) => i.testStatus && i.testStatus.id === 'expired').forEach((item) =>
            rows.push({ item, what: 'Testzeit seit ' + plural(Math.abs(item.testStatus.days), 'Tag', 'Tagen') + ' abgelaufen', tag: tag('entscheiden', 'block'), go: 'test' }));
        items.filter((i) => i.strike && i.strike.status === 'expired' && i.strike.labels.length).forEach((item) =>
            rows.push({ item, what: 'Strike seit ' + plural(Math.abs(item.strike.days), 'Tag', 'Tagen') + ' abgelaufen', tag: tag('Label entfernen', 'block'), go: 'strike' }));
        items.filter((i) => i.strike && i.strike.status === 'soon' && i.strike.days === 0 && i.strike.labels.length).forEach((item) =>
            rows.push({ item, what: (item.strike.labels[0] || 'Strike') + ' endet heute', tag: tag('endet heute', 'wait'), go: 'strike' }));
        visibleItems('ready').sort(sortByRankDesc).forEach((item) =>
            rows.push({ item, what: step(item.promotion.fromId, item.promotion.toId), tag: tag('befördern', 'ready'), go: 'ready' }));
        // (früher nie angezeigt: falscher Problem-Typ)
        items.filter((i) => i.duplicateId).forEach((item) =>
            rows.push({ item, what: 'ID ' + item.ctId + ' doppelt vergeben', tag: tag('korrigieren', 'wait'), go: 'data' }));

        const shown = rows.slice(0, 6);
        return html`<section class="panel">
            <div class="panel-head"><div><h3>Als Nächstes</h3>${rows.length > shown.length ? html`<p>${rows.length} offene Punkte, die wichtigsten zuerst</p>` : ''}</div></div>
            ${shown.length ? shown.map((row) => html`<div class="entry clickable" data-go="${row.go}" role="button" tabindex="0">
                <span class="entry-name"><b>${row.item.card.name}</b></span><span class="entry-what">${row.what}</span><span class="entry-side">${row.tag}</span>
            </div>`) : empty('Nichts offen. Keine Beförderung fällig, keine Testzeit abgelaufen, keine doppelten IDs.')}
        </section>`;
    }


    // ---------- Beförderungen ----------

    function blockingCount(item) {
        return item.promotion.reasons.filter((r) => r.type !== 'wait' && r.type !== 'full').length * 100 + item.promotion.missingTrainings.length;
    }

    const nameCell = (item) => html`<span class="entry-name"><a href="#" data-card="${item.card.id}">${item.card.name}</a>${item.ctId ? html`<span class="entry-sub">${item.ctId}</span>` : ''}</span>`;

    function checksDetails(promotion) {
        return html`<details class="checks"><summary>Kriterien ansehen</summary><ul>${promotion.checks.map((check) =>
            html`<li class="${check.ok ? 'ok' : 'no'}">${icon(check.ok ? 'checkCircle' : 'xCircle')}${check.text}</li>`)}</ul></details>`;
    }

    function renderPromo() {
        const view = state.view;
        const items = visibleItems(view);

        if (view === 'soon') items.sort((a, b) => a.promotion.earliest.localeCompare(b.promotion.earliest));
        else if (view === 'blocked') items.sort((a, b) => blockingCount(a) - blockingCount(b) || sortByRankDesc(a, b));
        else items.sort(sortByRankDesc);

        const segment = html`<div class="segment" role="group" aria-label="Beförderungsstatus">${PROMO_TABS.map(([v, label]) =>
            html`<button type="button" data-go="${v}" aria-pressed="${view === v ? 'true' : 'false'}">${label}<span class="n">${countOf(v)}</span></button>`)}</div>`;

        const writeNotice = view === 'ready' && items.length && state.rest === 'ok' && !state.canWrite
            ? html`<div class="notice">${icon('key')}<p><strong>Zum Befördern fehlt der Schreibzugriff.</strong> CT Fields verschiebt die Karte dabei in die neue Spalte. Dafür braucht es einmalig eine erweiterte Erlaubnis.</p><button class="btn btn-sm" type="button" data-authorize>Schreibzugriff erlauben</button></div>`
            : '';

        return html`${viewHead('Beförderungen', PROMO_INFO[view])}
            <div class="toolbar">${segment}</div>${writeNotice}
            <section class="panel" style="${writeNotice ? 'margin-top:14px' : ''}">${items.length ? items.map((item) => promoEntry(item, view)) : empty(noMatch(PROMO_EMPTY[view]))}</section>`;
    }

    function promoEntry(item, view) {
        const promotion = item.promotion;
        const side = [];
        let detail = '';

        if (view === 'ready') {
            side.push(tag(promotion.earliest ? 'seit ' + short(promotion.earliest) : 'jetzt', 'ready'));
            side.push(html`<button type="button" class="btn btn-sm btn-primary" data-promote="${item.card.id}">Befördern</button>`);
        }
        if (view === 'full') {
            promotion.reasons.filter((r) => r.type === 'full').forEach((r) => side.push(tag(r.text, 'full')));
        }
        if (view === 'soon') {
            side.push(tag('ab ' + short(promotion.earliest), 'wait'));
            promotion.reasons.forEach((r) => {
                if (r.type === 'test') side.push(tag(r.text, 'info'));
                if (r.type === 'full') side.push(tag(r.text, 'full'));
            });
        }
        if (view === 'blocked') {
            promotion.reasons.filter((r) => r.type !== 'wait' && r.type !== 'full').forEach((r) =>
                side.push(tag(r.type === 'strike' ? 'Strike: ' + r.text : r.text, r.type === 'test' ? 'info' : 'block')));
            if (promotion.missingTrainings.length) detail = 'Offen: ' + promotion.missingTrainings.join(', ');
        }

        return html`<div class="entry">
            ${nameCell(item)}
            <span class="entry-what">${step(promotion.fromId, promotion.toId)}${detail ? html`<span class="entry-detail">${detail}</span>` : ''}${view !== 'ready' ? checksDetails(promotion) : ''}</span>
            <span class="entry-side">${side}</span>
            ${actionOpen(item, 'rank') ? rankForm(item) : ''}
        </div>`;
    }


    // ---------- Aktionsfeld Rang ----------

    const actionOpen = (item, type) => state.action && state.action.type === type && state.action.cardId === item.card.id;

    function change(label, oldValue, newValue) {
        return html`<dt>${label}</dt><dd>${oldValue && oldValue !== newValue ? html`<span class="old">${oldValue}</span>` : ''}${newValue || '–'}</dd>`;
    }

    function testPicker(action, plus) {
        const days = plus ? [7, 14] : cfg.overview.testQuickDays;
        return html`<input class="input input-sm" type="date" data-test-date data-k="test-date" value="${action.testUntil}" aria-label="Testzeit bis">
            ${days.map((d) => html`<button type="button" class="btn btn-xs" data-test-days="${d}">${plus ? '+' : ''}${d} Tage</button>`)}`;
    }

    function rankForm(item) {
        const action = state.action;
        const mode = RANK_MODES[action.mode];
        const up = action.mode === 'up';
        const target = rungFor(action.toId);
        const values = item.values;
        const oldPosition = values.position ? optionLabel('position', values.position) : '';
        const newPositionId = positionFor(action.toId);
        const newPosition = newPositionId ? optionLabel('position', newPositionId) : oldPosition;
        const last = values.promotion ? fmt(values.promotion) : '';

        const hints = [];
        if (!state.canWrite || !state.token) {
            hints.push(html`Zum Verschieben der Karte fehlt der Schreibzugriff. <button type="button" class="link-btn" data-authorize>Schreibzugriff erlauben</button>`);
        }
        if (up && target && target.limit != null && target.count >= target.limit) {
            hints.push(html`${target.label} ist laut Listenlimit voll (${target.count}/${target.limit}).`);
        }
        if (up && !action.fixed && item.promotion && (item.promotion.status === 'blocked' || item.promotion.status === 'waiting')) {
            const open = item.promotion.reasons.filter((r) => r.type !== 'full').map((r) => r.text).concat(item.promotion.missingTrainings);
            hints.push(html`Laut Beförderungskriterien gerade nicht beförderbar${open.length ? ': ' + open.join(', ') : ''}.`);
        }

        const choices = action.mode === 'fail' || action.fixed ? [] : rankChoices(item, up ? 'up' : 'down');

        return html`<div class="action${up ? '' : ' down'}" data-action-panel>
            <h3>${item.card.name + mode.title}</h3>
            ${choices.length > 1 ? html`<div class="pick"><span class="form-label">Neuer Rang</span>
                <select class="select input-sm" data-rank-target data-k="rank-target" aria-label="Neuer Rang">${choices.map((id) =>
                    html`<option value="${id}"${id === action.toId ? raw(' selected') : ''}>${rankLabel(id)}</option>`)}</select></div>` : ''}
            <dl class="changes">
                ${change('Rang', rankLabel(item.rankId), rankLabel(action.toId))}
                ${change('Spalte', listName(item), target && target.listId ? target.label : 'keine passende Spalte')}
                ${change('Position', oldPosition, newPosition)}
                ${change('Letzte Beförderung', last, fmt(util.isoToday()))}
                ${change('Testzeit', values.testUntil ? fmt(values.testUntil) : '', up && action.test ? 'bis ' + fmt(action.testUntil) : 'keine')}
            </dl>
            ${hints.map((hint) => html`<p class="hint">${hint}</p>`)}
            ${up ? html`<div class="pick"><label class="check"><input type="checkbox" data-test-toggle data-k="test-toggle"${action.test ? raw(' checked') : ''}> Testzeit vergeben</label>${action.test ? testPicker(action) : ''}</div>` : ''}
            <div class="pick">
                <button type="button" class="btn ${up ? 'btn-primary' : 'btn-danger'}" data-confirm-rank${action.busy ? raw(' disabled') : ''}>${action.busy ? html`<span class="spinner"></span>${mode.busy}` : mode.button}</button>
                <button type="button" class="btn" data-cancel${action.busy ? raw(' disabled') : ''}>Abbrechen</button>
                ${action.error ? html`<span class="form-error">${action.error}</span>` : ''}
            </div>
        </div>`;
    }


    // ---------- Testzeiten ----------

    function renderTests() {
        const items = visibleItems('test').sort((a, b) => a.testStatus.days - b.testStatus.days);
        return html`${viewHead('Testzeiten', 'Abgelaufene zuerst. „Bestanden“, „Nicht bestanden“ und „Verlängern“ landen automatisch im Forumstext.')}
            <section class="panel">${items.length ? items.map(testEntry) : empty(noMatch('Gerade läuft keine Testzeit.'), 'test')}</section>`;
    }

    function testEntry(item) {
        const status = item.testStatus;
        const kind = status.id === 'expired' ? 'block' : status.id === 'soon' ? 'wait' : 'info';
        const progress = status.id === 'expired' ? 100 : Math.max(4, Math.min(100, Math.round(100 - status.days / 30 * 100)));
        const action = state.action;

        return html`<div class="entry">
            <span class="entry-name"><a href="#" data-card="${item.card.id}">${item.card.name}</a><span class="entry-sub">${rankLabel(item.rankId) || listName(item)}, bis ${fmt(item.values.testUntil)}</span></span>
            <span class="entry-what"><span class="progress" style="--c:var(--${kind})"><span style="width:${progress}%"></span></span></span>
            <span class="entry-side">
                ${tag(testText(item), kind)}
                <button type="button" class="btn btn-sm btn-success" data-test-pass="${item.card.id}">Bestanden</button>
                ${rankChoices(item, 'down').length ? html`<button type="button" class="btn btn-sm" data-test-fail="${item.card.id}">Nicht bestanden</button>` : ''}
                <button type="button" class="btn btn-sm" data-test-extend="${item.card.id}">Verlängern</button>
            </span>
            ${actionOpen(item, 'rank') ? rankForm(item) : ''}
            ${actionOpen(item, 'extend') ? html`<div class="action" data-action-panel>
                <h3>Testzeit von ${item.card.name} verlängern</h3>
                <div class="pick"><span class="form-label">Neu bis</span>${testPicker(action, true)}</div>
                <div class="pick">
                    <button type="button" class="btn btn-primary" data-confirm-extend${action.busy ? raw(' disabled') : ''}>${action.busy ? html`<span class="spinner"></span>Wird gespeichert…` : 'Verlängern'}</button>
                    <button type="button" class="btn" data-cancel>Abbrechen</button>
                    ${action.error ? html`<span class="form-error">${action.error}</span>` : ''}
                </div>
            </div>` : ''}
        </div>`;
    }


    // ---------- Strikes ----------

    function allStrikeHistory() {
        return state.result.items.reduce((list, item) =>
            list.concat(CT.text.readStrikeHistory(item.card.desc).map((entry) => Object.assign(entry, { item }))), []);
    }

    function renderStrikes() {
        const order = { expired: 0, nodate: 1, soon: 2, active: 3 };
        const items = visibleItems('strike').sort((a, b) =>
            order[a.strike.status] - order[b.strike.status] ||
            (a.strike.days == null ? 0 : a.strike.days) - (b.strike.days == null ? 0 : b.strike.days) ||
            a.card.name.localeCompare(b.card.name, 'de'));
        const history = allStrikeHistory();

        const bar = html`<div class="toolbar">
            <div class="segment" role="group" aria-label="Strikes">${[['current', 'Aktuell', items.length], ['history', 'Verlauf', history.length]].map(([key, label, n]) =>
                html`<button type="button" data-strike-tab="${key}" aria-pressed="${state.strikeTab === key ? 'true' : 'false'}">${label}<span class="n">${n}</span></button>`)}</div>
            ${state.strikeTab === 'history' ? html`<div class="segment" role="group" aria-label="Zeitraum">${[['3m', 'Letzte 3 Monate'], ['all', 'Alle']].map(([key, label]) =>
                html`<button type="button" data-strike-range="${key}" aria-pressed="${state.strikeRange === key ? 'true' : 'false'}">${label}</button>`)}</div>` : ''}
        </div>`;

        if (state.strikeTab === 'history') {
            return html`${viewHead('Strikes', 'Verlauf aus der Beschreibung der Karten, neueste zuerst.')}${bar}${renderStrikeHistory(history)}`;
        }

        const fieldHint = state.strikeField ? '' : html`<div class="notice warn" style="margin-bottom:14px">${icon('alert')}<p><strong>Kein Strike-Feld gefunden.</strong> Lege unter CT Fields → Felder eine Kategorie vom Typ „Datum“ an, die „Strike“ im Namen trägt. Bis dahin zeigt diese Liste nur die Strike-Labels ohne Enddatum.</p></div>`;

        return html`${viewHead('Strikes', 'Wer gerade einen Strike hat und bis wann. Abgelaufene entfernt CT Fields automatisch und trägt sie im Verlauf ein.')}
            ${fieldHint}${bar}
            <section class="panel">${items.length ? items.map(strikeEntry) : empty(noMatch('Gerade hat niemand einen Strike.'), 'strike')}</section>`;
    }

    function strikeEntry(item) {
        const strike = item.strike;
        const kind = strike.status === 'expired' ? 'block' : strike.status === 'active' ? 'info' : 'wait';
        return html`<div class="entry clickable" data-card="${item.card.id}" role="button" tabindex="0">
            <span class="entry-name"><b>${item.card.name}</b>${item.ctId ? html`<span class="entry-sub">${item.ctId}</span>` : ''}</span>
            <span class="entry-what">${rankLabel(item.rankId) || listName(item)}${strike.end ? ', bis ' + fmt(strike.end) : ''}${strike.reason ? html`<span class="entry-detail">Grund: ${strike.reason}</span>` : ''}</span>
            <span class="entry-side">${strike.labels.map((name) => tag(name, 'block'))}${tag(strikeText(strike), kind)}${strike.noLabel ? tag('Label fehlt', 'wait', 'Enddatum eingetragen, aber kein Strike-Label auf der Karte') : ''}</span>
        </div>`;
    }

    function renderStrikeHistory(all) {
        const limit = util.isoInDays(-91);
        const search = state.search.trim().toLowerCase();
        const today = util.isoToday();
        const entries = all.filter((entry) =>
            (state.strikeRange === 'all' || (entry.end || entry.start || '') >= limit) &&
            (!search || entry.item.card.name.toLowerCase().includes(search) || String(entry.item.ctId || '').toLowerCase().includes(search))
        ).sort((a, b) => String(b.end).localeCompare(String(a.end)) || a.item.card.name.localeCompare(b.item.card.name, 'de'));

        if (!entries.length) {
            return html`<section class="panel">${empty(state.strikeRange === '3m' ? 'In den letzten 3 Monaten keine Strikes im Verlauf.' : 'Noch keine Strikes im Verlauf.', 'strike')}</section>`;
        }

        return html`<section class="panel">${entries.map((entry) => {
            const running = !entry.expiredOn && entry.end >= today;
            return html`<div class="entry clickable" data-card="${entry.item.card.id}" role="button" tabindex="0">
                <span class="entry-name"><b>${entry.item.card.name}</b>${entry.item.ctId ? html`<span class="entry-sub">${entry.item.ctId}</span>` : ''}</span>
                <span class="entry-what">${entry.start ? fmt(entry.start) + ' bis ' : 'bis '}${fmt(entry.end)}${entry.note ? ', ' + entry.note : ''}</span>
                <span class="entry-side">${tag(entry.label, running ? 'block' : '')}${running ? tag('läuft', 'info') : tag(entry.expiredOn ? entry.endedHow + ' am ' + fmt(entry.expiredOn) : 'abgelaufen', '')}</span>
            </div>`;
        })}</section>`;
    }


    // ---------- Daten prüfen ----------

    function renderData() {
        const items = visibleItems('data').sort((a, b) => b.priority - a.priority);
        return html`${viewHead('Daten prüfen', 'Doppelte IDs, fehlende Pflichtfelder und Rang, Spalte oder Position, die nicht zusammenpassen.')}
            <section class="panel">${items.length ? items.map((item) => html`<div class="entry clickable" data-card="${item.card.id}" role="button" tabindex="0">
                <span class="entry-name"><b>${item.card.name}</b>${item.ctId ? html`<span class="entry-sub">${item.ctId}</span>` : ''}</span>
                <span class="entry-what">${rankLabel(item.rankId) || 'Rang fehlt'}, Spalte ${listName(item)}${item.plausibility.map((p) => html`<span class="entry-detail">${p.detail}</span>`)}</span>
                <span class="entry-side">${dataProblems(item).map((p) => tag(p.text, problemKind(p)))}</span>
            </div>`) : empty(noMatch('Alle Karten sind vollständig und stimmig.'))}</section>`;
    }


    // ---------- Personal ----------

    function promotionCell(item) {
        const promotion = item.promotion;
        if (!promotion) return html`<span class="faint">–</span>`;
        let head = '';
        let sub = '';

        if (promotion.status === 'ready') head = tag('möglich', 'ready');
        if (promotion.status === 'full') {
            const full = promotion.reasons.find((r) => r.type === 'full');
            head = tag('Rang voll', 'full');
            sub = full ? full.text : '';
        }
        if (promotion.status === 'waiting') {
            head = tag('ab ' + short(promotion.earliest), 'wait');
            sub = promotion.reasons.filter((r) => r.type === 'test' || r.type === 'full').map((r) => r.text).join(', ');
        }
        if (promotion.status === 'blocked') {
            head = promotion.reasons.filter((r) => r.type !== 'wait' && r.type !== 'full').map((r) =>
                tag(r.type === 'strike' ? 'Strike: ' + r.text + (item.strike && item.strike.end ? ' bis ' + short(item.strike.end) : '') : r.text, r.type === 'test' ? 'info' : 'block'));
            if (promotion.missingTrainings.length) sub = 'Offen: ' + promotion.missingTrainings.join(', ');
        }

        return html`<div class="tags">${head}</div>${sub ? html`<span class="cell-sub">${sub}</span>` : ''}<span class="cell-sub">${abbr(promotion.fromId)} → ${abbr(promotion.toId)}</span>`;
    }

    function testCell(item) {
        const status = item.testStatus;
        if (!status) return html`<span class="faint">–</span>`;
        if (status.id === 'running') return tag('bis ' + short(item.values.testUntil), 'info');
        return tag(testText(item), status.id === 'expired' ? 'block' : 'wait', 'Testzeit bis ' + fmt(item.values.testUntil));
    }

    function rankButtons(item) {
        const open = actionOpen(item, 'rank') ? state.action.mode : '';
        const id = item.card.id;
        return html`<div class="row-actions">
            ${rankChoices(item, 'up').length ? html`<button type="button" class="btn btn-xs" data-rank-open="up" data-id="${id}" aria-pressed="${open === 'up' ? 'true' : 'false'}">Befördern</button>` : ''}
            ${rankChoices(item, 'down').length ? html`<button type="button" class="btn btn-xs" data-rank-open="down" data-id="${id}" aria-pressed="${open === 'down' ? 'true' : 'false'}">Degradieren</button>` : ''}
            <button type="button" class="btn btn-xs" data-strike-open="${id}">Strike</button>
        </div>`;
    }

    function peopleItems() {
        const filter = state.peopleFilter || 'all';
        const rung = state.rankFilter ? rungFor(state.rankFilter) : null;
        return state.result.items.filter((item) => matchesSearch(item) && matchesFilter(item, filter) && (!state.rankFilter || (rung && item.list.key === rung.listKey)));
    }

    function renderPeople() {
        const filter = state.peopleFilter || 'all';
        const items = peopleItems();
        const chips = PEOPLE_FILTERS.map(([key, label]) =>
            html`<button type="button" class="chip" data-people-filter="${key}" aria-pressed="${filter === key && !state.rankFilter ? 'true' : 'false'}">${label}${key !== 'all' ? html`<span class="n">${countOf(key)}</span>` : ''}</button>`);
        if (state.rankFilter) {
            const rung = rungFor(state.rankFilter);
            chips.push(html`<button type="button" class="chip" data-clear-rank aria-pressed="true" title="Rangfilter entfernen">${rung ? rung.label : ''} ✕</button>`);
        }

        const rows = [];
        state.ladder.forEach((rung) => {
            const members = items.filter((item) => item.list.key === rung.listKey).sort((a, b) => a.card.name.localeCompare(b.card.name, 'de'));
            if (!members.length) return;
            rows.push(html`<tr class="group"><td colspan="8"><h3><span class="dot" style="--c:${rung.hex}"></span>${rung.label} <span class="count">${rung.limit != null ? rung.count + '/' + rung.limit : rung.count}</span></h3></td></tr>`);
            members.forEach((item) => {
                const since = item.values.promotion ? -util.daysUntil(item.values.promotion) : null;
                const unit = optionLabel('unit', item.values.unit);
                const problems = dataProblems(item);
                rows.push(html`<tr class="person" tabindex="0" data-card="${item.card.id}">
                    <td><span class="cell-name">${item.card.name}</span>${item.ctId ? html`<span class="cell-sub">${item.ctId}</span>` : ''}</td>
                    <td><span class="swatch" style="--c:${rankHex(item.rankId)}"></span> ${rankLabel(item.rankId) || html`<span class="faint">fehlt</span>`}</td>
                    <td class="col-optional">${unit || html`<span class="faint">–</span>`}</td>
                    <td class="col-optional">${item.values.promotion ? html`${fmt(item.values.promotion)}${since != null ? html`<span class="cell-sub">${since === 0 ? 'heute' : 'vor ' + plural(since, 'Tag', 'Tagen')}</span>` : ''}` : html`<span class="faint">–</span>`}</td>
                    <td>${testCell(item)}</td>
                    <td>${promotionCell(item)}</td>
                    <td><div class="tags">${problems.length ? problems.map((p) => tag(p.text, problemKind(p))) : html`<span class="faint">–</span>`}</div></td>
                    <td>${rankButtons(item)}</td>
                </tr>`);
                if (actionOpen(item, 'rank')) rows.push(html`<tr class="action-row"><td colspan="8">${rankForm(item)}</td></tr>`);
            });
        });

        return html`${viewHead('Personal', plural(items.length, 'Karte', 'Karten') + ', nach Rang gruppiert. Klick öffnet die Karte.',
                html`<button type="button" class="btn btn-sm" data-csv>${icon('download')}CSV exportieren</button>`)}
            <div class="chips toolbar" role="group" aria-label="Filter">${chips}</div>
            <section class="panel"><div class="table-wrap"><table>
                <thead><tr><th>Name</th><th>Rang</th><th class="col-optional">Einheit</th><th class="col-optional">Letzte Beförderung</th><th>Testzeit</th><th>Beförderung</th><th>Hinweise</th><th><span class="sr-only">Aktion</span></th></tr></thead>
                <tbody>${rows.length ? rows : html`<tr><td colspan="8">${empty(html`Niemand passt zum Filter. <button type="button" class="link-btn" data-reset>Filter zurücksetzen</button>`, 'search')}</td></tr>`}</tbody>
            </table></div></section>`;
    }

    function exportCsv() {
        const cell = (value) => '"' + String(value == null ? '' : value).replace(/"/g, '""') + '"';
        const statusText = { ready: 'möglich', full: 'Rang voll', waiting: 'bald möglich', blocked: 'blockiert' };
        const lines = [['Name', 'ID', 'Rang', 'Spalte', 'Untereinheit', 'Position', 'Adjutant', 'Letzte Beförderung', 'Testzeit', 'Beförderung', 'Nächster Rang', 'Hinweise'].map(cell).join(';')];
        peopleItems().slice().sort(sortByRankDesc).forEach((item) => {
            const p = item.promotion;
            lines.push([
                item.card.name, item.ctId, rankLabel(item.rankId), listName(item), optionLabel('unit', item.values.unit),
                optionLabel('position', item.values.position), optionLabel('adjutant', item.values.adjutant),
                fmt(item.values.promotion), fmt(item.values.testUntil),
                p ? statusText[p.status] + (p.status === 'waiting' ? ' ab ' + fmt(p.earliest) : '') : '', p ? rankLabel(p.toId) : '',
                dataProblems(item).map((x) => x.text).join(', ')
            ].map(cell).join(';'));
        });
        CT.ui.download('ct-personal-' + util.isoToday() + '.csv', '\ufeff' + lines.join('\r\n'), 'text/csv;charset=utf-8');
        CT.ui.toast(plural(lines.length - 1, 'Person', 'Personen') + ' exportiert');
    }


    // ---------- Forumstext ----------

    function fillTemplate(text, entry) {
        const vars = {
            name: entry.n,
            rangAlt: rankLabel(entry.f) || entry.f || '',
            rangNeu: rankLabel(entry.r) || entry.r || '',
            rang: rankLabel(entry.r) || entry.r || '',
            rangAltKurz: abbr(entry.f),
            rangNeuKurz: abbr(entry.r),
            rangKurz: abbr(entry.r),
            testzeit: entry.tu ? fmt(entry.tu) : '',
            datum: entry.d ? fmt(entry.d) : '',
            strike: entry.sl || '',
            grund: entry.sg || '',
            bis: entry.se ? fmt(entry.se) : ''
        };
        return String(text || '').replace(/\{(\w+)\}/g, (match, key) => (util.has(vars, key) ? vars[key] : match));
    }

    const forumLine = (entry, tpl) => fillTemplate(entry.k === 'p' ? (entry.tu ? tpl.pt : tpl.p) : tpl[entry.k], entry);

    function forumText(tpl) {
        tpl = tpl || state.template;
        if (!state.forumLog.length) return '';
        return [tpl.h].concat(state.forumLog.map((entry) => forumLine(entry, tpl))).concat([tpl.f])
            .filter((line) => String(line || '').trim() !== '').join('\n');
    }

    /* Vorschau: ein Beispiel pro Eintragsart */
    function previewText(tpl) {
        const today = util.isoToday();
        const sample = [
            { k: 'p', n: 'Beispiel', f: 'corporal', r: 'sergeant', tu: '', d: today },
            { k: 'p', n: 'Beispiel', f: 'sergeant', r: 'staff-sergeant', tu: util.isoInDays(14), d: today },
            { k: 'd', n: 'Muster', f: 'corporal', r: 'lance-corporal', d: today },
            { k: 'tb', n: 'Beispiel', f: 'sergeant', r: 'sergeant', tu: today, d: today },
            { k: 'tv', n: 'Beispiel', f: 'sergeant', r: 'sergeant', tu: util.isoInDays(7), d: today },
            { k: 'tn', n: 'Muster', f: 'sergeant', r: 'corporal', d: today },
            { k: 's', n: 'Muster', f: 'lance-corporal', r: 'lance-corporal', d: today, sl: '1. Strike', sg: '§4.7', se: util.isoInDays(14) }
        ];
        return [tpl.h].concat(sample.map((entry) => forumLine(entry, tpl))).concat([tpl.f]).filter((l) => String(l || '').trim()).join('\n');
    }

    function renderForum() {
        const log = state.forumLog;
        const tpl = state.tplDraft || state.template;
        const preview = previewText(tpl);

        const textPanel = html`<section class="panel">
            <div class="panel-head"><div><h3>Text fürs Forum</h3><p>Entsteht aus dem Protokoll unten. Nach dem Posten das Protokoll leeren.</p></div>
                ${log.length ? html`<div class="pick"><button type="button" class="btn btn-sm btn-primary" data-copy-forum>${icon('copy')}Text kopieren</button><button type="button" class="btn btn-sm" data-clear-log>${icon('trash')}Protokoll leeren</button></div>` : ''}</div>
            <div class="panel-body">${log.length
                ? html`<textarea class="textarea forum-text" readonly aria-label="Forumstext">${forumText()}</textarea>`
                : html`<p class="muted">Noch nichts protokolliert. Beförderungen, Testzeit-Entscheidungen und Strikes landen hier automatisch.</p>`}</div>
        </section>`;

        const logPanel = html`<section class="panel">
            <div class="panel-head"><div><h3>Protokoll</h3><p>Nur für dich sichtbar. „Rückgängig“ stellt Karte, Werte und Beschreibung wieder her.</p></div></div>
            ${log.length ? log.map((entry, index) => html`<div class="entry">
                <span class="entry-name"><b>${entry.n}</b><span class="entry-sub">${KIND_LABEL[entry.k]} am ${fmt(entry.d)}</span></span>
                <span class="entry-what">${forumLine(entry, state.template)}</span>
                <span class="entry-side">
                    <button type="button" class="btn btn-xs" data-undo="${index}">${icon('undo')}Rückgängig</button>
                    <button type="button" class="btn btn-xs btn-ghost" data-drop="${index}" title="Nur aus dem Protokoll entfernen, an der Karte ändert sich nichts">Entfernen</button>
                </span>
            </div>`) : empty('Leer.', 'forum')}
            ${state.forumError ? html`<div class="panel-body"><p class="form-error">${state.forumError}</p></div>` : ''}
        </section>`;

        const tplPanel = html`<section class="panel">
            <div class="panel-head"><div><h3>Vorlage</h3><p>Gilt für alle auf diesem Board. Vorschau aktualisiert sich beim Tippen.</p></div></div>
            <div class="panel-body tpl">
                ${TEMPLATE_FIELDS.map(([key, label, wide]) => html`<label class="form-field${wide ? ' wide' : ''}"><span>${label}</span><input class="input input-sm" type="text" data-tpl="${key}" data-k="tpl-${key}" value="${tpl[key]}"></label>`)}
                <div class="wide form-field"><span>Platzhalter (Klick fügt ins zuletzt gewählte Feld ein)</span>
                    <div class="placeholders">${PLACEHOLDERS.map((name) => html`<button type="button" data-ph="${name}">{${name}}</button>`)}</div>
                    <span class="form-help">Kurzformen nutzen die Kürzel aus den Beförderungskriterien, z. B. SGT. <code>{strike}</code> <code>{grund}</code> <code>{bis}</code> gibt es nur beim Strike.</span>
                </div>
                <div class="wide form-field"><span>Vorschau mit Beispieldaten</span><div class="preview" id="tplPreview">${preview}</div></div>
                <div class="wide pick">
                    <button type="button" class="btn btn-primary btn-sm" data-save-tpl>Vorlage speichern</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-reset-tpl>Standard wiederherstellen</button>
                    <span class="tag wait" data-draft${state.tplDraft ? '' : raw(' hidden')}>Nicht gespeichert</span>
                </div>
            </div>
        </section>`;

        return html`${viewHead('Forumstext', 'Für den Beitrag nach der Besprechung.')}${textPanel}${logPanel}${tplPanel}`;
    }


    // ==================================================================
    // TRELLO-DATEN
    // ==================================================================

    async function loadForum() {
        try {
            const [log, tpl] = await Promise.all([t.get('board', 'private', 'ctForumLog', []), t.get('board', 'shared', 'ctForum', null)]);
            state.forumLog = Array.isArray(log) ? log : [];
            state.template = Object.assign({}, cfg.forumTemplate, tpl || {});
        } catch (error) {
            state.template = state.template || Object.assign({}, cfg.forumTemplate);
        }
    }

    async function saveLog(log) {
        if (JSON.stringify(log).length > LOG_LIMIT) {
            throw new Error('Das Protokoll ist voll. Kopiere den Forumstext und leere das Protokoll, dann geht es weiter.');
        }
        await t.set('board', 'private', 'ctForumLog', log);
        state.forumLog = log;
    }

    /* Trello liefert Checklisten im Power-Up nicht immer vollständig: ohne Prüfung -> "nicht lesbar" */
    function markUnverified(cards) {
        cards.forEach((card) => {
            const lists = card.checklists || [];
            const loaded = lists.reduce((sum, list) => sum + (Array.isArray(list.checkItems) ? list.checkItems.length : 0), 0);
            const expected = card.badges && typeof card.badges.checkItems === 'number' ? card.badges.checkItems : null;
            if (expected === null || expected !== loaded) lists.forEach((list) => { list.checkItems = undefined; });
        });
    }

    async function loadRest(cards) {
        Object.assign(state, { rest: 'ok', restError: '', limits: null, token: null, canWrite: false });
        const needs = CT.promo.needsChecklists(state.promo);

        if (!CT.rest.hasKey()) {
            state.rest = 'no-key';
            if (needs) markUnverified(cards);
            return;
        }

        try {
            const info = await CT.rest.tokenInfo(t);
            if (!info.token) {
                state.rest = 'unauthorized';
                if (needs) markUnverified(cards);
                return;
            }
            state.token = info.token;
            state.canWrite = info.write;

            try {
                const [checklists, lists] = await Promise.all([needs ? CT.rest.boardChecklists(t, info.token) : null, CT.rest.boardLists(t, info.token)]);
                if (checklists) {
                    const byCard = {};
                    checklists.forEach((list) => {
                        (byCard[list.idCard] = byCard[list.idCard] || []).push({ id: list.id, name: list.name, checkItems: Array.isArray(list.checkItems) ? list.checkItems : [] });
                    });
                    cards.forEach((card) => { card.checklists = byCard[card.id] || []; });
                }
                state.limits = {};
                (lists || []).forEach((list) => { state.limits[list.id] = typeof list.softLimit === 'number' && list.softLimit > 0 ? list.softLimit : null; });
            } catch (error) {
                if (error.status === 401 || error.status === 403) {
                    await CT.rest.clearToken(t);
                    Object.assign(state, { rest: 'unauthorized', token: null, canWrite: false });
                    if (needs) markUnverified(cards);
                    return;
                }
                throw error;
            }
        } catch (error) {
            console.error('CT Overview REST:', error);
            state.rest = 'error';
            state.restError = error.message || String(error);
            if (needs) markUnverified(cards);
        }
    }

    async function load() {
        if (state.loading) {
            state.reload = true;
            return;
        }
        state.loading = true;
        setRefreshing(true);
        if (!state.result) {
            els.loading.hidden = false;
            els.view.hidden = true;
        }

        try {
            const [rawSchema, cards, lists, rawPromo, board] = await Promise.all([
                t.get('board', 'shared', 'ctSchema', null),
                t.cards('id', 'name', 'idList', 'url', 'shortLink', 'labels', 'checklists', 'badges', 'desc'),
                t.lists('id', 'name'),
                t.get('board', 'shared', 'ctPromo', null),
                t.board('name', 'labels').catch(() => ({ labels: [] })),
                loadForum()
            ]);

            state.schema = CT.schema.decode(rawSchema);
            state.boardLabels = (board && board.labels) || [];
            if (board && board.name) els.boardName.textContent = board.name;
            state.promo = CT.promo.decode(rawPromo, state.schema, state.boardLabels);
            state.abbrIndex = CT.promo.abbrIndex(state.promo);

            await loadRest(cards || []);

            const monitored = {};
            CT.ladder.build(state.schema).forEach((rung) => { monitored[rung.listKey] = true; });
            const listKey = {};
            (lists || []).forEach((list) => { listKey[list.id] = util.normalize(list.name); });

            const values = {};
            await Promise.all((cards || []).filter((card) => monitored[listKey[card.idList]]).map((card) =>
                t.get(card.id, 'shared', 'characterData', {}).then((data) => { values[card.id] = CT.schema.extractValues(data); })));

            const result = CT.analysis.build({
                schema: state.schema, promo: state.promo, abbrIndex: state.abbrIndex,
                cards: cards || [], lists: lists || [], values, limits: state.limits
            });

            Object.assign(state, { result, ladder: result.ladder, headcount: result.headcount, strikeField: result.strikeField, lastUpdated: new Date() });

            els.error.hidden = true;
            els.loading.hidden = true;
            els.view.hidden = false;
            els.updated.textContent = 'Stand ' + CT.ui.formatTime(state.lastUpdated);
            render();

            // Mitgliederzahlen in "Allgemeines" mitziehen
            CT.sync.run(t);
        } catch (error) {
            console.error('CT Overview:', error);
            els.loading.hidden = true;
            els.error.hidden = false;
            els.error.innerHTML = html`${icon('alert')}<p><strong>Das CT Overview konnte nicht geladen werden:</strong> ${error.message || 'unbekannter Fehler'}. Mit „Aktualisieren“ erneut versuchen.</p>`;
            if (state.result) els.view.hidden = false;
        } finally {
            state.loading = false;
            setRefreshing(false);
            if (state.reload) {
                state.reload = false;
                load();
            }
        }
    }

    function setRefreshing(on) {
        els.refresh.disabled = on;
        els.refresh.classList.toggle('spin', on);
        els.refresh.innerHTML = html`${icon('refresh')}<span>Aktualisieren</span>`;
    }

    async function authorize(button) {
        if (!CT.rest.hasKey()) return;
        state.authError = '';
        button.disabled = true;
        button.textContent = 'Warte auf Trello…';
        try {
            await CT.rest.authorize(t);   // direkt aus dem Klick, sonst blockiert der Browser das Popup
            CT.ui.toast('Trello-Zugriff erteilt');
            await load();
        } catch (error) {
            console.error('CT Overview Autorisierung:', error);
            state.authError = error.message || 'Die Erlaubnis wurde nicht erteilt.';
            render();
        }
    }


    // ==================================================================
    // KARTE ÄNDERN
    // ==================================================================

    const readValues = (cardId) => t.get(cardId, 'shared', 'characterData', null).then((data) => CT.schema.extractValues(data));
    const writeValues = (cardId, values) => t.set(cardId, 'shared', 'characterData', CT.schema.wrapValues(values));

    function pickChanged(values) {
        const picked = {};
        CHANGED_KEYS.forEach((key) => { picked[key] = values[key] || ''; });
        return picked;
    }

    async function appendLog(entry, failText) {
        try {
            await saveLog(state.forumLog.concat([entry]));
            return entry;
        } catch (error) {
            state.forumError = failText ? failText + friendlyError(error) : error.message;
            return null;
        }
    }

    /*
     * Rang ändern (Befördern / Degradieren / Testzeit nicht bestanden)
     * 1. Karte verschieben  2. Werte (Rang, Position, letzte Beförderung = heute,
     * Testzeit) – scheitert das, Karte zurück  3. Beschreibung  4. Protokoll
     */
    async function changeRank(item, toId, opts) {
        const target = rungFor(toId);
        const up = rankIndexOf(toId) > rankIndexOf(item.rankId);
        const withTest = up && opts.test;

        if (!toId || toId === item.rankId) throw new Error('Bitte einen anderen Rang wählen.');
        if (!target || !target.listId) throw new Error('Für ' + rankLabel(toId) + ' gibt es keine passende Spalte auf dem Board.');
        if (!state.canWrite || !state.token) throw new Error('Zum Verschieben der Karte fehlt der Schreibzugriff. Erlaube ihn und versuche es erneut.');
        if (withTest && !util.parseIso(opts.testUntil)) throw new Error('Bitte ein Datum für die Testzeit wählen.');

        const cardId = item.card.id;
        const oldListId = item.card.idList;
        const moves = oldListId !== target.listId;
        const testUntil = withTest ? opts.testUntil : '';
        const today = util.isoToday();

        const before = await readValues(cardId);
        if (moves) await CT.rest.moveCard(state.token, cardId, target.listId);

        const next = Object.assign({}, before, { rank: toId, testUntil, promotion: today });
        const position = positionFor(toId);
        if (position) next.position = position;

        try {
            await writeValues(cardId, next);
        } catch (error) {
            if (moves) await CT.rest.moveCard(state.token, cardId, oldListId);
            throw error;
        }

        let descChange = null;
        try {
            const desc = await CT.rest.readDescription(state.token, cardId);
            const result = CT.text.applyRank(desc, cardId, item.rankId, toId, today, CT.text.descRanks(state.schema));
            if (result.change) {
                await CT.rest.writeDescription(state.token, cardId, result.desc);
                descChange = result.change;
            }
        } catch (error) {
            state.forumError = 'Beschreibung von ' + item.card.name + ' nicht angepasst: ' + friendlyError(error);
        }

        const entry = { k: opts.kind, c: cardId, n: item.card.name, f: item.rankId, r: toId, tu: testUntil, d: today, pv: { l: moves ? oldListId : null, v: pickChanged(before) } };
        if (descChange) entry.pv.ds = descChange;
        return appendLog(entry);
    }

    function rankWarnings(item, toId, mode) {
        const up = mode === 'up';
        const warnings = [];
        const target = rungFor(toId);
        const promotion = item.promotion;

        if (target && target.limit != null && target.count >= target.limit) {
            warnings.push('Rang voll: ' + target.label + ' ist schon ' + target.count + '/' + target.limit + ' belegt.');
        }

        if (up && promotion) {
            promotion.reasons.forEach((reason) => {
                if (reason.type === 'full') return;
                const text =
                    reason.type === 'strike' ? 'Strike auf der Karte: ' + reason.text :
                    reason.type === 'wait' ? 'Wartezeit nicht um: ' + reason.text :
                    reason.type === 'test' ? 'Testzeit läuft noch (' + reason.text + ')' :
                    reason.type === 'training' && promotion.missingTrainings.length ? '' :
                    reason.text;
                if (text) warnings.push(text + '.');
            });
            promotion.missingTrainings.forEach((name) => warnings.push('Fortbildung „' + name + '“ nicht absolviert.'));
            if (promotion.toId && toId !== promotion.toId && rankIndexOf(toId) > rankIndexOf(promotion.toId)) {
                warnings.push('Überspringt Ränge: Die Kriterien wurden nur für ' + rankLabel(promotion.toId) + ' geprüft.');
            }
        }

        dataProblems(item).forEach((problem) => warnings.push('Datenfehler: ' + problem.text + '.'));
        return warnings.filter((text, index, all) => all.indexOf(text) === index);
    }

    function confirmRankChange(item, toId, mode) {
        const warnings = rankWarnings(item, toId, mode);
        if (!warnings.length) return Promise.resolve(true);
        const verb = mode === 'up' ? 'befördern' : 'degradieren';
        return CT.ui.confirm({
            kicker: 'Achtung!', kickerKind: 'warn',
            title: item.card.name + ' zum ' + rankLabel(toId) + ' ' + verb + '?',
            warnings, no: 'Nein, abbrechen', yes: 'Ja, trotzdem ' + verb, kind: mode === 'up' ? 'primary' : 'danger'
        });
    }

    async function changeTest(item, kind, newDate) {
        const before = await readValues(item.card.id);
        await writeValues(item.card.id, Object.assign({}, before, { testUntil: newDate || '' }));
        return appendLog({
            k: kind, c: item.card.id, n: item.card.name, f: item.rankId, r: item.rankId,
            tu: kind === 'tv' ? newDate : (before.testUntil || ''), d: util.isoToday(),
            pv: { l: null, v: pickChanged(before) }
        });
    }


    // ---------- Strikes ----------

    /* Label für Stufe 1/2/3 – bevorzugt die in den Einstellungen gewählten */
    function strikeLabelFor(level) {
        const pattern = new RegExp('^\\s*' + level + '\\.?\\s*strike', 'i');
        const chosen = (state.promo && state.promo.strikeLabels) || [];
        const labels = state.boardLabels.filter((label) => pattern.test(label.name || ''));
        return labels.find((label) => chosen.includes(label.id)) || labels[0] || null;
    }

    function askStrike(item) {
        const levels = cfg.strikes.levels;
        const current = item.strikeLevel || 0;
        let level = Math.min(levels[levels.length - 1], current + 1);
        const missing = levels.filter((n) => !strikeLabelFor(n));

        const body = html`
            ${current ? html`<p class="hint">Hat aktuell den ${current}. Strike${item.strike && item.strike.end ? ' bis ' + fmt(item.strike.end) : ''}. Er wird ersetzt.</p>` : ''}
            <div class="form-field"><span>Stufe</span><div class="segment" role="radiogroup">${levels.map((n) =>
                html`<button type="button" data-level="${n}" aria-pressed="${n === level ? 'true' : 'false'}"${strikeLabelFor(n) ? '' : raw(' disabled title="Label fehlt auf dem Board"')}>${n}. Strike</button>`)}</div>
                <span class="form-help" data-hint>${cfg.strikes.hints[level] || ''}</span></div>
            <label class="form-field"><span>Grund</span><input class="input" type="text" name="reason" maxlength="120" placeholder="z. B. §4.7" autofocus></label>
            <div class="form-field"><span>Bis</span><div class="pick"><input class="input input-sm" type="date" name="end" value="${util.isoInDays(cfg.strikes.defaultDays)}">
                ${[7, 14, 30].map((d) => html`<button type="button" class="btn btn-xs" data-days="${d}">${d} Tage</button>`)}</div></div>
            ${missing.length ? html`<p class="hint">Auf dem Board fehlt ein Label für: ${missing.map((n) => n + '. Strike').join(', ')}.</p>` : ''}
            <p class="form-error" data-error hidden></p>`;

        return CT.ui.dialog({
            form: true,
            kicker: 'Strike vergeben', kickerKind: 'danger',
            title: item.card.name + (rankLabel(item.rankId) ? ' · ' + rankLabel(item.rankId) : ''),
            body,
            buttons: [{ label: 'Abbrechen', value: null }, { label: 'Strike vergeben', kind: 'danger', submit: true }],
            init(box) {
                box.addEventListener('click', (event) => {
                    const levelButton = event.target.closest('[data-level]');
                    const daysButton = event.target.closest('[data-days]');
                    if (levelButton) {
                        level = +levelButton.getAttribute('data-level');
                        box.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-pressed', String(b === levelButton)));
                        box.querySelector('[data-hint]').textContent = cfg.strikes.hints[level] || '';
                    }
                    if (daysButton) box.querySelector('[name="end"]').value = util.isoInDays(+daysButton.getAttribute('data-days'));
                });
            },
            onSubmit(box) {
                const reason = box.querySelector('[name="reason"]').value.replace(/\s+/g, ' ').trim();
                const end = box.querySelector('[name="end"]').value;
                const error = !reason ? 'Bitte einen Grund eintragen.'
                    : !util.parseIso(end) || end < util.isoToday() ? 'Bitte ein Datum ab heute wählen.'
                    : !strikeLabelFor(level) ? 'Für den ' + level + '. Strike gibt es kein Label auf dem Board.' : '';
                if (error) {
                    const box2 = box.querySelector('[data-error]');
                    box2.textContent = error;
                    box2.hidden = false;
                    if (!reason) box.querySelector('[name="reason"]').focus();
                    return false;
                }
                return { level, reason, end };
            }
        });
    }

    async function giveStrike(item, choice) {
        if (!state.canWrite || !state.token) throw new Error('Zum Vergeben eines Strikes fehlt der Schreibzugriff.');

        const label = strikeLabelFor(choice.level);
        const present = (item.card.labels || []).filter((l) => CT.analysis.isStrikeLabel(state.promo, l));
        const had = present.some((l) => l.id === label.id);
        const old = present.filter((l) => l.id !== label.id);
        const fieldId = state.strikeField ? state.strikeField.id : null;
        const today = util.isoToday();
        let before = {};

        try {
            await Promise.all(old.map((l) => CT.rest.removeLabel(state.token, item.card.id, l.id)));
            await CT.rest.addLabel(state.token, item.card.id, label.id);

            const values = await readValues(item.card.id);
            before = { end: fieldId ? values[fieldId] || '' : '', reason: values.strikeReason || '' };
            const next = Object.assign({}, values, { strikeReason: choice.reason });
            if (fieldId) next[fieldId] = choice.end;
            await writeValues(item.card.id, next);

            const desc = await CT.rest.readDescription(state.token, item.card.id);
            let updated = desc;
            present.forEach((l) => { updated = CT.text.updateStrikeHistory(updated, l.name || 'Strike', '', 'replaced', CT.text.germanDate(today)); });
            updated = CT.text.updateStrikeHistory(updated, label.name, CT.text.germanDate(choice.end), 'active', CT.text.germanDate(today), choice.reason);
            if (updated !== desc) await CT.rest.writeDescription(state.token, item.card.id, updated);
        } catch (error) {
            state.forumError = 'Strike für ' + item.card.name + ' teilweise nicht eingetragen: ' + friendlyError(error);
            throw error;
        }

        return appendLog({
            k: 's', c: item.card.id, n: item.card.name, f: item.rankId, r: item.rankId, d: today,
            sl: label.name, sg: choice.reason, se: choice.end,
            pv: { add: label.id, had: had ? 1 : 0, rm: old.map((l) => l.id), rmn: present.map((l) => l.name), end: before.end, sr: before.reason }
        }, 'Strike vergeben, aber nicht im Forumstext gespeichert: ');
    }

    async function undoStrike(entry) {
        if (!state.canWrite || !state.token) throw new Error('Zum Zurücknehmen fehlt der Schreibzugriff.');
        const pv = entry.pv || {};
        const fieldId = state.strikeField ? state.strikeField.id : null;

        if (!pv.had) await CT.rest.removeLabel(state.token, entry.c, pv.add);
        await Promise.all((pv.rm || []).map((id) => CT.rest.addLabel(state.token, entry.c, id)));

        const values = await readValues(entry.c);
        const next = Object.assign({}, values, { strikeReason: pv.sr || '' });
        if (fieldId) next[fieldId] = pv.end || '';
        await writeValues(entry.c, next);

        const desc = await CT.rest.readDescription(state.token, entry.c);
        const restored = CT.text.undoStrikeHistory(desc, entry);
        if (restored !== desc) await CT.rest.writeDescription(state.token, entry.c, restored);
    }

    async function undo(index) {
        const entry = state.forumLog[index];
        if (!entry) return;

        if (entry.k === 's') {
            await undoStrike(entry);
        } else {
            if (entry.pv && entry.pv.l) {
                if (!state.canWrite || !state.token) throw new Error('Zum Zurückschieben der Karte fehlt der Schreibzugriff.');
                await CT.rest.moveCard(state.token, entry.c, entry.pv.l);
            }
            const values = await readValues(entry.c);
            CHANGED_KEYS.forEach((key) => { values[key] = (entry.pv && entry.pv.v && entry.pv.v[key]) || ''; });
            await writeValues(entry.c, values);

            if (entry.pv && entry.pv.ds) {
                try {
                    const desc = await CT.rest.readDescription(state.token, entry.c);
                    const restored = CT.text.undoRank(desc, entry.pv.ds, CT.text.descRanks(state.schema));
                    if (restored !== desc) await CT.rest.writeDescription(state.token, entry.c, restored);
                } catch (error) {
                    state.forumError = 'Beschreibung von ' + entry.n + ' nicht zurückgesetzt: ' + friendlyError(error);
                }
            }
        }

        const log = state.forumLog.slice();
        log.splice(index, 1);
        await saveLog(log);
    }

    /* Rückgängig per Toast: Eintrag im (neu geladenen) Protokoll wiederfinden */
    function undoEntry(entry) {
        let index = -1;
        for (let i = state.forumLog.length - 1; i >= 0; i--) {
            const e = state.forumLog[i];
            if (e.c === entry.c && e.k === entry.k && e.d === entry.d && e.r === entry.r) { index = i; break; }
        }
        if (index === -1) return CT.ui.toast('Eintrag ist nicht mehr im Protokoll.', { kind: 'error' });
        runAction(() => undo(index), 'Rückgängig gemacht', false);
    }

    async function runAction(task, success, offerUndo) {
        if (state.action) {
            state.action.busy = true;
            state.action.error = '';
        }
        state.forumError = '';
        render();

        try {
            const entry = await task();
            state.action = null;
            await load();
            if (success) {
                CT.ui.toast(success, entry && offerUndo !== false ? { action: { label: 'Rückgängig', run: () => undoEntry(entry) } } : {});
            }
            if (state.forumError) CT.ui.toast(state.forumError, { kind: 'error', duration: 7000 });
        } catch (error) {
            console.error('CT Overview Aktion:', error);
            const message = friendlyError(error);
            if (state.action) {
                state.action.busy = false;
                state.action.error = message;
            } else {
                state.forumError = message;
                CT.ui.toast(message, { kind: 'error', duration: 7000 });
            }
            render();
        }
    }


    // ==================================================================
    // VORLAGE
    // ==================================================================

    function readTemplateInputs() {
        const tpl = Object.assign({}, state.template);
        els.view.querySelectorAll('[data-tpl]').forEach((input) => { tpl[input.getAttribute('data-tpl')] = input.value; });
        return tpl;
    }

    async function saveTemplate(tpl, button) {
        await CT.ui.busy(button, 'Speichere…', async () => {
            try {
                // Board-Daten teilen sich 4096 Zeichen mit Feldern und Kriterien
                const shared = await t.get('board', 'shared');
                if (JSON.stringify(Object.assign({}, shared || {}, { ctForum: tpl })).length > BOARD_LIMIT) {
                    throw new Error('Die Vorlage ist zu lang für den Speicher des Boards. Bitte kürzen.');
                }
                await t.set('board', 'shared', 'ctForum', tpl);
                state.template = tpl;
                state.tplDraft = null;
                CT.ui.toast('Vorlage gespeichert');
            } catch (error) {
                CT.ui.toast(error.message || 'Speichern fehlgeschlagen', { kind: 'error' });
            }
        });
        render();
    }


    // ==================================================================
    // EREIGNISSE
    // ==================================================================

    function openRankAction(cardId, mode) {
        const item = findItem(cardId);
        if (!item) return;
        if (actionOpen(item, 'rank') && state.action.mode === mode) {
            state.action = null;
            return render();
        }
        const choices = rankChoices(item, mode === 'up' ? 'up' : 'down');
        if (!choices.length) return;
        state.action = { type: 'rank', mode, cardId, toId: choices[0], test: false, testUntil: util.isoInDays(14) };
        render();
    }

    let lastTplInput = null;

    els.view.addEventListener('click', async (event) => {
        const target = event.target;
        let el;

        if ((el = target.closest('[data-go]'))) {
            const view = el.getAttribute('data-go');
            return go(view, view === 'people' ? { rank: null, filter: 'all' } : {});
        }
        if ((el = target.closest('[data-rank]'))) return go('people', { rank: el.getAttribute('data-rank'), filter: 'all' });
        if ((el = target.closest('[data-people-filter]'))) {
            state.rankFilter = null;
            state.peopleFilter = el.getAttribute('data-people-filter');
            return render();
        }
        if (target.closest('[data-clear-rank]')) { state.rankFilter = null; return render(); }
        if (target.closest('[data-reset]')) {
            Object.assign(state, { rankFilter: null, peopleFilter: 'all', search: '' });
            els.search.value = '';
            return render();
        }
        if (target.closest('[data-csv]')) return exportCsv();

        // ---------- Befördern / Rang ändern ----------
        if ((el = target.closest('[data-promote]'))) {
            const item = findItem(el.getAttribute('data-promote'));
            if (!item) return;
            if (actionOpen(item, 'rank')) { state.action = null; return render(); }
            state.action = { type: 'rank', mode: 'up', fixed: true, cardId: item.card.id, toId: item.promotion.toId, test: false, testUntil: util.isoInDays(14) };
            return render();
        }
        if (target.closest('[data-test-toggle]')) {
            state.action.test = target.checked;
            return render();
        }
        if ((el = target.closest('[data-test-days]'))) {
            const base = state.action.type === 'extend' ? state.action.base : util.isoToday();
            state.action.testUntil = util.isoInDays(Number(el.getAttribute('data-test-days')), base);
            return render();
        }
        if (target.closest('[data-cancel]')) { state.action = null; return render(); }
        if ((el = target.closest('[data-rank-open]'))) return openRankAction(el.getAttribute('data-id'), el.getAttribute('data-rank-open'));
        if ((el = target.closest('[data-test-fail]'))) return openRankAction(el.getAttribute('data-test-fail'), 'fail');
        if (target.closest('[data-confirm-rank]')) {
            const action = state.action;
            const item = action && findItem(action.cardId);
            if (!item) return;
            const ok = await confirmRankChange(item, action.toId, action.mode === 'up' ? 'up' : 'down');
            if (!ok || state.action !== action) return;
            const mode = RANK_MODES[action.mode];
            return runAction(() => changeRank(item, action.toId, { kind: mode.kind, test: action.mode === 'up' && action.test, testUntil: action.testUntil }),
                item.card.name + ' zum ' + rankLabel(action.toId) + ' ' + mode.done);
        }

        // ---------- Strike ----------
        if ((el = target.closest('[data-strike-open]'))) {
            const item = findItem(el.getAttribute('data-strike-open'));
            if (!item) return;
            const choice = await askStrike(item);
            if (choice) {
                state.action = null;
                runAction(() => giveStrike(item, choice), item.card.name + ' hat den ' + choice.level + '. Strike erhalten');
            }
            return;
        }
        if ((el = target.closest('[data-strike-tab]'))) { state.strikeTab = el.getAttribute('data-strike-tab'); return render(); }
        if ((el = target.closest('[data-strike-range]'))) { state.strikeRange = el.getAttribute('data-strike-range'); return render(); }

        // ---------- Testzeit ----------
        if ((el = target.closest('[data-test-pass]'))) {
            const item = findItem(el.getAttribute('data-test-pass'));
            state.action = null;
            if (item) runAction(() => changeTest(item, 'tb', ''), item.card.name + ': Testzeit bestanden');
            return;
        }
        if ((el = target.closest('[data-test-extend]'))) {
            const item = findItem(el.getAttribute('data-test-extend'));
            if (!item) return;
            const current = item.values.testUntil;
            const base = util.parseIso(current) && current > util.isoToday() ? current : util.isoToday();
            state.action = { type: 'extend', cardId: item.card.id, base, testUntil: util.isoInDays(7, base) };
            return render();
        }
        if (target.closest('[data-confirm-extend]')) {
            const item = findItem(state.action.cardId);
            if (!util.parseIso(state.action.testUntil)) {
                state.action.error = 'Bitte ein Datum wählen.';
                return render();
            }
            if (item) runAction(() => changeTest(item, 'tv', state.action.testUntil), 'Testzeit von ' + item.card.name + ' bis ' + fmt(state.action.testUntil) + ' verlängert');
            return;
        }

        // ---------- Forumstext ----------
        if ((el = target.closest('[data-copy-forum]'))) {
            try {
                await CT.ui.copyText(forumText());
                CT.ui.toast('Forumstext kopiert');
            } catch (error) {
                CT.ui.toast('Kopieren fehlgeschlagen – bitte manuell markieren.', { kind: 'error' });
            }
            return;
        }
        if (target.closest('[data-clear-log]')) {
            const ok = await CT.ui.confirm({ title: 'Protokoll leeren?', text: 'Alle ' + state.forumLog.length + ' Einträge verschwinden aus dem Protokoll. An den Karten ändert sich nichts, „Rückgängig“ ist danach aber nicht mehr möglich.', yes: 'Protokoll leeren', kind: 'danger' });
            if (!ok) return;
            try {
                await saveLog([]);
                CT.ui.toast('Protokoll geleert');
            } catch (error) {
                CT.ui.toast(error.message, { kind: 'error' });
            }
            return render();
        }
        if ((el = target.closest('[data-undo]'))) {
            state.action = null;
            return runAction(() => undo(Number(el.getAttribute('data-undo'))), 'Rückgängig gemacht', false);
        }
        if ((el = target.closest('[data-drop]'))) {
            const log = state.forumLog.slice();
            log.splice(Number(el.getAttribute('data-drop')), 1);
            try { await saveLog(log); } catch (error) { CT.ui.toast(error.message, { kind: 'error' }); }
            return render();
        }
        if ((el = target.closest('[data-ph]'))) {
            const input = lastTplInput && lastTplInput.isConnected ? lastTplInput : els.view.querySelector('[data-tpl="p"]');
            const text = '{' + el.getAttribute('data-ph') + '}';
            const pos = input.selectionStart == null ? input.value.length : input.selectionStart;
            input.value = input.value.slice(0, pos) + text + input.value.slice(input.selectionEnd == null ? pos : input.selectionEnd);
            input.focus();
            input.setSelectionRange(pos + text.length, pos + text.length);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            return;
        }
        if ((el = target.closest('[data-save-tpl]'))) return saveTemplate(readTemplateInputs(), el);
        if ((el = target.closest('[data-reset-tpl]'))) {
            const ok = await CT.ui.confirm({ title: 'Standardvorlage wiederherstellen?', text: 'Die Vorlage gilt für alle auf diesem Board.', yes: 'Wiederherstellen' });
            if (ok) saveTemplate(Object.assign({}, cfg.forumTemplate), el);
            return;
        }

        if (target.closest('[data-action-panel]')) return;

        // ---------- Karte öffnen ----------
        if ((el = target.closest('[data-card]')) && !target.closest('.row-actions')) {
            event.preventDefault();
            const item = findItem(el.getAttribute('data-card'));
            if (item) openCard(item.card);
        }
    });

    els.view.addEventListener('change', (event) => {
        if (!state.action) return;
        if (event.target.matches('[data-test-date]')) {
            state.action.testUntil = event.target.value;
            render();
        }
        if (event.target.matches('[data-rank-target]')) {
            state.action.toId = event.target.value;
            state.action.error = '';
            render();
        }
    });

    // Vorlage: Live-Vorschau ohne Neuaufbau (Fokus bleibt)
    els.view.addEventListener('input', (event) => {
        if (!event.target.matches('[data-tpl]')) return;
        lastTplInput = event.target;
        state.tplDraft = readTemplateInputs();
        const preview = document.getElementById('tplPreview');
        if (preview) preview.textContent = previewText(state.tplDraft);
        const draft = els.view.querySelector('[data-draft]');
        if (draft) draft.hidden = false;
    });
    els.view.addEventListener('focusin', (event) => {
        if (event.target.matches('[data-tpl]')) lastTplInput = event.target;
    });

    els.view.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' || event.target.closest('button, input, select, textarea, a, summary')) return;
        const row = event.target.closest('[role="button"], tr.person');
        if (row) {
            event.preventDefault();
            row.click();
        }
    });

    document.addEventListener('click', (event) => {
        const button = event.target.closest('[data-authorize]');
        if (button) authorize(button);
    });

    els.search.addEventListener('input', CT.ui.debounce(() => {
        state.search = els.search.value;
        render();
    }, 120));

    els.refresh.addEventListener('click', () => load());

    // Tastatur: / Suche · 1–7 Ansicht · R neu laden · Esc schließt Aktionsfeld
    document.addEventListener('keydown', (event) => {
        if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
        const typing = event.target.closest('input, textarea, select, [contenteditable]');
        if (document.querySelector('.ct-overlay')) return;

        if (event.key === 'Escape') {
            if (typing === els.search && els.search.value) {
                els.search.value = '';
                state.search = '';
                render();
            } else if (state.action && !state.action.busy) {
                state.action = null;
                render();
            }
            return;
        }
        if (typing) return;
        if (event.key === '/') {
            event.preventDefault();
            els.search.focus();
            els.search.select();
        } else if (/^[1-7]$/.test(event.key)) {
            go(KEY_VIEWS[+event.key - 1]);
        } else if (event.key === 'r' || event.key === 'R') {
            load();
        }
    });

    // Automatisch aktualisieren – nicht, während eine Aktion offen ist oder getippt wird
    setInterval(() => {
        const active = document.activeElement;
        const editing = state.action || state.tplDraft || document.querySelector('.ct-overlay') ||
            (active && active.matches && active.matches('[data-tpl], textarea, #search'));
        if (!document.hidden && !editing) load();
    }, cfg.overview.autoRefreshMs);


    // ==================================================================
    // START
    // ==================================================================

    CT.ui.theme(t);
    document.getElementById('brandMark').innerHTML = String(icon('star'));
    document.getElementById('searchIcon').innerHTML = String(icon('search'));
    setRefreshing(false);

    const saved = CT.ui.store.get('ctView', 'start');
    state.view = VIEWS.includes(saved) ? saved : 'start';
    state.promoOpen = PROMO_VIEWS.includes(state.view);

    load();
})();
