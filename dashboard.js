/*
 * CT Overview – Dashboard für das Clone-Trooper-Board.
 *
 * Aufbau dieser Datei:
 *   1. Kopf: Trello-Client, Konstanten, Zustand
 *   2. Datenschicht: Karten lesen und auswerten
 *      (Pflichtfelder, Plausibilität, Testzeit, IDs, Beförderung)
 *   3. Oberfläche: Seitenmenü mit Übersicht, Beförderungen, Testzeiten,
 *      Daten prüfen, Personal und Forumstext
 */

// appKey wird für t.getRestApi() gebraucht (Checklisten, Listenlimits)
var t =
    window.TrelloPowerUp.iframe(

        window.CT_TRELLO_APP_KEY

            ? {
                appKey: window.CT_TRELLO_APP_KEY,
                appName: window.CT_TRELLO_APP_NAME || 'CT Fields'
            }

            : undefined
    );


// ======================================================
// ÜBERWACHTE SPALTEN
// ======================================================

const MONITORED_LISTS = CTRules.monitored;
const MEMBER_LISTS = CTRules.members;

var AUTO_REFRESH_MS =
    60000;


// ======================================================
// ZUSTAND
// ======================================================

var state = {

    loading: false,

    schema: null,

    result: null,

    ladder: [],

    lastUpdated: null,

    search: '',

    // aktuelle Ansicht im Seitenmenü
    view: 'start',

    // Untermenü "Beförderungen" aufgeklappt
    promoOpen: false,

    // Strikes: 'current' | 'history', Zeitraum im Verlauf: '3m' | 'all'
    strikeTab: 'current',

    strikeRange: '3m',

    // Personal: Filter und Rangfilter
    peopleFilter: 'all',

    rankFilter: null,

    // offene Aktion: { type: 'promote' | 'extend', cardId, ... }
    action: null,

    promo: null,

    abbrIndex: {},

    // REST: 'ok' | 'unauthorized' | 'no-key' | 'error'
    rest: 'ok',

    restError: '',

    token: null,

    // Token mit Schreibrecht (Karten verschieben)
    canWrite: false,

    // listId -> Listenlimit (oder null)
    limits: null,

    // Forumstext
    forumLog: [],

    template: null,

    forumError: '',

    authError: '',

    tplMessage: ''
};


const {list:normalizeListName, values:getStoredValues, field:getField, date:parseDate,
    format:formatDate, color:getCtColorHex, missing:getMissingFields, issues:getPlausibilityIssues} = CTRules;
const hasValue = value => String(value ?? '').trim().length > 0;
function escapeHtml(value) {
    return String(value ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;')
        .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
}
function getToday() {
    const today = new Date();
    today.setHours(0,0,0,0);
    return today;
}
function formatTime(date) {
    return date.toLocaleTimeString('de-AT',{hour:'2-digit',minute:'2-digit'});
}

function getTestStatus(value) {

    var date =
        parseDate(
            value
        );


    if (!date) {

        return null;

    }


    var difference =
        Math.round(

            (
                date.getTime() -
                getToday().getTime()
            )

            /

            86400000

        );


    if (
        difference < 0
    ) {

        return {
            id:
                'expired',

            label:
                'Abgelaufen',

            days:
                difference
        };

    }


    if (
        difference <=
        3
    ) {

        return {
            id:
                'soon',

            label:
                'Läuft bald ab',

            days:
                difference
        };

    }


    return {
        id:
            'running',

        label:
            'Läuft',

        days:
            difference
    };
}


// ======================================================
// CT FARBEN
// ======================================================

async function openCard(card) {
    try {
        await t.showCard(card.shortLink || card.id);
        await t.closeModal();
    } catch (error) { CTUI.toast('Karte konnte nicht geöffnet werden.'); }
}

async function analyze(schema, cards, lists) {
    const byId = new Map(lists.map(l => [l.id, {...l, normalized:normalizeListName(l.name)}]));
    const relevant = cards.filter(c => MONITORED_LISTS.includes(byId.get(c.idList)?.normalized));
    const items = await Promise.all(relevant.map(async card => ({
        card, list:byId.get(card.idList),
        values:getStoredValues(await t.get(card.id,'shared','characterData',{}))
    })));
    return buildResult(schema,items);
}

async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return; } catch {}
    const area = document.createElement('textarea');
    area.value=text;
    area.style.cssText='position:fixed;top:0;left:0;opacity:0';
    document.body.append(area);
    try {
        area.select();
        if (!document.execCommand('copy')) throw new Error('Kopieren fehlgeschlagen');
    } finally { area.remove(); }
}

function promoNeedsChecklists() {

    return !!(
        state.promo &&
        state.promo.ranks.some(function (rank) {
            return rank.on && rank.training;
        })
    );
}


function markUnverifiedChecklists(cards) {

    cards.forEach(function (card) {

        var lists =
            card.checklists || [];


        var loaded =
            lists.reduce(function (sum, list) {

                return sum + (
                    Array.isArray(list.checkItems)
                        ? list.checkItems.length
                        : 0
                );

            }, 0);


        var expected =
            card.badges &&
            typeof card.badges.checkItems === 'number'

                ? card.badges.checkItems

                : null;


        if (
            expected === null ||
            expected !== loaded
        ) {

            lists.forEach(function (list) {
                list.checkItems = undefined;
            });
        }
    });
}


// ======================================================
// ======================================================
//
//   OBERFLÄCHE
//
//   Seitenmenü links, gewählte Ansicht rechts.
//   Ansichten: Übersicht, Beförderungen (Möglich,
//   Rang voll, Bald möglich, Blockiert), Testzeiten,
//   Daten prüfen, Personal, Forumstext.
//
// ======================================================
// ======================================================


var els = {
    summary: document.getElementById('summary'),
    nav: document.getElementById('nav'),
    search: document.getElementById('search'),
    refresh: document.getElementById('refresh'),
    updated: document.getElementById('updated'),
    notices: document.getElementById('notices'),
    loading: document.getElementById('loading'),
    error: document.getElementById('error'),
    content: document.getElementById('content')
};


var PROMO_VIEWS = ['ready', 'full', 'soon', 'blocked'];

var CHANGED_KEYS = ['rank', 'promotion', 'position', 'testUntil'];

// Position, die nach einer Beförderung zum Rang passt
const POSITION_BY_RANK = CTRules.positions;

var DEFAULT_TEMPLATE = {
    h: '[list]',
    p: '[*] {rangAlt} {name} wurde zum {rangNeu} befördert',
    pt: '[*] {rangAlt} {name} wurde zum {rangNeu} befördert und erhält eine Testzeit bis zum {testzeit}',
    tb: '[*] {rang} {name} hat die Testzeit bestanden',
    tv: '[*] {rang} {name} erhält eine Verlängerung der Testzeit bis zum {testzeit}',
    tn: '[*] {rangAlt} {name} hat die Testzeit nicht bestanden und wurde zum {rangNeu} degradiert',
    d: '[*] {rangAlt} {name} wurde zum {rangNeu} degradiert',
    s: '[~] {rangKurz} {name} erhält seinen {strike} wegen {grund}',
    f: '[/list]'
};


// Rang ändern: Befördern / Degradieren aus Personal, Testzeit nicht bestanden
var RANK_MODES = {
    up:   { title: ' befördern', button: 'Befördern', busy: 'Wird befördert…', kind: 'p' },
    down: { title: ' degradieren', button: 'Degradieren', busy: 'Wird degradiert…', kind: 'd' },
    fail: { title: ': Testzeit nicht bestanden', button: 'Degradieren', busy: 'Wird degradiert…', kind: 'tn' }
};


// ======================================================
// Lokale Wahl vor Board-Design vor Systemeinstellung.
CTUI.init(t);

function h(text) {
    return escapeHtml(text == null ? '' : String(text));
}


function tag(text, kind, title) {

    return (
        '<span class="tag ' + (kind || '') + '"' +
        (title ? ' title="' + h(title) + '"' : '') +
        '>' + h(text) + '</span>'
    );
}


function shortDate(value) {

    var date = parseDate(value);

    if (!date) {
        return '';
    }

    return (
        String(date.getDate()).padStart(2, '0') + '.' +
        String(date.getMonth() + 1).padStart(2, '0') + '.'
    );
}


function isoDate(date) {

    return (
        date.getFullYear() + '-' +
        String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0')
    );
}


function isoToday() {
    return isoDate(getToday());
}


function isoInDays(days) {

    var date = getToday();

    date.setDate(date.getDate() + days);

    return isoDate(date);
}


function daysSince(value) {

    var date = parseDate(value);

    if (!date) {
        return null;
    }

    return Math.round((getToday().getTime() - date.getTime()) / 86400000);
}


function plural(count, one, many) {
    return count + ' ' + (count === 1 ? one : many);
}


function rankOption(rankId) {

    var field = state.schema ? getField(state.schema, 'rank') : null;

    return field && (field.options || []).find(function (option) {
        return option.id === rankId;
    });
}


function rankColor(rankId) {

    var option = rankOption(rankId);

    return option ? getCtColorHex(option.color) : '';
}


function rankLabel(rankId) {

    if (rankId === 'private-first-class') {
        return 'Interessent';
    }

    var option = rankOption(rankId);

    return option ? option.label : '';
}


function rankIndexOf(rankId) {

    var field = state.schema ? getField(state.schema, 'rank') : null;

    return field
        ? (field.options || []).findIndex(function (option) {
            return option.id === rankId;
        })
        : -1;
}


function abbr(rankId) {

    var rank = state.promo && state.promo.ranks.find(function (item) {
        return item.id === rankId;
    });

    return (rank && ctSplitAbbr(rank.abbr)[0]) || rankLabel(rankId);
}


function optionLabel(fieldId, value) {

    var field = state.schema ? getField(state.schema, fieldId) : null;

    if (!field || !value) {
        return '';
    }

    var id = ctNormalizeValue(field, value);

    var option = (field.options || []).find(function (item) {
        return item.id === id;
    });

    return option ? option.label : String(value);
}


function dataProblems(item) {

    return item.problems.filter(function (problem) {
        return !/^test-/.test(problem.kind || '');
    });
}


function findItem(cardId) {

    return state.result && state.result.items.find(function (item) {
        return item.card.id === cardId;
    });
}


function rungFor(rankId) {

    return state.ladder.find(function (rung) {
        return rung.rankId === rankId;
    });
}


function sortByRankDesc(a, b) {

    return (
        rankIndexOf(b.rankId) - rankIndexOf(a.rankId) ||
        String(a.card.name).localeCompare(String(b.card.name), 'de')
    );
}


// Position, die zum Rang passt – '' wenn es keine passende Option gibt
function positionFor(rankId) {

    var position = POSITION_BY_RANK[rankId];
    var field = state.schema ? getField(state.schema, 'position') : null;

    return field && position && (field.options || []).some(function (option) { return option.id === position; })
        ? position
        : '';
}


// Mögliche Zielränge nach oben bzw. unten, nächster Rang zuerst (ohne High General)
function rankChoices(item, dir) {

    var ids = (state.ladder || []).slice().reverse().map(function (rung) {
        return rung.rankId;
    });

    var index = ids.indexOf(item.rankId);

    if (index === -1) {
        return [];
    }

    return dir === 'up'
        ? ids.slice(index + 1)
        : ids.slice(0, index).reverse();
}


function stepHtml(fromId, toId) {

    return (
        '<span class="step">' + h(rankLabel(fromId)) +
        '<span class="arrow" aria-label="zu">→</span>' +
        h(rankLabel(toId)) + '</span>'
    );
}


function storageGet(key) {

    try {
        return window.localStorage.getItem(key);
    } catch (error) {
        return null;
    }
}


function storageSet(key, value) {

    try {
        window.localStorage.setItem(key, value);
    } catch (error) {
        // Ohne Speicher: kein Merken der Ansicht
    }
}


// ======================================================
// TRELLO-REST: CHECKLISTEN + LISTENLIMITS
// ======================================================

/*
 * state.rest:     'ok' | 'unauthorized' | 'no-key' | 'error'
 * state.canWrite: Token mit Schreibrecht vorhanden (Karten verschieben)
 */

function loadRestData(cards) {

    state.rest = 'ok';
    state.restError = '';
    state.limits = null;
    state.token = null;
    state.canWrite = false;


    var needsChecklists = promoNeedsChecklists();


    if (!window.CT_TRELLO_APP_KEY) {

        state.rest = 'no-key';

        if (needsChecklists) {
            markUnverifiedChecklists(cards);
        }

        return Promise.resolve();
    }


    return ctRestGetTokenInfo(t)

    .then(function (info) {

        if (!info.token) {

            state.rest = 'unauthorized';

            if (needsChecklists) {
                markUnverifiedChecklists(cards);
            }

            return;
        }


        state.token = info.token;
        state.canWrite = info.write;


        return Promise.all([

            needsChecklists ? ctRestFetchBoardChecklists(t, info.token, cards) : null,

            ctRestFetchBoardLists(t, info.token)

        ])

        .then(function (values) {

            if (values[0]) {

                var byCard = {};

                values[0].forEach(function (list) {

                    if (!byCard[list.idCard]) {
                        byCard[list.idCard] = [];
                    }

                    byCard[list.idCard].push({
                        id: list.id,
                        name: list.name,
                        checkItems: list.checkItems
                    });
                });

                cards.forEach(function (card) {
                    card.checklists = byCard[card.id] || [];
                });
            }


            state.limits = {};

            (values[1] || []).forEach(function (list) {

                state.limits[list.id] =
                    typeof list.softLimit === 'number' && list.softLimit > 0
                        ? list.softLimit
                        : null;
            });

        }, function (error) {

            if (error.status === 401 || error.status === 403) {

                return ctRestClearToken(t).then(function () {

                    state.rest = 'unauthorized';
                    state.token = null;
                    state.canWrite = false;

                    if (needsChecklists) {
                        markUnverifiedChecklists(cards);
                    }
                });
            }

            throw error;
        });
    })

    .catch(function (error) {

        console.error('CT Dashboard REST Error:', error);

        state.rest = 'error';
        state.canWrite = false;
        state.restError = error.message || String(error);

        if (needsChecklists) {
            markUnverifiedChecklists(cards);
        }
    });
}


// ======================================================
// RANGLEITER + BELEGUNG
// ======================================================

/*
 * Eine Stufe pro Rang (ohne High General), verknüpft mit
 * der passenden Spalte. Belegung = offene Karten in der
 * Spalte, Limit = Listenlimit der Spalte.
 *
 * Wer bereit ist, aber in einen vollen Rang befördert
 * würde, bekommt den Status "full".
 */

function buildLadder(result, cards, lists) {

    var rankField = getField(state.schema, 'rank');

    var options = rankField
        ? (rankField.options || []).filter(function (option) {
            return option.id !== 'high-general';
        })
        : [];


    var counts = {};

    cards.forEach(function (card) {
        counts[card.idList] = (counts[card.idList] || 0) + 1;
    });


    var rungs = options.map(function (option) {

        var wanted = option.id === 'private-first-class'
            ? 'interessenten'
            : String(option.label || '').trim().toLowerCase();

        var list = lists.find(function (item) {
            return normalizeListName(item.name) === wanted;
        });

        if (!list) {
            const fallback = Object.keys(CTRules.ranks).find(name => CTRules.ranks[name] === option.id);
            list = lists.find(item => normalizeListName(item.name) === fallback);
            if (list) wanted = fallback;
        }
        return {
            rankId: option.id,
            label: option.id === 'private-first-class' ? 'Interessenten' : option.label,
            color: getCtColorHex(option.color),
            listId: list ? list.id : null,
            listNormalized: wanted,
            count: list ? (counts[list.id] || 0) : 0,
            limit: list && state.limits ? state.limits[list.id] : null,
            ready: [],
            full: [],
            waiting: []
        };
    });


    var byRank = {};

    rungs.forEach(function (rung) {
        byRank[rung.rankId] = rung;
    });


    result.items.forEach(function (item) {

        var promotion = item.promotion;

        if (!promotion) {
            return;
        }

        var target = byRank[promotion.toId];

        if (!target) {
            return;
        }

        var isFull = target.limit != null && target.count >= target.limit;

        if (isFull && (promotion.status === 'ready' || promotion.status === 'waiting')) {

            promotion.reasons.push({
                type: 'full',
                text: target.label + ' voll (' + target.count + '/' + target.limit + ')'
            });

            if (promotion.status === 'ready') {
                promotion.status = 'full';
            }
        }

        if (promotion.status === 'ready') target.ready.push(item);
        if (promotion.status === 'full') target.full.push(item);
        if (promotion.status === 'waiting') target.waiting.push(item);
    });


    // höchster Rang oben
    return rungs.reverse();
}


// ======================================================
// SUCHE + FILTER
// ======================================================


function matchesFilter(item, filter) {

    var status = item.promotion ? item.promotion.status : null;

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


function countOf(filter) {

    if (!state.result) {
        return 0;
    }

    return state.result.items.filter(function (item) {
        return matchesFilter(item, filter);
    }).length;
}


function visibleItems(filter) {

    return state.result.items.filter(function (item) {
        return (!state.focusId || state.focusId === item.card.id) && matchesSearch(item) && matchesFilter(item, filter);
    });
}


// ======================================================
// NAVIGATION
// ======================================================

var ICONS = {
    start: '<svg viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></svg>',
    promo: '<svg viewBox="0 0 24 24"><path d="M7 11l5-5 5 5"/><path d="M7 17l5-5 5 5"/></svg>',
    test: '<svg viewBox="0 0 24 24"><path d="M6 3h12M6 21h12"/><path d="M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/></svg>',
    data: '<svg viewBox="0 0 24 24"><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
    people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/></svg>',
    forum: '<svg viewBox="0 0 24 24"><path d="M5 4h14a1 1 0 011 1v11a1 1 0 01-1 1H10l-5 4V5a1 1 0 011-1z"/><path d="M8.5 9h7M8.5 12.5h4.5"/></svg>',
    strike: '<svg viewBox="0 0 24 24"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg>'
};


var VIEW_TITLES = {
    start: 'Übersicht',
    units: 'Besetzung',
    plan: 'Aufgaben & Termine',
    ready: 'Beförderungen',
    full: 'Beförderungen',
    soon: 'Beförderungen',
    blocked: 'Beförderungen',
    test: 'Testzeiten',
    strike: 'Strikes',
    data: 'Daten prüfen',
    people: 'Personal',
    forum: 'Forumstext'
};


function go(view, options) {

    options = options || {};

    if (!VIEW_TITLES[view]) {
        view = 'start';
    }

    if (state.mutating) return;
    if (!options.keepFocus) state.focusId = null;
    if (view === 'plan') state.planFilter = 'all';
    if (view === 'start') {
        state.rankFilter = null;
        state.peopleFilter = 'all';
    }
    if (view === 'forum' || view === 'start') {
        clearTimeout(searchTimer);
        els.search.value = state.search = '';
    }
    state.view = view;
    state.action = null;

    if (PROMO_VIEWS.indexOf(view) !== -1) {
        state.promoOpen = true;
    }

    if (options.rank !== undefined) {
        state.rankFilter = options.rank;
    }

    if (options.filter !== undefined) {
        state.peopleFilter = options.filter;
    }

    storageSet('ctView', view);

    render();

    window.scrollTo(0, 0);
}


function navButton(view, label, icon, count, kind, extra) {

    var current =
        state.view === view ||
        (view === 'promo' && PROMO_VIEWS.indexOf(state.view) !== -1 && !state.promoOpen);

    return (
        '<button type="button" class="nav" data-go="' + view + '"' +
        (current ? ' aria-current="page"' : '') +
        (extra || '') + '>' +
            (icon || '') +
            '<span>' + h(label) + '</span>' +
            (count != null && count > 0 ? '<span class="count ' + (kind || '') + '">' + count + '</span>' : '') +
        '</button>'
    );
}


function renderNav() {

    var expired = state.result.items.filter(function (item) {
        return item.testStatus && item.testStatus.id === 'expired';
    }).length;

    var sub = [
        ['ready', 'Möglich', 'ready', 'var(--ready)'],
        ['full', 'Rang voll', 'full', 'var(--full)'],
        ['soon', 'Bald möglich', 'wait', 'var(--wait)'],
        ['blocked', 'Blockiert', 'block', 'var(--block)']
    ];


    els.nav.innerHTML =
        '<div class="nav-group">Einheit</div>' +
        navButton('start', 'Übersicht', ICONS.start) +
        navButton('people', 'Personal', ICONS.people, state.result.items.length) +
        navButton('units','Besetzung',icon('units')) +
        navButton('plan','Aufgaben & Termine',icon('calendar')) +
        '<div class="nav-group">Verwaltung</div>' +

        '<button type="button" class="nav" data-toggle="promo" aria-expanded="' + (state.promoOpen ? 'true' : 'false') + '"' +
        (PROMO_VIEWS.indexOf(state.view) !== -1 && !state.promoOpen ? ' aria-current="page"' : '') + '>' +
            ICONS.promo + '<span>Beförderungen</span>' +
            (!state.promoOpen && countOf('ready') ? '<span class="count ready">' + countOf('ready') + '</span>' : ICONS.chev) +
        '</button>' +

        (state.promoOpen
            ? '<div class="subnav">' +
                sub.map(function (s) {
                    return navButton(s[0], s[1], '<span class="dot" style="background:' + s[3] + '"></span>', countOf(s[0]), s[2]);
                }).join('') +
              '</div>'
            : '') +

        navButton('test', 'Testzeiten', ICONS.test, countOf('test'), expired ? 'block' : 'wait') +
        navButton('strike', 'Strikes', ICONS.strike, countOf('strike'), strikeNeedsAction() ? 'block' : 'wait') +
        navButton('data', 'Daten prüfen', ICONS.data, countOf('data'), 'wait') +
        navButton('forum', 'Forumstext', ICONS.forum, state.forumLog.length, 'info');
}


els.nav.addEventListener('click', function (event) {

    var toggle = event.target.closest('[data-toggle]');

    if (toggle) {

        state.promoOpen = !state.promoOpen;

        if (state.promoOpen && PROMO_VIEWS.indexOf(state.view) === -1) {
            go('ready');
            return;
        }

        renderNav();

        return;
    }


    var button = event.target.closest('[data-go]');

    if (button) {

        var view = button.getAttribute('data-go');

        go(view, view === 'people' ? { rank: null, filter: 'all' } : {});
    }
});


// ======================================================
// RENDER: GESAMT
// ======================================================

function render() {

    if (!state.result) {
        return;
    }

    renderSummary();
    renderNav();
    renderNotices();

    var views = {
        start: renderStart,
        units: renderUnits,
        plan: renderPlan,
        ready: renderPromo,
        full: renderPromo,
        soon: renderPromo,
        blocked: renderPromo,
        test: renderTests,
        strike: renderStrikes,
        data: renderData,
        people: renderPeople,
        forum: renderForum
    };

    const searching = state.view === 'start' && state.search.trim();
    document.getElementById('heading').textContent = searching ? 'Suchergebnisse' : VIEW_TITLES[state.view];
    els.search.closest('.search-wrap').hidden = state.view === 'forum';
    const focus = state.focusId && findItem(state.focusId);
    const focused = focus ? '<div class="focus-filter"><button class="chip" data-unfocus aria-pressed="true">' +
        h(focus.card.name) + ' ×</button> <button class="link" data-unfocus>Alle anzeigen</button></div>' : '';
    const error = state.forumError && state.view !== 'forum' ?
        '<div class="notice error" role="alert">'+h(state.forumError)+'<button class="link" data-dismiss>Schließen</button></div>' : '';
    els.content.innerHTML = error + focused + (views[state.view] || renderStart)();

    afterRender();
}


function viewHead(title, sub) {
    return sub ? '<div class="view-head"><p>' + sub + '</p></div>' : '';
}

function renderSummary() {

    var interessenten = rungFor('private-first-class');

    els.summary.textContent =
        plural(state.result.memberCount, 'Mitglied', 'Mitglieder') + ', ' +
        plural(interessenten ? interessenten.count : 0, 'Interessent', 'Interessenten');
}


// ======================================================
// RENDER: HINWEISE
// ======================================================

function renderNotices() {

    var notices = [];
    if (state.logUnreadable) notices.push({kind:'error',text:'Protokoll konnte nicht geladen werden. Bitte aktualisieren.'});


    if (state.rest === 'unauthorized') {

        notices.push({
            kind: 'warn',
            text:
                '<strong>Trello-Zugriff fehlt noch.</strong> ' +
                'Für abgehakte Fortbildungen, Listenlimits und das Verschieben beim Befördern braucht CT Fields einmalig deine Erlaubnis.',
            action: 'Trello-Zugriff erlauben'
        });
    }


    if (state.rest === 'no-key') {

        notices.push({
            kind: 'warn',
            text: '<strong>Kein Trello API-Key eingetragen.</strong> Ohne <code>CT_TRELLO_APP_KEY</code> in config.js fehlen Fortbildungen, Listenlimits und das Befördern.'
        });
    }


    if (state.rest === 'error') {

        notices.push({
            kind: 'error',
            text: '<strong>Trello-Daten konnten nicht geladen werden:</strong> ' + h(state.restError || 'Unbekannter Fehler'),
            action: 'Zugriff neu erlauben'
        });
    }


    if (state.authError) {

        notices.push({
            kind: 'error',
            text: '<strong>Zugriff nicht erteilt:</strong> ' + h(state.authError),
            action: 'Erneut versuchen'
        });
    }


    if (state.promo && state.promo.isDefault) {

        notices.push({
            kind: 'info',
            text: 'Es gelten die Standard-Kriterien (7 Tage Wartezeit, kein Strike, Fortbildungen). Anpassen unter CT Fields im Tab Beförderungskriterien.'
        });
    }


    var unconfigured = {};
    var unknown = {};

    state.result.items.forEach(function (item) {

        if (!item.promotion) {
            return;
        }

        item.promotion.unconfiguredItems.forEach(function (name) { unconfigured[name] = true; });
        item.promotion.unknownTags.forEach(function (name) { unknown[name] = true; });
    });


    if (Object.keys(unconfigured).length) {

        notices.push({
            kind: 'warn',
            text:
                'Neue Fortbildungen ohne Zuordnung: ' +
                Object.keys(unconfigured).map(function (name) { return '<strong>' + h(name) + '</strong>'; }).join(', ') +
                '. Sie zählen vorerst nach der „(ab …)“-Regel.'
        });
    }


    if (Object.keys(unknown).length) {

        notices.push({
            kind: 'warn',
            text:
                'Unbekannte Rang-Kürzel in Checklisten: ' +
                Object.keys(unknown).map(function (name) { return '<strong>(ab ' + h(name) + ')</strong>'; }).join(', ') +
                '. Diese Punkte zählen vorerst als Pflicht.'
        });
    }


    els.notices.innerHTML = notices.map(function (notice) {

        return (
            '<div class="notice ' + notice.kind + '"><p>' + notice.text + '</p>' +
            (notice.action ? '<button class="btn btn-small" type="button" data-authorize>' + h(notice.action) + '</button>' : '') +
            '</div>'
        );

    }).join('');
}


function authorize(button) {

    if (!window.CT_TRELLO_APP_KEY) {
        return;
    }

    var original = button.textContent;

    button.disabled = true;
    button.textContent = 'Warte auf Trello…';

    // Muss direkt aus dem Klick kommen, sonst blockiert der Browser das Popup
    state.authError = '';

    ctRestAuthorize(t)

    .then(function () {
        return load();
    })

    .catch(function (error) {

        console.error('CT Dashboard Authorize Error:', error);

        state.authError = error.message || 'Die Erlaubnis wurde nicht erteilt.';

        render();
    });
}


document.addEventListener('click', function (event) {

    var button = event.target.closest('[data-authorize]');

    if (button) {
        authorize(button);
    }
});


// ======================================================
// ANSICHT: ÜBERSICHT
// ======================================================

var PIP_LIMIT = 12;


function capacityHtml(rung) {

    var limit = rung.limit;
    var count = rung.count;

    if (limit == null) {
        return '<span></span>';
    }

    if (limit > PIP_LIMIT) {

        return (
            '<span class="meter" aria-hidden="true"><span style="width:' +
            Math.min(100, Math.round(count / limit * 100)) + '%"></span></span>'
        );
    }

    var pips = [];

    for (var i = 0; i < Math.max(limit, count); i++) {
        pips.push('<span class="pip' + (i >= count ? ' free' : '') + (i >= limit ? ' over' : '') + '"></span>');
    }

    return '<span class="pips" aria-hidden="true">' + pips.join('') + '</span>';
}


var PROMO_INFO = {
    ready: 'Alle Kriterien erfüllt und im Zielrang ist Platz.',
    full: 'Alle Kriterien erfüllt, aber der Zielrang ist laut Listenlimit voll.',
    soon: 'Es fehlt nur noch Zeit: Wartezeit oder Testzeit.',
    blocked: 'Mindestens ein Kriterium ist offen.'
};


function renderPromo() {

    var view = state.view;

    var segment =
        '<div class="segment" role="group" aria-label="Beförderungsstatus">' +
        [['ready', 'Möglich'], ['full', 'Rang voll'], ['soon', 'Bald möglich'], ['blocked', 'Blockiert']].map(function (s) {
            return (
                '<button type="button" data-go="' + s[0] + '" aria-pressed="' + (view === s[0] ? 'true' : 'false') + '">' +
                h(s[1]) + '<span class="n">' + countOf(s[0]) + '</span></button>'
            );
        }).join('') +
        '</div>';


    var items = visibleItems(view);

    if (view === 'soon') {
        items.sort(function (a, b) { return a.promotion.earliest.localeCompare(b.promotion.earliest); });
    } else if (view === 'blocked') {
        items.sort(function (a, b) {
            return blockingCount(a) - blockingCount(b) || sortByRankDesc(a, b);
        });
    } else {
        items.sort(sortByRankDesc);
    }


    var writeNotice = '';

    if (view === 'ready' && items.length && state.rest === 'ok' && !state.canWrite) {

        writeNotice =
            '<div class="notice info"><p><strong>Zum Befördern fehlt der Schreibzugriff.</strong> ' +
            'CT Fields verschiebt die Karte dabei in die neue Spalte. Dafür braucht es einmalig eine erweiterte Erlaubnis.</p>' +
            '<button class="btn btn-small" type="button" data-authorize>Schreibzugriff erlauben</button></div>';
    }


    return (
        viewHead('Beförderungen', h(PROMO_INFO[view])) +
        segment +
        writeNotice +
        '<section class="panel">' +
        (items.length
            ? items.map(function (item) { return promoEntry(item, view); }).join('')
            : '<div class="empty">' + (state.search ? 'Niemand passt zu „' + h(state.search) + '“.' : emptyText(view)) + '</div>') +
        '</section>'
    );
}


function emptyText(view) {

    return {
        ready: 'Gerade ist niemand beförderbar.',
        full: 'Niemand wartet auf einen freien Platz.',
        soon: 'Niemand wartet nur noch auf Zeit.',
        blocked: 'Niemand ist blockiert.'
    }[view];
}


function blockingCount(item) {

    return item.promotion.reasons.filter(function (reason) {
        return reason.type !== 'wait' && reason.type !== 'full';
    }).length * 100 + item.promotion.missingTrainings.length;
}


function promoEntry(item, view) {

    var promotion = item.promotion;
    var side = [];
    var detail = '';


    if (view === 'ready') {

        side.push(tag(promotion.earliest ? 'seit ' + shortDate(promotion.earliest) : 'jetzt', 'ready'));

        side.push(
            '<button type="button" class="btn btn-small primary" data-promote="' + h(item.card.id) + '">Befördern</button>'
        );
    }


    if (view === 'full') {

        promotion.reasons.forEach(function (reason) {
            if (reason.type === 'full') side.push(tag(reason.text, 'full'));
        });
    }


    if (view === 'soon') {

        side.push(tag('ab ' + shortDate(promotion.earliest), 'wait'));

        promotion.reasons.forEach(function (reason) {
            if (reason.type === 'test') side.push(tag(reason.text, 'info'));
            if (reason.type === 'full') side.push(tag(reason.text, 'full'));
        });
    }


    if (view === 'blocked') {

        promotion.reasons.forEach(function (reason) {

            if (reason.type === 'wait' || reason.type === 'full') {
                return;
            }

            side.push(tag(reason.type === 'strike' ? 'Strike: ' + reason.text : reason.text, reason.type === 'test' ? 'info' : 'block'));
        });

        if (promotion.missingTrainings.length) {
            detail = 'Offen: ' + promotion.missingTrainings.join(', ');
        }
    }


    var isOpen =
        state.action &&
        state.action.type === 'promote' &&
        state.action.cardId === item.card.id;


    return (
        '<div class="entry">' +
            '<span class="entry-name"><a class="link" href="#" data-card="' + h(item.card.id) + '">' + h(item.card.name) + '</a>' +
                (item.ctId ? '<span class="entry-id">' + h(item.ctId) + '</span>' : '') + '</span>' +
            '<span class="entry-what">' + stepHtml(promotion.fromId, promotion.toId) +
                (detail ? '<span class="entry-detail">' + h(detail) + '</span>' : '') + '</span>' +
            '<span class="entry-side">' + side.join('') + '</span>' +
            (isOpen ? promoteForm(item) : '') +
        '</div>'
    );
}


function promoteForm(item) {

    var promotion = item.promotion;
    var target = rungFor(promotion.toId);
    var values = item.values;

    var positionField = getField(state.schema, 'position');
    var newPosition = POSITION_BY_RANK[promotion.toId];

    var positionKnown =
        positionField &&
        newPosition &&
        (positionField.options || []).some(function (option) { return option.id === newPosition; });

    var oldPosition = values.position ? optionLabel('position', values.position) : '';
    var newPositionLabel = positionKnown ? optionLabel('position', newPosition) : oldPosition;

    var action = state.action;


    function change(label, oldValue, newValue) {

        return (
            '<dt>' + h(label) + '</dt><dd>' +
            (oldValue && oldValue !== newValue ? '<span class="old">' + h(oldValue) + '</span>' : '') +
            h(newValue || '–') + '</dd>'
        );
    }


    return (
        '<div class="action" data-action-panel>' +
            '<h3>' + h(item.card.name) + ' befördern</h3>' +
            '<dl class="changes">' +
                change('Rang', rankLabel(promotion.fromId), rankLabel(promotion.toId)) +
                change('Spalte', item.list.name.replace(/↓/g, '').trim(), target && target.listId ? target.label : 'keine passende Spalte') +
                change('Position', oldPosition, newPositionLabel) +
                change('Letzte Beförderung', values.promotion ? formatDate(values.promotion) : '', formatDate(isoToday())) +
                change('Testzeit', values.testUntil ? formatDate(values.testUntil) : '', action.test ? 'bis ' + formatDate(action.testUntil) : 'keine') +
            '</dl>' +
            '<div class="test-pick">' +
                '<label><input type="checkbox" data-test-toggle' + (action.test ? ' checked' : '') + '> Testzeit vergeben</label>' +
                (action.test
                    ? '<input type="date" data-test-date value="' + h(action.testUntil) + '" aria-label="Testzeit bis">' +
                      '<button type="button" class="btn btn-small" data-test-days="7">7 Tage</button>' +
                      '<button type="button" class="btn btn-small" data-test-days="14">14 Tage</button>' +
                      '<button type="button" class="btn btn-small" data-test-days="30">30 Tage</button>'
                    : '') +
            '</div>' +
            '<div class="action-buttons">' +
                '<button type="button" class="btn primary" data-confirm-promote' + (action.busy ? ' disabled' : '') + '>' +
                    (action.busy ? 'Wird befördert…' : 'Befördern') + '</button>' +
                '<button type="button" class="btn" data-cancel' + (action.busy ? ' disabled' : '') + '>Abbrechen</button>' +
                (action.error ? '<span class="action-error">' + h(action.error) + '</span>' : '') +
            '</div>' +
        '</div>'
    );
}


// ======================================================
// AKTIONSFELD: RANG ÄNDERN (Personal + Testzeit)
// ======================================================

function rankActionOpen(item) {

    return (
        state.action &&
        state.action.type === 'rank' &&
        state.action.cardId === item.card.id
    );
}


function rankForm(item) {

    var action = state.action;
    var mode = RANK_MODES[action.mode];
    var up = action.mode === 'up';
    var target = rungFor(action.toId);
    var values = item.values;

    var oldPosition = values.position ? optionLabel('position', values.position) : '';
    var newPositionId = positionFor(action.toId);
    var newPosition = newPositionId ? optionLabel('position', newPositionId) : action.toId === 'private-first-class' ? '' : oldPosition;
    var lastPromotion = values.promotion ? formatDate(values.promotion) : '';


    function change(label, oldValue, newValue) {

        return (
            '<dt>' + h(label) + '</dt><dd>' +
            (oldValue && oldValue !== newValue ? '<span class="old">' + h(oldValue) + '</span>' : '') +
            h(newValue || '–') + '</dd>'
        );
    }


    // Hinweise
    var hints = [];

    if (!state.canWrite || !state.token) {
        hints.push(
            'Zum Verschieben der Karte fehlt der Schreibzugriff. ' +
            '<button type="button" class="link" data-authorize>Schreibzugriff erlauben</button>'
        );
    }

    if (up && target && target.limit != null && target.count >= target.limit) {
        hints.push(h(target.label + ' ist laut Listenlimit voll (' + target.count + '/' + target.limit + ').'));
    }

    if (up && item.promotion && (item.promotion.status === 'blocked' || item.promotion.status === 'waiting')) {

        var open = item.promotion.reasons
            .filter(function (reason) { return reason.type !== 'full'; })
            .map(function (reason) { return reason.text; })
            .concat(item.promotion.missingTrainings);

        hints.push(h('Laut Beförderungskriterien gerade nicht beförderbar' + (open.length ? ': ' + open.join(', ') : '') + '.'));
    }


    // Zielrang wählbar (außer bei „nicht bestanden“: immer ein Rang zurück)
    var choices = action.mode === 'fail' ? [] : rankChoices(item, up ? 'up' : 'down');

    var picker = choices.length > 1
        ? '<div class="test-pick"><span>Neuer Rang</span>' +
              '<select data-rank-target aria-label="Neuer Rang">' +
              choices.map(function (id) {
                  return '<option value="' + h(id) + '"' + (id === action.toId ? ' selected' : '') + '>' + h(rankLabel(id)) + '</option>';
              }).join('') +
              '</select></div>'
        : '';


    var testPick = up
        ? '<div class="test-pick">' +
              '<label><input type="checkbox" data-test-toggle' + (action.test ? ' checked' : '') + '> Testzeit vergeben</label>' +
              (action.test
                  ? '<input type="date" data-test-date value="' + h(action.testUntil) + '" aria-label="Testzeit bis">' +
                    '<button type="button" class="btn btn-small" data-test-days="7">7 Tage</button>' +
                    '<button type="button" class="btn btn-small" data-test-days="14">14 Tage</button>' +
                    '<button type="button" class="btn btn-small" data-test-days="30">30 Tage</button>'
                  : '') +
          '</div>'
        : '';


    return (
        '<div class="action' + (up ? '' : ' down') + '" data-action-panel>' +
            '<h3>' + h(item.card.name + mode.title) + '</h3>' +
            picker +
            '<dl class="changes">' +
                change('Rang', rankLabel(item.rankId), rankLabel(action.toId)) +
                change('Spalte', item.list.name.replace(/↓/g, '').trim(), target && target.listId ? target.label : 'keine passende Spalte') +
                change('Position', oldPosition, newPosition) +
                change('Letzte Beförderung', lastPromotion, up ? formatDate(isoToday()) : lastPromotion) +
                change('Testzeit', values.testUntil ? formatDate(values.testUntil) : '', up && action.test ? 'bis ' + formatDate(action.testUntil) : 'keine') +
            '</dl>' +
            hints.map(function (hint) { return '<p class="action-hint">' + hint + '</p>'; }).join('') +
            testPick +
            '<div class="action-buttons">' +
                '<button type="button" class="btn ' + (up ? 'primary' : 'danger') + '" data-confirm-rank' + (action.busy ? ' disabled' : '') + '>' +
                    h(action.busy ? mode.busy : mode.button) + '</button>' +
                '<button type="button" class="btn" data-cancel' + (action.busy ? ' disabled' : '') + '>Abbrechen</button>' +
                (action.error ? '<span class="action-error">' + h(action.error) + '</span>' : '') +
            '</div>' +
        '</div>'
    );
}


// ======================================================
// ANSICHT: TESTZEITEN
// ======================================================

function testText(item) {

    var status = item.testStatus;
    var days = Math.abs(status.days);

    if (status.id === 'expired') {
        return 'seit ' + plural(days, 'Tag', 'Tagen') + ' abgelaufen';
    }

    if (days === 0) {
        return 'endet heute';
    }

    return status.id === 'soon'
        ? 'endet in ' + plural(days, 'Tag', 'Tagen')
        : 'noch ' + plural(days, 'Tag', 'Tage');
}


function renderTests() {

    var items = visibleItems('test').sort(function (a, b) {
        return a.testStatus.days - b.testStatus.days;
    });


    return (
        viewHead('Testzeiten', 'Abgelaufene zuerst. „Bestanden“, „Nicht bestanden“ und „Verlängern“ landen automatisch im Forumstext.') +
        '<section class="panel">' +
        (items.length
            ? items.map(testEntry).join('')
            : '<div class="empty">' + (state.search ? 'Niemand passt zu „' + h(state.search) + '“.' : 'Gerade läuft keine Testzeit.') + '</div>') +
        '</section>'
    );
}


function testEntry(item) {

    var status = item.testStatus;
    var kind = status.id === 'expired' ? 'block' : status.id === 'soon' ? 'wait' : 'info';
    var color = kind === 'block' ? 'var(--block)' : kind === 'wait' ? 'var(--wait)' : 'var(--info)';

    // Fortschritt: 30 Tage als Bezug, abgelaufen = voll
    var progress = status.id === 'expired' ? 100 : Math.max(4, Math.min(100, Math.round(100 - status.days / 30 * 100)));

    var isOpen = state.action && state.action.type === 'extend' && state.action.cardId === item.card.id;
    var action = state.action;


    return (
        '<div class="entry">' +
            '<span class="entry-name"><a class="link" href="#" data-card="' + h(item.card.id) + '">' + h(item.card.name) + '</a>' +
                '<span class="entry-detail quiet">' + h(rankLabel(item.rankId) || item.list.name) + ', bis ' + h(formatDate(item.values.testUntil)) + '</span></span>' +
            '<span class="entry-what"><span class="progress"><span style="width:' + progress + '%;background:' + color + '"></span></span></span>' +
            '<span class="entry-side">' +
                tag(testText(item), kind) +
                '<button type="button" class="btn btn-small" data-test-pass="' + h(item.card.id) + '">Bestanden</button>' +
                (rankChoices(item, 'down').length
                    ? '<button type="button" class="btn btn-small" data-test-fail="' + h(item.card.id) + '">Nicht bestanden</button>'
                    : '') +
                '<button type="button" class="btn btn-small" data-test-extend="' + h(item.card.id) + '">Verlängern</button>' +
            '</span>' +
            (rankActionOpen(item) ? rankForm(item) : '') +
            (isOpen
                ? '<div class="action test" data-action-panel>' +
                    '<h3>Testzeit von ' + h(item.card.name) + ' verlängern</h3>' +
                    '<div class="test-pick">' +
                        '<span>Neu bis</span>' +
                        '<input type="date" data-test-date value="' + h(action.testUntil) + '" aria-label="Neue Testzeit bis">' +
                        '<button type="button" class="btn btn-small" data-test-days="7">+7 Tage</button>' +
                        '<button type="button" class="btn btn-small" data-test-days="14">+14 Tage</button>' +
                    '</div>' +
                    '<div class="action-buttons">' +
                        '<button type="button" class="btn primary" data-confirm-extend' + (action.busy ? ' disabled' : '') + '>Verlängern</button>' +
                        '<button type="button" class="btn" data-cancel>Abbrechen</button>' +
                        (action.error ? '<span class="action-error">' + h(action.error) + '</span>' : '') +
                    '</div>' +
                  '</div>'
                : '') +
        '</div>'
    );
}


// ======================================================
// ANSICHT: DATEN PRÜFEN
// ======================================================

// ======================================================
// STRIKES
// ======================================================

/*
 * Strike = Label auf der Karte (1./2./3. Strike) plus
 * Enddatum im Feld "Strike" (Datumsfeld, "Strike" im Namen).
 *
 * status:
 *   'expired'  Enddatum vorbei, Label noch auf der Karte
 *   'soon'     endet in höchstens 3 Tagen
 *   'active'   läuft
 *   'nodate'   Label, aber kein Enddatum eingetragen
 *
 * Die Beförderungsregel (Strike-Label blockiert) bleibt unverändert.
 */

function findStrikeField() {

    var fields = (state.schema && state.schema.fields) || [];

    return fields.find(function (field) {
        return field.type === 'date' && /strike/i.test(String(field.label || ''));
    }) || null;
}


function isStrikeLabel(label) {

    var configured = (state.promo && state.promo.strikeLabels) || [];

    return configured.indexOf(label.id) !== -1 || /strike/i.test(String(label.name || ''));
}


function strikeInfo(item) {

    var labels = (item.card.labels || []).filter(isStrikeLabel).map(function (label) {
        return label.name || 'Strike';
    });

    var end = state.strikeField ? (item.values[state.strikeField.id] || '') : '';
    var endDate = parseDate(end);

    var days = endDate
        ? Math.round((endDate.getTime() - getToday().getTime()) / 86400000)
        : null;


    // Abgelaufen und Label schon entfernt: erledigt
    if (!labels.length && (!endDate || days < 0)) {
        return null;
    }


    var status =
        !endDate ? 'nodate' :
        days < 0 ? 'expired' :
        days <= 3 ? 'soon' :
        'active';


    return {
        labels: labels,
        end: endDate ? end : '',
        days: days,
        status: status,
        noLabel: !labels.length,
        reason: item.values.strikeReason || ''
    };
}


function strikeNeedsAction() {

    return state.result.items.some(function (item) {
        return item.strike && (item.strike.status === 'expired' || item.strike.status === 'nodate' || item.strike.noLabel);
    });
}


function strikeText(strike) {

    if (strike.status === 'nodate') {
        return 'Enddatum fehlt';
    }

    var days = Math.abs(strike.days);

    if (strike.status === 'expired') {
        return 'seit ' + plural(days, 'Tag', 'Tagen') + ' abgelaufen';
    }

    if (days === 0) {
        return 'endet heute';
    }

    return strike.status === 'soon'
        ? 'endet in ' + plural(days, 'Tag', 'Tagen')
        : 'noch ' + plural(days, 'Tag', 'Tage');
}


/*
 * Verlauf aus der Beschreibung (Abschnitt "## Strikes"),
 * geschrieben von headcount.js:
 *   - 2. Strike: 18.12.2026 bis 20.12.2026
 *   - 2. Strike: 18.12.2026 bis 20.12.2026 (abgelaufen am 21.12.2026)
 */
function strikeHistory(item) {

    var lines = String(item.card.desc || '').split('\n');
    var inside = false;
    var result = [];

    lines.forEach(function (line) {

        if (/^\s*#{1,6}\s/.test(line)) {
            inside = /^\s*#{1,6}\s*\**\s*Strikes\s*\**\s*$/i.test(line);
            return;
        }

        if (!inside) {
            return;
        }

        var match = /^\s*[-*+]\s*(.*?strike)\s*:\s*(.*)$/i.exec(line);

        if (!match) {
            return;
        }

        var dates = match[2].match(/\d{1,2}\.\d{1,2}\.\d{4}/g) || [];
        var expiredMatch = /(abgelaufen|ersetzt) am\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(match[2]);
        var hasStart = !/^\s*bis/i.test(match[2]) && dates.length >= 2;

        result.push({
            item: item,
            label: match[1].trim(),
            start: hasStart ? germanToIso(dates[0]) : '',
            end: germanToIso(hasStart ? dates[1] : dates[0]),
            expiredOn: expiredMatch ? germanToIso(expiredMatch[2]) : '',
            endedHow: expiredMatch ? expiredMatch[1].toLowerCase() : '',
            note: match[2].replace(/^[^,]*?\d{4}(\s*bis\s*\d{1,2}\.\d{1,2}\.\d{4})?/, '').replace(/\((abgelaufen|ersetzt) am[^)]*\)/ig, '').replace(/^[\s,;–-]+/, '').trim()
        });
    });

    return result;
}


function germanToIso(text) {

    var parts = String(text || '').split('.');

    return parts.length === 3
        ? parts[2] + '-' + String(parts[1]).padStart(2, '0') + '-' + String(parts[0]).padStart(2, '0')
        : '';
}


function allStrikeHistory() {

    return state.result.items.reduce(function (list, item) {
        return list.concat(strikeHistory(item));
    }, []);
}


function strikeSegments(currentCount, historyCount) {

    var tabs =
        '<div class="segment" role="group" aria-label="Strikes">' +
        [['current', 'Aktuell', currentCount], ['history', 'Verlauf', historyCount]].map(function (s) {
            return '<button type="button" data-strike-tab="' + s[0] + '" aria-pressed="' + (state.strikeTab === s[0]) + '">' +
                h(s[1]) + '<span class="n">' + s[2] + '</span></button>';
        }).join('') +
        '</div>';

    var range = state.strikeTab === 'history'
        ? '<div class="segment" role="group" aria-label="Zeitraum">' +
          [['3m', 'Letzte 3 Monate'], ['all', 'Alle']].map(function (s) {
              return '<button type="button" data-strike-range="' + s[0] + '" aria-pressed="' + (state.strikeRange === s[0]) + '">' + h(s[1]) + '</button>';
          }).join('') +
          '</div>'
        : '';

    return '<div class="strike-bar">' + tabs + range + '</div>';
}


function renderStrikeHistory() {

    var limit = isoInDays(-91);
    

    var entries = allStrikeHistory().filter(function (entry) {
        var inRange = state.strikeRange === 'all' || (entry.end || entry.start || '') >= limit;
        var matches = matchesSearch(entry.item);
        return inRange && matches;
    }).sort(function (a, b) {
        return String(b.end).localeCompare(String(a.end)) || String(a.item.card.name).localeCompare(String(b.item.card.name), 'de');
    });

    if (!entries.length) {
        return '<section class="panel"><div class="empty">' +
            (state.strikeRange === '3m' ? 'In den letzten 3 Monaten keine Strikes im Verlauf.' : 'Noch keine Strikes im Verlauf.') +
            '</div></section>';
    }

    return '<section class="panel">' + entries.map(function (entry) {

        var running = !entry.expiredOn && entry.end >= isoToday();

        return (
            '<div class="entry clickable" data-card="' + h(entry.item.card.id) + '" role="button" tabindex="0">' +
                '<span class="entry-name">' + h(entry.item.card.name) +
                    (entry.item.ctId ? '<span class="entry-id">' + h(entry.item.ctId) + '</span>' : '') + '</span>' +
                '<span class="entry-what">' +
                    (entry.start ? h(formatDate(entry.start)) + ' bis ' : 'bis ') + h(formatDate(entry.end)) +
                    (entry.note ? ', ' + h(entry.note) : '') +
                '</span>' +
                '<span class="entry-side">' +
                    tag(entry.label, running ? 'block' : '') +
                    (running ? tag('läuft', 'info') : tag(entry.expiredOn ? entry.endedHow + ' am ' + formatDate(entry.expiredOn) : 'abgelaufen', '')) +
                '</span>' +
            '</div>'
        );
    }).join('') + '</section>';
}


function renderStrikes() {

    var order = { expired: 0, nodate: 1, soon: 2, active: 3 };

    var items = visibleItems('strike').sort(function (a, b) {
        return (
            order[a.strike.status] - order[b.strike.status] ||
            (a.strike.days == null ? 0 : a.strike.days) - (b.strike.days == null ? 0 : b.strike.days) ||
            String(a.card.name).localeCompare(String(b.card.name), 'de')
        );
    });


    var fieldHint = state.strikeField
        ? ''
        : '<div class="notice"><p><strong>Kein Strike-Feld gefunden.</strong> Lege unter CT Fields → Felder eine Kategorie vom Typ „Datum“ an, die „Strike“ im Namen trägt. Bis dahin zeigt diese Liste nur die Strike-Labels ohne Enddatum.</p></div>';


    var history = allStrikeHistory();

    if (state.strikeTab === 'history') {
        return (
            viewHead('Strikes', 'Verlauf aus der Beschreibung der Karten, neueste zuerst.') +
            strikeSegments(items.length, history.length) +
            renderStrikeHistory()
        );
    }

    return (
        viewHead('Strikes', 'Wer gerade einen Strike hat und bis wann. Abgelaufene entfernt CT Fields automatisch und trägt sie im Verlauf ein.') +
        fieldHint +
        strikeSegments(items.length, history.length) +
        '<section class="panel">' +
        (items.length
            ? items.map(strikeEntry).join('')
            : '<div class="empty">' + (state.search ? 'Niemand passt zu „' + h(state.search) + '“.' : 'Gerade hat niemand einen Strike.') + '</div>') +
        '</section>'
    );
}


function strikeEntry(item) {

    var strike = item.strike;

    var kind =
        strike.status === 'expired' ? 'block' :
        strike.status === 'active' ? 'info' :
        'wait';

    var side = strike.labels.map(function (name) {
        return tag(name, 'block');
    });

    side.push(tag(strikeText(strike), kind));

    if (strike.noLabel) {
        side.push(tag('Label fehlt', 'wait', 'Enddatum eingetragen, aber kein Strike-Label auf der Karte'));
    }


    return (
        '<div class="entry clickable" data-card="' + h(item.card.id) + '" role="button" tabindex="0">' +
            '<span class="entry-name">' + h(item.card.name) +
                (item.ctId ? '<span class="entry-id">' + h(item.ctId) + '</span>' : '') + '</span>' +
            '<span class="entry-what">' + h(rankLabel(item.rankId) || item.list.name.replace(/↓/g, '').trim()) +
                (strike.end ? ', bis ' + h(formatDate(strike.end)) : '') +
                (strike.reason ? '<span class="entry-detail quiet">Grund: ' + h(strike.reason) + '</span>' : '') + '</span>' +
            '<span class="entry-side">' + side.join('') + '</span>' +
        '</div>'
    );
}


function renderData() {

    var items = visibleItems('data').sort(function (a, b) {
        return getItemPriority(b) - getItemPriority(a);
    });


    return (
        viewHead('Daten prüfen', 'Doppelte IDs, fehlende Pflichtfelder, fehlende Checklisten der Untereinheit und Rang, Spalte oder Position, die nicht zusammenpassen.') +
        '<section class="panel">' +
        (items.length
            ? items.map(function (item) {

                var problems = dataProblems(item);

                return (
                    '<div class="entry clickable" data-card="' + h(item.card.id) + '" role="button" tabindex="0">' +
                        '<span class="entry-name">' + h(item.card.name) +
                            (item.ctId ? '<span class="entry-id">' + h(item.ctId) + '</span>' : '') + '</span>' +
                        '<span class="entry-what">' + h(rankLabel(item.rankId) || 'Rang fehlt') + ', Spalte ' + h(item.list.name.replace(/↓/g, '').trim()) + '</span>' +
                        '<span class="entry-side">' + problems.map(function (problem) {
                            return tag(problem.text, problem.severity === 'error' ? 'block' : problem.severity === 'warning' ? 'wait' : '');
                        }).join('') + '</span>' +
                    '</div>'
                );

            }).join('')
            : '<div class="empty">'+(state.search ? 'Keine passenden Karten mit Datenfehlern.' : 'Alle angezeigten Karten sind vollständig und stimmig.')+'</div>') +
        '</section>'
    );
}


// ======================================================
// ANSICHT: PERSONAL
// ======================================================

var PEOPLE_FILTERS = [
    ['all', 'Alle'],
    ['ready', 'Beförderung möglich'],
    ['full', 'Rang voll'],
    ['soon', 'Bald möglich'],
    ['blocked', 'Blockiert'],
    ['test', 'Testzeit'],
    ['strike', 'Strike'],
    ['data', 'Datenfehler']
];


function promotionCell(item) {

    var promotion = item.promotion;

    if (!promotion) {
        return '<span class="faint">–</span>';
    }

    var head = '';
    var sub = '';

    if (promotion.status === 'ready') {
        head = tag('möglich', 'ready');
    }

    if (promotion.status === 'full') {
        var full = promotion.reasons.find(function (r) { return r.type === 'full'; });
        head = tag('Rang voll', 'full');
        sub = full ? full.text : '';
    }

    if (promotion.status === 'waiting') {
        head = tag('ab ' + shortDate(promotion.earliest), 'wait');
        sub = promotion.reasons.filter(function (r) { return r.type === 'test' || r.type === 'full'; })
            .map(function (r) { return r.text; }).join(', ');
    }

    if (promotion.status === 'blocked') {
        head = promotion.reasons.filter(function (r) { return r.type !== 'wait' && r.type !== 'full'; })
            .map(function (r) {
                var text = r.type === 'strike'
                    ? 'Strike: ' + r.text + (item.strike && item.strike.end ? ' bis ' + shortDate(item.strike.end) : '')
                    : r.text;
                return tag(text, r.type === 'test' ? 'info' : 'block');
            })
            .join(' ');
        if (promotion.missingTrainings.length) {
            sub = 'Offen: ' + promotion.missingTrainings.join(', ');
        }
    }

    return (
        '<div class="cell-tags">' + head + '</div>' +
        (sub ? '<span class="cell-sub">' + h(sub) + '</span>' : '') +
        '<span class="cell-sub">' + h(abbr(promotion.fromId)) + ' → ' + h(abbr(promotion.toId)) + '</span>'
    );
}


function testCell(item) {

    var status = item.testStatus;

    if (!status) {
        return '<span class="faint">–</span>';
    }

    if (status.id === 'running') {
        return tag('bis ' + shortDate(item.values.testUntil), 'info');
    }

    return tag(testText(item), status.id === 'expired' ? 'block' : 'wait', 'Testzeit bis ' + formatDate(item.values.testUntil));
}


function rankButtons(item) {

    var id = h(item.card.id);
    var open = rankActionOpen(item) ? state.action.mode : '';
    var buttons = '';

    if (rankChoices(item, 'up').length) {
        buttons += '<button type="button" class="btn btn-small" data-rank-open="up" data-id="' + id + '" aria-pressed="' + (open === 'up') + '">Befördern</button>';
    }

    if (rankChoices(item, 'down').length) {
        buttons += '<button type="button" class="btn btn-small" data-rank-open="down" data-id="' + id + '" aria-pressed="' + (open === 'down') + '">Degradieren</button>';
    }

    buttons += '<button type="button" class="btn btn-small" data-strike-open="' + id + '">Strike</button>';

    return buttons ? '<div class="row-actions">' + buttons + '</div>' : '';
}


function renderPeople() {
    state.exportItems = [];

    var filter = state.peopleFilter || 'all';

    var chips = PEOPLE_FILTERS.map(function (f) {
        return (
            '<button type="button" class="chip" data-people-filter="' + f[0] + '" aria-pressed="' +
            (filter === f[0] && !state.rankFilter ? 'true' : 'false') + '">' + h(f[1]) + '</button>'
        );
    });

    if (state.rankFilter) {
        var rung = rungFor(state.rankFilter);
        chips.push('<button type="button" class="chip" data-clear-rank aria-pressed="true" title="Rangfilter entfernen">' + h(rung ? rung.label : '') + ' ✕</button>');
    }


    var items = state.result.items.filter(function (item) {
        return (
            matchesSearch(item) &&
            matchesFilter(item, filter) &&
            (!state.rankFilter || item.list.normalized === (rungFor(state.rankFilter) || {}).listNormalized)
        );
    });


    var rows = [];

    // Auch nach Entfernen einer Rangoption Karten in der Liste weiter anzeigen.
    const lists = new Map(state.ladder.map(r => [r.listNormalized,r]));
    for (const {list} of items) {
        if (!lists.has(list.normalized)) lists.set(list.normalized, {
            listNormalized:list.normalized, label:list.name, color:'var(--muted)',
            count:state.result.items.filter(i=>i.list.id===list.id).length
        });
    }
    lists.forEach(function (rung) {

        var members = items.filter(function (item) {
            return item.list.normalized === rung.listNormalized;
        }).sort(function (a, b) {
            return String(a.card.name).localeCompare(String(b.card.name), 'de');
        });

        if (!members.length) {
            return;
        }

        rows.push(
            '<tr class="rank-row"><td colspan="8"><h3 style="--rank-color:' + h(rung.color) + '"><span class="swatch"></span>' + h(rung.label) +
            ' <span class="count">' + (rung.limit != null ? rung.count + '/' + rung.limit : rung.count) + '</span></h3></td></tr>'
        );

        members.forEach(function (item) {
            state.exportItems.push(item);

            var since = daysSince(item.values.promotion);
            var unit = optionLabel('unit', item.values.unit);
            var problems = dataProblems(item);

            rows.push(
                '<tr class="person" tabindex="0" data-card="' + h(item.card.id) + '">' +
                    '<td><span class="cell-name">' + h(item.card.name) + '</span>' + (item.ctId ? '<span class="cell-sub">' + h(item.ctId) + '</span>' : '') + '</td>' +
                    '<td><span class="swatch" style="--rank-color:' + h(rankColor(item.rankId)) + '"></span> ' + (h(rankLabel(item.rankId)) || '<span class="faint">fehlt</span>') + '</td>' +
                    '<td class="col-optional">' + (h(unit) || '<span class="faint">–</span>') + '</td>' +
                    '<td class="col-optional">' + (item.values.promotion
                        ? h(formatDate(item.values.promotion)) + (since != null ? '<span class="cell-sub">' + (since === 0 ? 'heute' : 'vor ' + plural(since, 'Tag', 'Tagen')) + '</span>' : '')
                        : '<span class="faint">–</span>') + '</td>' +
                    '<td>' + testCell(item) + '</td>' +
                    '<td>' + promotionCell(item) + '</td>' +
                    '<td><div class="cell-tags">' + (problems.length
                        ? problems.map(function (p) { return tag(p.text, p.severity === 'error' ? 'block' : p.severity === 'warning' ? 'wait' : ''); }).join('')
                        : '<span class="faint">–</span>') + '</div></td>' +
                    '<td>' + rankButtons(item) + '</td>' +
                '</tr>'
            );

            if (rankActionOpen(item)) {
                rows.push('<tr class="action-row"><td colspan="8">' + rankForm(item) + '</td></tr>');
            }
        });
    });


    return (
        '<div class="people-tools"><span>' + plural(items.length,'Karte','Karten') + ' nach Rang</span>' +
        '<span class="people-actions"><button class="btn primary" data-new-member '+(state.canWrite ? '' : 'disabled title="Schreibzugriff fehlt. Erlaube ihn im CT Overview."')+'>+ Neues Mitglied</button>' +
        '<button class="btn" data-export '+(state.exportItems.length?'':'disabled')+'>'+icon('export')+'CSV exportieren</button></span></div>' +
        '<div class="chips" style="margin-bottom:14px" role="group" aria-label="Filter">' + chips.join('') + '</div>' +
        '<section class="panel"><div class="table-wrap"><table>' +
            '<thead><tr><th>Name</th><th>Rang</th><th class="col-optional">Einheit</th><th class="col-optional">Letzte Beförderung</th><th>Testzeit</th><th>Beförderung</th><th>Hinweise</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>' +
            '<tbody>' + (rows.length
                ? rows.join('')
                : '<tr><td colspan="8" class="roster-empty">Niemand passt zum Filter. <button type="button" class="link" data-reset>Filter zurücksetzen</button></td></tr>') +
            '</tbody>' +
        '</table></div></section>'
    );
}


// ======================================================
// FORUMSTEXT: PROTOKOLL + VORLAGE
// ======================================================

/*
 * Protokoll (board / private, nur für dich, pro Board):
 *   [{ k: 'p' | 'd' | 'tb' | 'tn' | 'tv',
 *        Beförderung / Degradierung / Testzeit bestanden / nicht bestanden / verlängert
 *      c: cardId, n: Name,
 *      f: Rang vorher, r: Rang nachher (bzw. aktueller Rang),
 *      tu: Testzeit bis, d: Datum,
 *      pv: { l: Spalte vorher, v: { rank, promotion, position, testUntil } } }]
 *
 * Vorlage (board / shared, für alle gleich): siehe DEFAULT_TEMPLATE.
 */

var LOG_LIMIT = 3900;


function loadForum() {

    return Promise.all([
        t.get('board', 'private', 'ctForumLog', []),
        t.get('board', 'shared', 'ctForum', null)
    ]).then(function (values) {

        state.logUnreadable = false;
        state.forumLog = Array.isArray(values[0]) ? values[0] : [];
        state.template = Object.assign({}, DEFAULT_TEMPLATE, values[1] || {});

    }).catch(function () {

        state.logUnreadable = true;
        state.forumLog = state.forumLog || [];
        state.template = state.template || Object.assign({}, DEFAULT_TEMPLATE);
    });
}


function checkLogSize(log) {
    if (JSON.stringify(log).length > LOG_LIMIT)
        throw new Error('Das Protokoll ist voll. Kopiere den Forumstext und leere das Protokoll.');
}

function saveLog(log) {

    if (JSON.stringify(log).length > LOG_LIMIT) {

        return Promise.reject(new Error(
            'Das Protokoll ist voll. Kopiere den Forumstext und leere das Protokoll, dann geht es weiter.'
        ));
    }

    return checkLog().then(() => t.set('board', 'private', 'ctForumLog', log)).then(function () {
        state.forumLog = log;
    });
}


function forumRank(rankId) {
    return rankLabel(rankId) || rankId || '';
}


function fillTemplate(text, entry) {

    var vars = {
        name: entry.n,
        rangAlt: forumRank(entry.f),
        rangNeu: forumRank(entry.r),
        rang: forumRank(entry.r),
        rangAltKurz: abbr(entry.f),
        rangNeuKurz: abbr(entry.r),
        rangKurz: abbr(entry.r),
        testzeit: entry.tu ? formatDate(entry.tu) : '',
        datum: entry.d ? formatDate(entry.d) : '',
        strike: entry.sl || '',
        grund: entry.sg || '',
        bis: entry.se ? formatDate(entry.se) : ''
    };

    return String(text || '').replace(/\{(\w+)\}/g, function (match, key) {
        return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : match;
    });
}


function forumLine(entry) {

    var tpl = state.template;

    if (entry.k === 'p') {
        return fillTemplate(entry.tu ? tpl.pt : tpl.p, entry);
    }

    return fillTemplate(tpl[entry.k], entry);
}


function forumText() {

    if (!state.forumLog.length) {
        return '';
    }

    return [state.template.h]
        .concat(state.forumLog.map(forumLine))
        .concat([state.template.f])
        .filter(function (line) { return String(line || '').trim() !== ''; })
        .join('\n');
}


function renderForum() {

    var log = state.forumLog;
    var tpl = state.draft || state.template;

    var kindLabel = { p: 'Beförderung', d: 'Degradierung', tb: 'Testzeit bestanden', tn: 'Testzeit nicht bestanden', tv: 'Testzeit verlängert', s: 'Strike' };


    var textPanel =
        '<section class="panel"><div class="panel-head"><div><h3>Text fürs Forum</h3>' +
        '<p>Entsteht aus dem Protokoll unten. Nach dem Posten das Protokoll leeren.</p></div></div>' +
        '<div class="forum-body">' +
        (log.length
            ? '<textarea class="forum-text" readonly aria-label="Forumstext">' + h(forumText()) + '</textarea>' +
              '<div class="forum-actions">' +
                  '<button type="button" class="btn primary" data-copy-forum>Text kopieren</button>' +
                  '<button type="button" class="btn" data-clear-log>Protokoll leeren</button>' +
              '</div>'
            : '<p class="quiet" style="margin:0 0 4px">Noch nichts protokolliert. Beförderungen und Testzeit-Entscheidungen landen hier automatisch.</p>') +
        '</div></section>';


    var logPanel =
        '<section class="panel"><div class="panel-head"><div><h3>Protokoll</h3>' +
        '<p>Nur für dich sichtbar. „Rückgängig“ stellt Karte und Werte wieder her.</p></div></div>' +
        (log.length
            ? log.map(function (entry, index) {
                return (
                    '<div class="entry" style="grid-template-columns:150px minmax(0,1fr) auto">' +
                        '<span class="entry-name">' + h(entry.n) + '</span>' +
                        '<span class="entry-what">' + h(forumLine(entry)) + '<span class="entry-detail quiet">' + h(kindLabel[entry.k]) + ' am ' + h(formatDate(entry.d)) + '</span></span>' +
                        '<span class="entry-side">' +
                            '<button type="button" class="btn btn-small" data-undo="' + index + '">Rückgängig</button>' +
                            '<button type="button" class="btn btn-small" data-drop="' + index + '" title="Nur aus dem Protokoll entfernen, an der Karte ändert sich nichts">Entfernen</button>' +
                        '</span>' +
                    '</div>'
                );
            }).join('')
            : '<div class="empty">Leer.</div>') +
        (state.forumError ? '<p class="action-error" style="padding:0 16px 14px;margin:0">' + h(state.forumError) + '</p>' : '') +
        '</section>';


    function field(key, label) {
        return '<label>' + h(label) + '<input type="text" data-tpl="' + key + '" value="' + h(tpl[key]) + '"></label>';
    }


    var tplPanel =
        '<section class="panel"><div class="panel-head"><div><h3>Vorlage</h3>' +
        '<p>Gilt für alle auf diesem Board. Der Forumstext verwendet die gespeicherte Vorlage.</p></div></div>' +
        '<div class="tpl">' +
            field('h', 'Erste Zeile') +
            field('p', 'Beförderung') +
            field('pt', 'Beförderung mit Testzeit') +
            field('d', 'Degradierung') +
            field('tb', 'Testzeit bestanden') +
            field('tn', 'Testzeit nicht bestanden') +
            field('tv', 'Testzeit verlängert') +
            field('s', 'Strike') +
            field('f', 'Letzte Zeile') +
            '<p class="tpl-help">Platzhalter: <code>{name}</code> <code>{rangAlt}</code> <code>{rangNeu}</code> <code>{rang}</code> ' +
            '<code>{rangAltKurz}</code> <code>{rangNeuKurz}</code> <code>{rangKurz}</code> <code>{testzeit}</code> <code>{datum}</code>, ' +
            'beim Strike zusätzlich <code>{strike}</code> <code>{grund}</code> <code>{bis}</code>. ' +
            'Kurzformen nutzen die Kürzel aus den Beförderungskriterien, z. B. SGT.</p>' +
            '<div class="action-buttons">' +
                '<button type="button" class="btn" data-save-tpl>Vorlage speichern</button>' +
                '<button type="button" class="link" data-discard-tpl ' + (state.draft ? '' : 'hidden') + '>Entwurf verwerfen</button>' +
                '<button type="button" class="link" data-reset-tpl>Standard wiederherstellen</button>' +
                (state.tplMessage ? '<span class="quiet" style="font-size:13px">' + h(state.tplMessage) + '</span>' : '') +
            '</div>' +
        '</div></section>';


    return viewHead('Forumstext', 'Für den Beitrag nach der Besprechung.') + textPanel + logPanel + tplPanel;
}


// ======================================================
// KARTENDATEN LESEN / SCHREIBEN
// ======================================================

function readCardValues(cardId) {

    return t.get(cardId, 'shared', 'characterData', null).then(function (data) {
        return {...getStoredValues(data)};
    });
}


function writeCardValues(cardId, values) {

    return t.set(cardId, 'shared', 'characterData', {
        v: 2,
        values: values
    });
}


function pickChanged(values) {

    var picked = {};

    CHANGED_KEYS.forEach(function (key) {
        picked[key] = values[key] || '';
    });

    return picked;
}


function friendlyError(error) {

    if (error && (error.status === 401 || error.status === 403)) {
        return 'Trello hat die Änderung abgelehnt. Erlaube den Schreibzugriff erneut und versuche es noch einmal.';
    }

    return (error && error.message) || 'Unbekannter Fehler';
}


// ======================================================
// BESCHREIBUNG (Einheitsbeitritt / Beförderungen)
// ======================================================

/*
 * Vorlage auf den Karten:
 *
 *   ## Einheitsbeitritt
 *   - Aufgenommen am: 01.04.2026
 *   ## Beförderungen
 *   - Beförderung zum Lance Corporal: 01.04.2026
 *   - Beförderung zum Corporal:
 *   ...
 *   ## Kontakt
 *
 * Befördern zu X:      Zeile X = heute. Steht dort schon ein Datum,
 *                      bleibt das erste und das neue kommt in Klammern dahinter.
 * Degradieren zu X:    Zeilen aller Ränge über X werden geleert,
 *                      Zeile X behält ihr Datum.
 * Aufgenommen am:      wenn leer -> Datum, an dem die Karte erstellt wurde.
 *
 * Für "Rückgängig" werden nur die geänderten Zeilen gemerkt:
 *   { r: { rankId: alterWert }, j: alterWert, o: alteBeschreibung }
 */

var DESC_LINE = /^(\s*[-*+]\s*Beförderung zum\s+)(.+?)(\s*:)[ \t]*(.*)$/;
var DESC_JOIN = /^(\s*[-*+]\s*Aufgenommen am\s*:)[ \t]*(.*)$/;
var DESC_HEADING = /^\s*#{1,6}\s*\**\s*(.+?)\s*\**\s*$/;
var DESC_SPACER = '‌';


function descKey(text) {
    return String(text || '').toLowerCase().replace(/[^a-zäöüß0-9]/g, '');
}


function germanDate(iso) {
    var parts = String(iso || '').split('-');
    return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : iso;
}


// Trello-IDs beginnen mit dem Erstellungszeitpunkt (Sekunden, hex)
function cardCreatedIso(cardId) {

    var seconds = parseInt(String(cardId).slice(0, 8), 16);

    // Unplausibel (vor 2011 / in der Zukunft): heute nehmen
    if (!seconds || seconds < 1293840000 || seconds * 1000 > Date.now()) {
        return isoToday();
    }

    var date = new Date(seconds * 1000);

    return date.getFullYear() + '-' +
        String(date.getMonth() + 1).padStart(2, '0') + '-' +
        String(date.getDate()).padStart(2, '0');
}


// Ränge mit Zeile in der Beschreibung (ohne Interessenten), aufsteigend
function descRanks() {

    var field = getField(state.schema, 'rank');

    return ((field && field.options) || []).filter(function (option) {
        return option.id !== 'private-first-class' && option.id !== 'high-general';
    });
}


function restCard(cardId, method, params) {
    return ctCardApi(state.token, cardId, params, method);
}

function readDescription(cardId) {
    return restCard(cardId, 'GET', { fields: 'desc' }).then(function (card) {
        return card.desc || '';
    });
}


function writeDescription(cardId, desc) {
    return restCard(cardId, 'PUT', { desc: desc });
}


function emptyTemplate() {

    var lines = ['## Einheitsbeitritt', '', '- Aufgenommen am:', '', '## Beförderungen', ''];

    descRanks().forEach(function (option) {
        if (option.id !== 'commander') {
            lines.push('- Beförderung zum ' + option.label + ':');
        }
    });

    return lines.concat(['', DESC_SPACER, '', '## Kontakt', '', '- Forum:', '- Discord:', '- TeamSpeak:']).join('\n');
}


/*
 * Reine Textbearbeitung (ohne Trello), damit testbar.
 * Rückgabe: { desc, change } – change = null, wenn nichts zu tun war.
 */

function applyRankToDescription(desc, cardId, fromId, toId, todayIso) {

    var ranks = descRanks();
    var order = ranks.map(function (option) { return option.id; });
    var toIndex = order.indexOf(toId);
    var fromIndex = order.indexOf(fromId);   // Interessent = -1
    var up = toIndex > fromIndex;
    var today = germanDate(todayIso);

    var change = { r: {} };
    var original = desc;

    if (!/Beförderung zum/i.test(desc)) {

        // Noch keine Vorlage: anlegen. Alte Beschreibung (z. B. Bewerbungstext) bleibt darunter.
        if (desc.length <= 300) {
            change.o = desc;
        }

        desc = emptyTemplate() + (desc.trim() ? '\n\n' + desc : '');
    }


    var lines = desc.split('\n');
    var rankByKey = {};

    ranks.forEach(function (option) {
        rankByKey[descKey(option.label)] = option.id;
    });

    var targetLine = -1;
    var lastRankLine = -1;
    var promotionHeading = -1;


    lines.forEach(function (line, index) {

        var heading = DESC_HEADING.exec(line);

        if (heading && descKey(heading[1]) === 'beförderungen') {
            promotionHeading = index;
        }

        var join = DESC_JOIN.exec(line);

        if (join && !/\d{1,2}\.\d{1,2}\.\d{2,4}/.test(join[2])) {
            change.j = join[2];
            lines[index] = join[1] + ' ' + germanDate(cardCreatedIso(cardId));
            return;
        }

        var match = DESC_LINE.exec(line);

        if (!match) {
            return;
        }

        var rankId = rankByKey[descKey(match[2])];

        if (!rankId) {
            return;
        }

        lastRankLine = index;

        var rankIndex = order.indexOf(rankId);
        var value = match[4].trim();
        var next = value;

        if (rankId === toId && up) {

            targetLine = index;

            if (!/\d/.test(value)) {
                next = today;
            } else {
                // Erstes Datum bleibt, neues in Klammern (ältere Klammer wird ersetzt)
                next = value.replace(/\s*\(.*\)\s*$/, '') + ' (' + today + ')';
            }

        } else if (!up && rankIndex > toIndex && value) {

            next = '';
        }

        if (next !== value) {
            change.r[rankId] = value;
            lines[index] = match[1] + match[2] + match[3] + (next ? ' ' + next : '');
        }
    });


    // Zeile für den Zielrang fehlt (z. B. Commander): nach der letzten Rangzeile einfügen
    if (up && targetLine === -1 && toIndex !== -1) {

        var insertAt = lastRankLine !== -1 ? lastRankLine + 1 : (promotionHeading !== -1 ? promotionHeading + 2 : lines.length);

        lines.splice(insertAt, 0, '- Beförderung zum ' + ranks[toIndex].label + ': ' + today);
        change.r[toId] = null;   // null = Zeile wurde neu eingefügt
    }


    desc = lines.join('\n');

    if (desc === original) {
        return { desc: desc, change: null };
    }

    if (!Object.keys(change.r).length) {
        delete change.r;
    }

    return { desc: desc, change: change };
}


function undoDescriptionChange(desc, change) {

    if (change.hasOwnProperty('o')) {
        return change.o;
    }

    var ranks = descRanks();
    var rankByKey = {};

    ranks.forEach(function (option) {
        rankByKey[descKey(option.label)] = option.id;
    });

    var restore = change.r || {};

    return desc.split('\n').map(function (line) {

        var join = DESC_JOIN.exec(line);

        if (join && change.hasOwnProperty('j')) {
            return join[1] + (change.j ? ' ' + change.j : '');
        }

        var match = DESC_LINE.exec(line);
        var rankId = match && rankByKey[descKey(match[2])];

        if (!rankId || !restore.hasOwnProperty(rankId)) {
            return line;
        }

        if (restore[rankId] === null) {
            return undefined;   // eingefügte Zeile wieder weg
        }

        return match[1] + match[2] + match[3] + (restore[rankId] ? ' ' + restore[rankId] : '');

    }).filter(function (line) {
        return line !== undefined;
    }).join('\n');
}


function updateDescription(cardId, fromId, toId) {

    if (!state.token) {
        return Promise.resolve(null);
    }

    return readDescription(cardId).then(function (desc) {

        var result = applyRankToDescription(desc, cardId, fromId, toId, isoToday());

        if (!result.change) {
            return null;
        }

        return writeDescription(cardId, result.desc).then(function () {
            return result.change;
        });
    });
}


function restoreDescription(cardId, change) {

    return readDescription(cardId).then(function (desc) {

        var restored = undoDescriptionChange(desc, change);

        return restored === desc ? null : writeDescription(cardId, restored);
    });
}


// ======================================================
// AKTION: RANG ÄNDERN (BEFÖRDERN / DEGRADIEREN)
// ======================================================

/*
 * opts: { kind: 'p' | 'd' | 'tn', test: bool, testUntil: 'YYYY-MM-DD' }
 *
 * Nach oben:  Rang, Spalte, Position, letzte Beförderung = heute,
 *             optional Testzeit.
 * Nach unten: Rang, Spalte, Position, letzte Beförderung = heute,
 *             Testzeit wird gelöscht.
 *
 * Danach wird die Kartenbeschreibung nachgezogen (siehe BESCHREIBUNG).
 */

function changeRank(item, toId, opts) {

    var target = rungFor(toId);
    var up = rankIndexOf(toId) > rankIndexOf(item.rankId);
    var withTest = up && opts.test;

    if (!toId || toId === item.rankId) {
        return Promise.reject(new Error('Bitte einen anderen Rang wählen.'));
    }

    if (!target || !target.listId) {
        return Promise.reject(new Error('Für ' + rankLabel(toId) + ' gibt es keine passende Spalte auf dem Board.'));
    }

    if (!state.canWrite || !state.token) {
        return Promise.reject(new Error('Zum Verschieben der Karte fehlt der Schreibzugriff. Erlaube ihn und versuche es erneut.'));
    }

    if (withTest && (!parseDate(opts.testUntil) || opts.testUntil < isoToday())) {
        return Promise.reject(new Error('Bitte heute oder ein späteres Datum für die Testzeit wählen.'));
    }


    var cardId = item.card.id;
    var oldListId = item.card.idList;
    var moves = oldListId !== target.listId;
    var testUntil = withTest ? opts.testUntil : '';
    var before;


    return verifiedValues(item)

    .then(function (values) {

        before = values;

        checkLogSize([...state.forumLog,{k:opts.kind,c:cardId,n:item.card.name,f:item.rankId,r:toId,tu:testUntil,
            d:isoToday(),pv:{l:moves?oldListId:null,v:pickChanged(before)}}]);
        // 1. Karte verschieben (scheitert das, bleibt alles unverändert)
        return restCard(cardId,'GET',{fields:'idList'}).then(actual => {
            if (actual.idList !== oldListId) throw new Error('Karte wurde verschoben. Bitte aktualisieren.');
            return moves ? ctRestMoveCard(t, state.token, cardId, target.listId) : null;
        });
    })

    .then(function () {

        var next = Object.assign({}, before, {
            rank: toId,
            testUntil: testUntil
        });

        // Gilt fürs Befördern und Degradieren (Wartezeit startet neu)
        next.promotion = isoToday();

        var position = positionFor(toId);

        if (position || toId === 'private-first-class') next.position = position;

        // 2. Felder setzen – scheitert das, Karte zurückschieben
        return writeCardValues(cardId, next).catch(function (error) {

            if (!moves) {
                throw error;
            }

            return ctRestMoveCard(t, state.token, cardId, oldListId).then(function () {
                throw error;
            });
        });
    })

    .then(function () {

        // 3. Beschreibung anpassen – scheitert das, bleibt die Rangänderung trotzdem
        return updateDescription(cardId, item.rankId, toId).catch(function (error) {
            state.forumError = 'Beschreibung von ' + item.card.name + ' nicht angepasst: ' + friendlyError(error);
            return null;
        });
    })

    .then(function (descChange) {

        var entry = {
            k: opts.kind,
            c: cardId,
            n: item.card.name,
            f: item.rankId,
            r: toId,
            tu: testUntil,
            d: isoToday(),
            pv: { l: moves ? oldListId : null, v: pickChanged(before) }
        };

        if (descChange) {
            entry.pv.ds = descChange;
        }

        // 4. Protokoll für den Forumstext
        return saveLog(state.forumLog.concat([entry])).catch(function (error) {

            // Rangänderung ist durch – nur das Protokoll ging nicht
            state.forumError = 'Rang geändert, Protokoll nicht gespeichert. '+error.message;
        });
    });
}


// Befördern aus „Beförderungen → Möglich“
// ======================================================
// WARNUNG VOR DEM BEFÖRDERN / DEGRADIEREN
// ======================================================

/*
 * Alles, was gegen die Rangänderung spricht. Leer = direkt ausführen,
 * sonst erscheint mittig die Abfrage "Trotzdem?".
 */
/*
 * Adjutanten-Karte mit mehr Namen als Plätzen (z. B. 41st 4/3):
 * jede Person dieser Gruppe bekommt einen Datenfehler.
 */
function markOverfull(items, headcount) {

    var adjField = state.schema ? getField(state.schema, 'adjutant') : null;

    (headcount || []).forEach(function (entry) {

        if (entry.group !== 'adjutant' || !entry.max || entry.count <= entry.max) {
            return;
        }

        var optionId = entry.kind.replace(/^adjutant:/, '');

        items.forEach(function (item) {

            var raw = item.values.adjutant;
            var value = raw && adjField && typeof ctNormalizeValue === 'function' ? ctNormalizeValue(adjField, raw) : raw;

            if (item.isMember && value === optionId) {
                item.problems.push({
                    kind: 'adjutant-full',
                    severity: 'error',
                    text: 'Adjutant ' + entry.label + ' überbelegt (' + entry.count + '/' + entry.max + ')'
                });
            }
        });
    });
}


/*
 * Untereinheit gesetzt, aber deren Checkliste (Vorlage auf der Karte
 * "Checklisten Untereinheit") fehlt auf der Karte: Datenfehler.
 */
function markMissingUnitChecklist(items, cards) {

    if (typeof window.ctFindUnitMaster !== 'function') {
        return;
    }

    var master = window.ctFindUnitMaster(cards);

    if (!master || !Array.isArray(master.checklists)) {
        return;
    }

    items.forEach(function (item) {

        if (!item.values.unit || !Array.isArray(item.card.checklists) || /vorlage/i.test(item.card.name || '')) {
            return;
        }

        var template = window.ctUnitChecklistFor(window.ctUnitOptionId(state.schema, item.values.unit), state.schema, master.checklists);

        if (template && !item.card.checklists.some(function (list) {
            return window.ctSameChecklist(list.name, template.name);
        })) {
            item.problems.push({
                kind: 'unit-checklist',
                severity: 'warning',
                priority: 55,
                text: 'Checkliste „' + template.name + '“ fehlt'
            });
        }
    });
}


function rankWarnings(item, toId, mode) {

    var up = mode === 'up';
    var warnings = [];
    var target = rungFor(toId);
    var promotion = item.promotion;

    if (target && target.limit != null && target.count >= target.limit) {
        warnings.push('Rang voll: ' + target.label + ' ist schon ' + target.count + '/' + target.limit + ' belegt.');
    }

    if (up && promotion) {

        (promotion.reasons || []).forEach(function (reason) {

            if (reason.type === 'full') {
                return;
            }

            var text =
                reason.type === 'strike' ? 'Strike auf der Karte: ' + reason.text :
                reason.type === 'wait' ? 'Wartezeit nicht um: ' + reason.text :
                reason.type === 'test' ? 'Testzeit läuft noch (' + reason.text + ')' :
                reason.type === 'training' && (promotion.missingTrainings || []).length ? '' :
                reason.text;

            if (text) {
                warnings.push(text + '.');
            }
        });

        (promotion.missingTrainings || []).forEach(function (name) {
            warnings.push('Fortbildung „' + name + '“ nicht absolviert.');
        });

        if (promotion.toId && toId !== promotion.toId && rankIndexOf(toId) > rankIndexOf(promotion.toId)) {
            warnings.push('Überspringt Ränge: Die Kriterien wurden nur für ' + rankLabel(promotion.toId) + ' geprüft.');
        }
    }

    dataProblems(item).forEach(function (problem) {
        warnings.push('Datenfehler: ' + problem.text + '.');
    });

    return warnings.filter(function (text, index, all) {
        return all.indexOf(text) === index;
    });
}


function confirmRankChange(item, toId, mode) {

    var warnings = rankWarnings(item, toId, mode);

    if (!warnings.length) {
        return Promise.resolve(true);
    }

    var verb = mode === 'up' ? 'befördern' : 'degradieren';

    return askWarnings(
        item.card.name + ' zum ' + rankLabel(toId) + ' ' + verb + '?',
        warnings,
        'Ja, trotzdem ' + verb,
        mode === 'up' ? 'primary' : 'danger'
    );
}


function askWarnings(title, warnings, yesLabel, kind) {

    return new Promise(function (resolve) {

        var previous = document.activeElement;
        var overlay = document.createElement('div');

        overlay.className = 'confirm-overlay';
        overlay.innerHTML =
            '<div class="confirm-box" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle">' +
                '<p class="confirm-kicker">Achtung!</p>' +
                '<h3 id="confirmTitle">' + h(title) + '</h3>' +
                '<ul class="confirm-list">' +
                    warnings.map(function (text) { return '<li>' + h(text) + '</li>'; }).join('') +
                '</ul>' +
                '<div class="confirm-buttons">' +
                    '<button type="button" class="btn" data-confirm-no>Nein, abbrechen</button>' +
                    '<button type="button" class="btn ' + kind + '" data-confirm-yes>' + h(yesLabel) + '</button>' +
                '</div>' +
            '</div>';

        function close(answer) {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (previous && previous.focus) previous.focus();
            resolve(answer);
        }

        function onKey(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                close(false);
            }
        }

        overlay.addEventListener('click', function (event) {
            if (event.target === overlay || event.target.closest('[data-confirm-no]')) {
                close(false);
            } else if (event.target.closest('[data-confirm-yes]')) {
                close(true);
            }
        });

        document.addEventListener('keydown', onKey, true);
        document.body.appendChild(overlay);

        // Sicherer Standard: "Nein" hat den Fokus
        overlay.querySelector('[data-confirm-no]').focus();
    });
}


// ======================================================
// STRIKE VERGEBEN (Personal)
// ======================================================

var STRIKE_LEVELS = [1, 2, 3];

var STRIKE_HINT = {
    1: 'Verwarnung. In begründeten Einzelfällen optional mit Degradierung (§8.1).',
    2: 'Hat grundsätzlich eine Degradierung zur Folge (§8.2).',
    3: 'Hat zwingend den Ausschluss aus der Einheit zur Folge (§8.3).'
};


// Label für Stufe 1/2/3: bevorzugt die in den Einstellungen gewählten Strike-Labels
function strikeLabelFor(level) {

    var pattern = new RegExp('^\\s*' + level + '\\.?\\s*strike', 'i');
    var chosen = (state.promo && state.promo.strikeLabels) || [];
    var labels = (state.boardLabels || []).filter(function (label) { return pattern.test(label.name || ''); });

    return labels.find(function (label) { return chosen.indexOf(label.id) !== -1; }) || labels[0] || null;
}


function currentStrikeLevel(item) {

    var level = 0;

    (item.card.labels || []).filter(isStrikeLabel).forEach(function (label) {
        var match = /(\d)\.?\s*strike/i.exec(label.name || '');
        if (match) level = Math.max(level, +match[1]);
    });

    return level;
}


function askStrike(item) {

    return new Promise(function (resolve) {

        var current = currentStrikeLevel(item);
        var level = Math.min(3, current + 1);
        var end = isoInDays(14);
        var previous = document.activeElement;

        var overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';

        function draw(error) {

            var missing = STRIKE_LEVELS.filter(function (n) { return !strikeLabelFor(n); });

            overlay.innerHTML =
                '<form novalidate class="confirm-box strike-box" role="dialog" aria-modal="true" aria-labelledby="strikeTitle">' +
                    '<p class="confirm-kicker">Strike vergeben</p>' +
                    '<h3 id="strikeTitle">' + h(item.card.name) + ' <span class="quiet">' + h(rankLabel(item.rankId) || '') + '</span></h3>' +
                    (current ? '<p class="strike-current">Hat aktuell den ' + current + '. Strike' + (item.strike && item.strike.end ? ' bis ' + h(formatDate(item.strike.end)) : '') + '. Er wird ersetzt.</p>' : '') +
                    '<div class="strike-field"><span>Stufe</span><div class="segment" role="radiogroup">' +
                        STRIKE_LEVELS.map(function (n) {
                            return '<button type="button" data-level="' + n + '" aria-pressed="' + (n === level) + '"' + (strikeLabelFor(n) ? '' : ' disabled title="Label fehlt auf dem Board"') + '>' + n + '. Strike</button>';
                        }).join('') +
                    '</div></div>' +
                    '<p class="strike-hint">' + h(STRIKE_HINT[level]) + '</p>' +
                    '<label class="strike-field"><span>Grund</span><input type="text" name="reason" maxlength="120" placeholder="z. B. §4.7"></label>' +
                    '<div class="strike-field"><span>Bis</span><div class="strike-date">' +
                        '<input type="date" name="end" value="' + h(end) + '">' +
                        [7, 14, 30].map(function (d) { return '<button type="button" class="btn btn-small" data-days="' + d + '">' + d + ' Tage</button>'; }).join('') +
                    '</div></div>' +
                    (missing.length ? '<p class="action-hint">Auf dem Board fehlt ein Label für: ' + missing.map(function (n) { return n + '. Strike'; }).join(', ') + '.</p>' : '') +
                    (error ? '<p class="action-error">' + h(error) + '</p>' : '') +
                    '<div class="confirm-buttons">' +
                        '<button type="button" class="btn" data-confirm-no>Abbrechen</button>' +
                        '<button type="submit" class="btn danger">Strike vergeben</button>' +
                    '</div>' +
                '</form>';
        }

        function close(answer) {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (previous && previous.focus) previous.focus();
            resolve(answer);
        }

        function onKey(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                close(null);
            }
        }

        function readForm() {
            var reasonInput = overlay.querySelector('input[name="reason"]');
            var endInput = overlay.querySelector('input[name="end"]');
            return { reason: reasonInput ? reasonInput.value : '', end: endInput ? endInput.value : end };
        }

        overlay.addEventListener('click', function (event) {

            var target = event.target;

            if (target === overlay || target.closest('[data-confirm-no]')) {
                close(null);
                return;
            }

            var levelButton = target.closest('[data-level]');
            var daysButton = target.closest('[data-days]');

            if (levelButton || daysButton) {
                var form = readForm();
                end = form.end;
                if (levelButton) level = +levelButton.getAttribute('data-level');
                if (daysButton) end = isoInDays(+daysButton.getAttribute('data-days'));
                draw();
                overlay.querySelector('input[name="reason"]').value = form.reason;
            }
        });

        overlay.addEventListener('submit', function (event) {

            event.preventDefault();

            var form = readForm();
            var reason = form.reason.replace(/\s+/g, ' ').trim();

            if (!reason) {
                draw('Bitte einen Grund eintragen.');
                overlay.querySelector('input[name="end"]').value = form.end;
                overlay.querySelector('input[name="reason"]').focus();
                return;
            }

            if (!parseDate(form.end) || form.end < isoToday()) {
                draw('Bitte ein Datum ab heute wählen.');
                overlay.querySelector('input[name="reason"]').value = reason;
                return;
            }

            if (!strikeLabelFor(level)) {
                draw('Für den ' + level + '. Strike gibt es kein Label auf dem Board.');
                overlay.querySelector('input[name="reason"]').value = reason;
                return;
            }

            close({ level: level, reason: reason, end: form.end });
        });

        document.addEventListener('keydown', onKey, true);
        draw();
        document.body.appendChild(overlay);
        overlay.querySelector('input[name="reason"]').focus();
    });
}


// ======================================================
// NEUES MITGLIED
// ======================================================

/*
 * "Neues Mitglied" im Personal: legt die Karte in der Spalte des Rangs an
 * (Interessenten bzw. Lance Corporal), setzt Rang, Position, ID und
 * Letzte Beförderung (= Aufgenommen am), trägt "Aufgenommen am" in die
 * Beschreibung ein und kopiert die Checklisten "Fortbildungen" und "Orden"
 * von der Karte "Vorlage-Mitglied".
 */

var NEW_MEMBER_RANKS = ['private-first-class', 'lance-corporal'];
var NEW_MEMBER_TEMPLATE = 'vorlagemitglied';
var NEW_MEMBER_CHECKLISTS = ['Fortbildungen', 'Orden'];

function memberTemplateCard() {
    return (state.allCards || []).find(function (card) {
        return descKey(card.name) === NEW_MEMBER_TEMPLATE;
    }) || null;
}

function newMemberRankLabel(rankId) {
    return rankId === 'private-first-class' ? 'Interessent (PFC)' : rankLabel(rankId);
}

function askNewMember() {

    return new Promise(function (resolve) {

        var form = { name: '', ctId: '', rank: NEW_MEMBER_RANKS[0], joined: isoToday() };
        var previous = document.activeElement;
        var overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';

        function draw(error) {

            var rung = rungFor(form.rank);

            overlay.innerHTML =
                '<form novalidate class="confirm-box member-box" role="dialog" aria-modal="true" aria-labelledby="memberTitle">' +
                    '<p class="confirm-kicker">Personal</p>' +
                    '<h3 id="memberTitle">Neues Mitglied</h3>' +
                    '<label class="strike-field"><span>Name</span><input type="text" name="name" maxlength="80" placeholder="z. B. Able-3333 | Cooldown"></label>' +
                    '<label class="strike-field"><span>ID</span><input type="text" name="ctId" maxlength="20" placeholder="z. B. 62-7597"></label>' +
                    '<div class="strike-field"><span>Rang</span><div class="segment" role="radiogroup">' +
                        NEW_MEMBER_RANKS.map(function (id) {
                            var target = rungFor(id);
                            return '<button type="button" data-member-rank="' + id + '" aria-pressed="' + (id === form.rank) + '"' +
                                (target && target.listId ? '' : ' disabled title="Spalte fehlt auf dem Board"') + '>' + h(newMemberRankLabel(id)) + '</button>';
                        }).join('') +
                    '</div></div>' +
                    '<label class="strike-field"><span>Aufgenommen</span><input type="date" name="joined" value="' + h(form.joined) + '" max="' + h(isoToday()) + '"></label>' +
                    '<p class="member-hint">Kommt in die Spalte „' + h(rung ? rung.label : '') + '“' +
                        (rung && rung.limit != null ? ' (' + rung.count + '/' + rung.limit + ')' : '') +
                        '. Letzte Beförderung = Aufgenommen am. Checklisten „Fortbildungen“ und „Orden“ kommen von „Vorlage-Mitglied“.</p>' +
                    (error ? '<p class="action-error">' + h(error) + '</p>' : '') +
                    '<div class="confirm-buttons">' +
                        '<button type="button" class="btn" data-confirm-no>Abbrechen</button>' +
                        '<button type="submit" class="btn primary">Mitglied anlegen</button>' +
                    '</div>' +
                '</form>';

            overlay.querySelector('input[name="name"]').value = form.name;
            overlay.querySelector('input[name="ctId"]').value = form.ctId;
        }

        function read() {
            form.name = overlay.querySelector('input[name="name"]').value;
            form.ctId = overlay.querySelector('input[name="ctId"]').value;
            form.joined = overlay.querySelector('input[name="joined"]').value;
        }

        function close(answer) {
            document.removeEventListener('keydown', onKey, true);
            overlay.remove();
            if (previous && previous.focus) previous.focus();
            resolve(answer);
        }

        function onKey(event) {
            if (event.key === 'Escape') {
                event.preventDefault();
                close(null);
            }
        }

        function fail(text, focus) {
            draw(text);
            var input = overlay.querySelector('input[name="' + focus + '"]');
            if (input) input.focus();
        }

        overlay.addEventListener('click', function (event) {

            var target = event.target;

            if (target === overlay || target.closest('[data-confirm-no]')) {
                close(null);
                return;
            }

            var rankButton = target.closest('[data-member-rank]');

            if (rankButton) {
                read();
                form.rank = rankButton.getAttribute('data-member-rank');
                draw();
            }
        });

        overlay.addEventListener('submit', function (event) {

            event.preventDefault();
            read();

            var name = form.name.replace(/\s+/g, ' ').trim();
            var ctId = form.ctId.replace(/\s+/g, '').trim();
            var key = descKey(name);

            if (!name) return fail('Bitte einen Namen eintragen.', 'name');

            if (state.result.items.some(function (item) { return descKey(item.card.name) === key; })) {
                return fail('Eine Karte „' + name + '“ gibt es schon.', 'name');
            }

            if (ctId && state.result.items.some(function (item) { return String(item.ctId || '').toLowerCase() === ctId.toLowerCase(); })) {
                return fail('Die ID ' + ctId + ' ist schon vergeben.', 'ctId');
            }

            if (!parseDate(form.joined) || form.joined > isoToday()) {
                return fail('Bitte ein Datum bis heute wählen.', 'joined');
            }

            if (!memberTemplateCard()) {
                return fail('Die Karte „Vorlage-Mitglied“ fehlt auf dem Board.');
            }

            close({ name: name, ctId: ctId, rank: form.rank, joined: form.joined });
        });

        document.addEventListener('keydown', onKey, true);
        draw();
        document.body.appendChild(overlay);
        overlay.querySelector('input[name="name"]').focus();
    });
}


// Beschreibung der Vorlage: "Aufgenommen am" und (bei LCPL) die
// Zeile "Beförderung zum Lance Corporal" bekommen das Datum.
function newMemberDescription(desc, rankId, joinedIso) {

    var date = germanDate(joinedIso);
    var label = descKey(rankLabel(rankId));
    var lines = String(desc || '').split('\n');
    var joined = false;

    lines = lines.map(function (line) {

        var join = DESC_JOIN.exec(line);

        if (join) {
            joined = true;
            return join[1] + ' ' + date;
        }

        var rank = DESC_LINE.exec(line);

        if (rank && rankId !== 'private-first-class' && descKey(rank[2]) === label && !rank[4].trim()) {
            return rank[1] + rank[2] + rank[3] + ' ' + date;
        }

        return line;
    });

    // Vorlage ohne diese Zeile: Text behalten, Abschnitt voranstellen.
    return (joined ? '' : '## Einheitsbeitritt\n\n- Aufgenommen am: ' + date + '\n\n') + lines.join('\n');
}


function wait(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
}


async function createMember(choice) {

    if (!state.canWrite || !state.token) {
        throw new Error('Zum Anlegen fehlt der Schreibzugriff. Erlaube ihn und versuche es erneut.');
    }

    var rung = rungFor(choice.rank);
    var template = memberTemplateCard();

    if (!rung || !rung.listId) throw new Error('Für ' + newMemberRankLabel(choice.rank) + ' gibt es keine passende Spalte auf dem Board.');
    if (!template) throw new Error('Die Karte „Vorlage-Mitglied“ fehlt auf dem Board.');

    var token = state.token;
    var source = await Promise.all([
        ctRequest(token, 'cards/' + encodeURIComponent(template.id), { fields: 'desc' }),
        ctRequest(token, 'cards/' + encodeURIComponent(template.id) + '/checklists', { fields: 'name', checkItems: 'none' })
    ]);

    var checklists = NEW_MEMBER_CHECKLISTS.map(function (name) {
        var found = (source[1] || []).find(function (list) { return descKey(list.name) === descKey(name); });
        if (!found) throw new Error('Auf „Vorlage-Mitglied“ fehlt die Checkliste „' + name + '“.');
        return found;
    });

    var card = await ctRequest(token, 'cards', {
        idList: rung.listId,
        name: choice.name,
        desc: newMemberDescription((source[0] && source[0].desc) || emptyTemplate(), choice.rank, choice.joined),
        pos: 'bottom'
    }, 'POST');

    if (!card || !card.id) throw new Error('Trello hat die Karte nicht angelegt.');

    // Ab hier existiert die Karte: Teilfehler sammeln statt abbrechen,
    // damit die Übersicht neu lädt und niemand die Karte doppelt anlegt.
    var failed = [];

    var values = {};
    var fieldIds = (state.schema.fields || []).map(function (field) { return field.id; });

    [['rank', choice.rank],
     ['position', choice.rank === 'private-first-class' ? '' : positionFor(choice.rank)],
     ['promotion', choice.joined],
     ['ctId', choice.ctId]].forEach(function (pair) {
        if (fieldIds.indexOf(pair[0]) !== -1 && pair[1]) values[pair[0]] = pair[1];
    });

    // Die neue Karte ist für Trello nicht sofort im Board bekannt.
    for (var attempt = 0; attempt < 8; attempt++) {
        try {
            await writeCardValues(card.id, values);
            break;
        } catch (error) {
            if (attempt === 7) failed.push('Felder (Rang, ID, Letzte Beförderung)');
            else await wait(1500);
        }
    }

    for (const list of checklists) {
        try {
            await ctRequest(token, 'cards/' + encodeURIComponent(card.id) + '/checklists', {
                idChecklistSource: list.id, name: list.name, pos: 'bottom'
            }, 'POST');
        } catch (error) {
            failed.push('Checkliste „' + list.name + '“');
        }
    }

    if (failed.length) {
        state.forumError = 'Karte „' + choice.name + '“ ist angelegt, es fehlt aber: ' + failed.join(', ') + '. Bitte in der Karte nachtragen.';
    }
}


/* Labels, Ablauf und Grund gemeinsam ändern. Bei Teilfehlern bereits bestätigte
   Schritte rückwärts ausgleichen. Fremde Labels bleiben immer unberührt. */
async function applyStrike(id, existing, wanted, changes, changeHistory) {
    const remove = existing.filter(key=>!wanted.includes(key));
    const add = wanted.filter(key=>!existing.includes(key));
    const rollback = [];
    const label = (key,method) => ctLabelApi(state.token,id,key,method);
    try {
        for (const key of add) {
            await label(key,'POST');
            rollback.push(()=>label(key,'DELETE'));
        }
        for (const key of remove) {
            await label(key,'DELETE');
            rollback.push(()=>label(key,'POST'));
        }
        const values = await readCardValues(id);
        const old = Object.fromEntries(Object.keys(changes).map(key=>[key,values[key] || '']));
        await writeCardValues(id,{...values,...changes});
        rollback.push(async()=>writeCardValues(id,{...await readCardValues(id),...old}));
        const desc = await readDescription(id);
        const next = changeHistory(desc);
        if (next !== desc) await writeDescription(id,next);
    } catch (error) {
        let partial = false;
        for (const revert of rollback.reverse()) {
            try { await revert(); } catch { partial = true; }
        }
        if (partial) throw new Error('Strike nur teilweise zurückgesetzt. Bitte Label, Beschreibung und Felder der Karte prüfen.');
        throw error;
    }
}

async function liveStrikeIds(id) {
    const card = await restCard(id,'GET',{fields:'labels'});
    if (!Array.isArray(card.labels)) throw new Error('Labels nicht lesbar.');
    return card.labels.filter(isStrikeLabel).map(l=>l.id).sort();
}

async function giveStrike(item, choice) {
    if (!state.canWrite || !state.token) throw new Error('Zum Vergeben eines Strikes fehlt der Schreibzugriff.');
    const id = item.card.id, label = strikeLabelFor(choice.level);
    if (!label) throw new Error('Das Strike-Label fehlt auf dem Board.');
    const present = (item.card.labels || []).filter(isStrikeLabel);
    const ids = await liveStrikeIds(id);
    if (JSON.stringify(ids) !== JSON.stringify(present.map(l=>l.id).sort()))
        throw new Error('Die Strike-Labels haben sich geändert. Bitte aktualisieren.');
    const field = state.strikeField?.id;
    const values = await verifiedValues(item);
    const changes = {strikeReason:choice.reason};
    if (field) changes[field]=choice.end;
    const entry = {
        k:'s',c:id,n:item.card.name,f:item.rankId,r:item.rankId,d:isoToday(),sl:label.name,sg:choice.reason,se:choice.end,
        pv:{add:label.id,had:ids.includes(label.id)?1:0,rm:ids.filter(key=>key!==label.id),
            rmn:present.map(l=>l.name),end:field ? values[field] || '' : '',sr:values.strikeReason || ''}
    };
    checkLogSize([...state.forumLog,entry]);
    await applyStrike(id,ids,[label.id],changes,desc=>{
        const today = germanDate(entry.d);
        for (const old of present) desc = ctStrikeHistory(desc,old.name || 'Strike','','replaced',today);
        return ctStrikeHistory(desc,label.name,germanDate(choice.end),'active',today,choice.reason);
    });
    try { await saveLog([...state.forumLog,entry]); }
    catch (error) { state.forumError = 'Strike vergeben, aber nicht protokolliert. '+friendlyError(error); }
}

async function undoStrike(entry) {
    if (!state.canWrite || !state.token) throw new Error('Zum Zurücknehmen fehlt der Schreibzugriff.');
    const pv = entry.pv;
    const field = state.strikeField?.id;
    const ids = await liveStrikeIds(entry.c);
    const values = await readCardValues(entry.c);
    if (ids.length!==1 || ids[0]!==pv.add || (field && values[field]!==entry.se) ||
            (values.strikeReason || '')!==(entry.sg || ''))
        throw new Error('Strike inzwischen geändert oder abgelaufen. Bitte Karte prüfen.');
    const changes = {strikeReason:pv.sr || ''};
    if (field) changes[field]=pv.end || '';
    const wanted = [...(pv.rm || []),...(pv.had ? [pv.add] : [])];
    return applyStrike(entry.c,ids,wanted,changes,desc=>{

        var endGerman = germanDate(entry.se);
        var replacedOn = '(ersetzt am ' + germanDate(entry.d) + ')';
        var replaced = (pv.rmn || []).map(function (name) { return name.toLowerCase(); });
        var removed = false;

        var next = desc.split('\n').filter(function (line) {
            var match = /^\s*[-*+]\s*(.*?strike)\s*:\s*(.*)$/i.exec(line);
            if (!removed && match && match[1].trim().toLowerCase() === String(entry.sl).toLowerCase() &&
                match[2].indexOf(endGerman) !== -1 && !/abgelaufen|ersetzt/i.test(match[2])) {
                removed = true;
                return false;
            }
            return true;
        }).map(function (line) {
            var match = /^\s*[-*+]\s*(.*?strike)\s*:/i.exec(line);
            return match && replaced.indexOf(match[1].trim().toLowerCase()) !== -1 && line.indexOf(replacedOn) !== -1
                ? line.replace(' ' + replacedOn, '').replace(replacedOn, '')
                : line;
        }).join('\n');

        // leerer Abschnitt "## Strikes" wieder weg
        next = next.replace(/\n*##\s*Strikes\s*\n+(?=##|\u200c|$)/i, '\n\n');

        return next;
    });
}


function promote(item) {

    return changeRank(item, item.promotion.toId, {
        kind: 'p',
        test: state.action.test,
        testUntil: state.action.testUntil
    });
}


function openRankAction(cardId, mode) {

    var item = findItem(cardId);

    if (!item) {
        return;
    }

    // Zweiter Klick auf denselben Button schließt das Feld
    if (rankActionOpen(item) && state.action.mode === mode) {
        state.action = null;
        render();
        return;
    }

    var choices = rankChoices(item, mode === 'up' ? 'up' : 'down');

    if (!choices.length) {
        return;
    }

    state.action = {
        type: 'rank',
        mode: mode,
        cardId: cardId,
        toId: choices[0],
        test: false,
        testUntil: isoInDays(14)
    };

    render();
}


// ======================================================
// AKTION: TESTZEIT BESTANDEN / VERLÄNGERN
// ======================================================

function changeTest(item, kind, newDate) {

    var cardId = item.card.id;
    var before;

    return verifiedValues(item)

    .then(function (values) {

        before = values;
        checkLogSize([...state.forumLog,{k:kind,c:cardId,n:item.card.name,f:item.rankId,r:item.rankId,
            tu:kind==='tv'?newDate:before.testUntil,d:isoToday(),pv:{l:null,v:pickChanged(before)}}]);

        return writeCardValues(cardId, Object.assign({}, values, { testUntil: newDate || '' }));
    })

    .then(function () {

        return saveLog(state.forumLog.concat([{
            k: kind,
            c: cardId,
            n: item.card.name,
            f: item.rankId,
            r: item.rankId,
            tu: kind === 'tv' ? newDate : (before.testUntil || ''),
            d: isoToday(),
            pv: { l: null, v: pickChanged(before) }
        }])).catch(function (error) {
            state.forumError = error.message;
        });
    });
}


// ======================================================
// AKTION: RÜCKGÄNGIG
// ======================================================

async function restoreValues(entry) {
    const id = entry.c;
    const values = await readCardValues(id);
    const onlyTest = ['tb','tv'].includes(entry.k);
    const expected = onlyTest ? {...entry.pv.v, testUntil:entry.k === 'tb' ? '' : entry.tu} :
        {rank:entry.r,promotion:entry.d,testUntil:entry.tu,
            position:positionFor(entry.r) || (entry.r === 'private-first-class' ? '' : entry.pv.v.position)};
    const keys = onlyTest ? ['testUntil'] : CHANGED_KEYS;
    if (keys.some(key => (values[key] || '') !== (expected[key] || '')))
        throw new Error('Die Karte wurde inzwischen geändert. Rückgängig würde neuere Daten überschreiben.');
    const restored = {...values};
    for (const key of keys) restored[key] = entry.pv.v[key] || '';
    if (entry.pv.l) {
        if (!state.canWrite || !state.token) throw new Error('Zum Zurückschieben fehlt der Schreibzugriff.');
        const actual = await restCard(id,'GET',{fields:'idList'});
        if (actual.idList !== rungFor(entry.r)?.listId) throw new Error('Karte wurde inzwischen verschoben. Bitte prüfen.');
        await ctRestMoveCard(t,state.token,id,entry.pv.l);
        try { await writeCardValues(id,restored); }
        catch (error) {
            await ctRestMoveCard(t,state.token,id,actual.idList);
            throw error;
        }
    } else await writeCardValues(id,restored);
}

function undo(index) {

    var entry = state.forumLog[index];

    if (!entry) {
        return Promise.resolve();
    }

    if (state.forumLog.slice(index+1).some(later => later.c === entry.c))
        return Promise.reject(new Error('Bitte zuerst die neuere Aktion dieser Person rückgängig machen.'));
    if (!entry.pv) return Promise.reject(new Error('Dieser Eintrag enthält keine Wiederherstellungsdaten.'));
    if (entry.k === 's') {
        return undoStrike(entry).then(function () {
            var log = state.forumLog.slice();
            log.splice(index, 1);
            return saveLog(log);
        });
    }


    return restoreValues(entry).then(function () {


        if (!entry.pv || !entry.pv.ds) {
            return null;
        }

        return restoreDescription(entry.c, entry.pv.ds).catch(function (error) {
            state.forumError = 'Beschreibung von ' + entry.n + ' nicht zurückgesetzt: ' + friendlyError(error);
        });
    })

    .then(function () {

        var log = state.forumLog.slice();

        log.splice(index, 1);

        return saveLog(log);
    });
}


// ======================================================
// KLICKS IM INHALT
// ======================================================

async function checkLog() {
    const live = await t.get('board','private','ctForumLog',[]);
    if (state.logUnreadable || JSON.stringify(live || []) !== JSON.stringify(state.forumLog))
        throw new Error('Das Protokoll hat sich geändert. Bitte aktualisieren.');
}

async function verifiedValues(item) {
    const values = await readCardValues(item.card.id);
    for (const key of [...CHANGED_KEYS,'strikeReason',state.strikeField?.id].filter(Boolean)) {
        if ((values[key] || '') !== (item.values[key] || ''))
            throw new Error('Die Karte wurde zwischenzeitlich geändert. Bitte zuerst aktualisieren.');
    }
    return values;
}

async function runAction(operation) {
    if (state.mutating || state.loading) return;
    state.mutating = true;
    state.forumError = '';
    if (state.action) { state.action.busy = true; state.action.error = ''; }
    els.content.inert = true;
    els.search.disabled = els.refresh.disabled = true;
    render();
    let success = false;
    try {
        await checkLog();
        await operation();
        state.action = null;
        state.focusId = null;
        success = true;
    } catch (error) {
        if (state.action) {
            state.action.busy = false;
            state.action.error = friendlyError(error);
        } else state.forumError = friendlyError(error);
    } finally {
        state.mutating = false;
        els.search.disabled = els.refresh.disabled = els.content.inert = false;
    }
    if (success) {
        await load();
        if (!state.forumError && els.error.hidden) CTUI.toast('Änderung gespeichert');
    } else render();
}

els.content.addEventListener('click', function (event) {

    var el;
    if (state.mutating || state.loading) return;
    if (event.target.closest('[data-dismiss]')) { state.forumError = ''; render(); return; }
    if (handleOverviewClick(event)) return;
    if (event.target.closest('[data-people-filter],[data-clear-rank],[data-reset]')) state.action=null;
    if ((el = event.target.closest('[data-go]'))) {
        var target = el.getAttribute('data-go');
        go(target, target === 'people' ? { rank: null, filter: 'all' } : {});
        return;
    }

    if ((el = event.target.closest('[data-rank]'))) {
        go('people', { rank: el.getAttribute('data-rank'), filter: 'all' });
        return;
    }

    if ((el = event.target.closest('[data-people-filter]'))) {
        state.rankFilter = null;
        state.peopleFilter = el.getAttribute('data-people-filter');
        render();
        return;
    }

    if (event.target.closest('[data-clear-rank]')) {
        state.rankFilter = null;
        render();
        return;
    }

    if (event.target.closest('[data-reset]')) {
        state.rankFilter = null;
        state.peopleFilter = 'all';
        state.search = '';
        els.search.value = '';
        render();
        return;
    }


    // ---------- Befördern ----------

    if ((el = event.target.closest('[data-promote]'))) {
        state.action = { type: 'promote', cardId: el.getAttribute('data-promote'), test: false, testUntil: isoInDays(14) };
        render();
        return;
    }

    if (event.target.closest('[data-test-toggle]')) {
        state.action.test = event.target.checked;
        render();
        return;
    }

    if ((el = event.target.closest('[data-test-days]'))) {
        var days = Number(el.getAttribute('data-test-days'));
        var base = state.action.type === 'extend' ? (parseDate(state.action.base) || getToday()) : getToday();
        var date = new Date(base.getTime());
        date.setDate(date.getDate() + days);
        state.action.testUntil = isoDate(date);
        render();
        return;
    }

    if (event.target.closest('[data-cancel]')) {
        state.action = null;
        render();
        return;
    }

    if (event.target.closest('[data-confirm-promote]')) {
        var item = findItem(state.action.cardId);
        if (item) {
            confirmRankChange(item, item.promotion.toId, 'up').then(function (ok) {
                if (ok) runAction(() => promote(item));
            });
        }
        return;
    }


    // ---------- Rang ändern (Personal / Testzeit nicht bestanden) ----------

    if (event.target.closest('[data-new-member]')) {
        askNewMember().then(function (choice) {
            if (choice) {
                state.action = null;
                runAction(() => createMember(choice));
            }
        });
        return;
    }

    if ((el = event.target.closest('[data-strike-open]'))) {
        var strikeItem = findItem(el.getAttribute('data-strike-open'));
        if (strikeItem) {
            askStrike(strikeItem).then(function (choice) {
                if (choice) {
                    state.action = null;
                    runAction(() => giveStrike(strikeItem, choice));
                }
            });
        }
        return;
    }

    if ((el = event.target.closest('[data-strike-tab]'))) {
        state.strikeTab = el.getAttribute('data-strike-tab');
        render();
        return;
    }

    if ((el = event.target.closest('[data-strike-range]'))) {
        state.strikeRange = el.getAttribute('data-strike-range');
        render();
        return;
    }

    if ((el = event.target.closest('[data-rank-open]'))) {
        openRankAction(el.getAttribute('data-id'), el.getAttribute('data-rank-open'));
        return;
    }

    if ((el = event.target.closest('[data-test-fail]'))) {
        openRankAction(el.getAttribute('data-test-fail'), 'fail');
        return;
    }

    if (event.target.closest('[data-confirm-rank]')) {
        var rankItem = findItem(state.action.cardId);
        if (rankItem) {
            var rankAction = state.action;
            confirmRankChange(rankItem, rankAction.toId, rankAction.mode).then(function (ok) {
                if (!ok || state.action !== rankAction) return;
                runAction(() => changeRank(rankItem, rankAction.toId, {
                    kind: RANK_MODES[rankAction.mode].kind,
                    test: rankAction.mode === 'up' && rankAction.test,
                    testUntil: rankAction.testUntil
                }));
            });
        }
        return;
    }

    // ---------- Testzeit ----------

    if ((el = event.target.closest('[data-test-pass]'))) {
        var passed = findItem(el.getAttribute('data-test-pass'));
        state.action = null;
        if (passed) runAction(() => changeTest(passed, 'tb', ''));
        return;
    }

    if ((el = event.target.closest('[data-test-extend]'))) {
        var extendItem = findItem(el.getAttribute('data-test-extend'));
        var current = extendItem && extendItem.values.testUntil;
        var start = parseDate(current) && parseDate(current) > getToday() ? current : isoToday();
        var proposal = new Date(parseDate(start).getTime());
        proposal.setDate(proposal.getDate() + 7);
        state.action = { type: 'extend', cardId: el.getAttribute('data-test-extend'), base: start, testUntil: isoDate(proposal) };
        render();
        return;
    }

    if (event.target.closest('[data-confirm-extend]')) {
        var toExtend = findItem(state.action.cardId);
        if (!parseDate(state.action.testUntil) || state.action.testUntil <= state.action.base) {
            state.action.error = 'Bitte ein späteres Datum für die Verlängerung wählen.';
            render();
            return;
        }
        if (toExtend) runAction(() => changeTest(toExtend, 'tv', state.action.testUntil));
        return;
    }


    // ---------- Forumstext ----------

    if ((el = event.target.closest('[data-copy-forum]'))) {
        var button = el;
        copyText(forumText())
            .then(function () { flash(button, 'Kopiert'); })
            .catch(function () { flash(button, 'Kopieren fehlgeschlagen'); });
        return;
    }

    if (event.target.closest('[data-clear-log]')) {
        if (!window.confirm('Privates Protokoll und Rückgängig-Verlauf leeren? Die Trello-Karten bleiben unverändert.')) return;
        state.forumError = '';
        runAction(() => saveLog([]));
        return;
    }

    if ((el = event.target.closest('[data-undo]'))) {
        state.forumError = '';
        state.action = null;
        runAction(() => undo(Number(el.getAttribute('data-undo'))));
        return;
    }

    if ((el = event.target.closest('[data-drop]'))) {
        var log = state.forumLog.slice();
        log.splice(Number(el.getAttribute('data-drop')), 1);
        state.forumError = '';
        runAction(() => saveLog(log));
        return;
    }

    if (event.target.closest('[data-save-tpl]')) {
        saveTemplate(readTemplateInputs());
        return;
    }

    if (event.target.closest('[data-discard-tpl]')) {
        state.draft = null;
        state.tplMessage = '';
        load();
        return;
    }
    if (event.target.closest('[data-reset-tpl]')) {
        if (window.confirm('Forumsvorlage für das Board zurücksetzen?')) saveTemplate(Object.assign({}, DEFAULT_TEMPLATE));
        return;
    }


    // Klicks im Aktionsfeld (Auswahl, Datum, Hinweise) öffnen nicht die Karte
    if (event.target.closest('[data-action-panel]')) {
        return;
    }


    // ---------- Karte öffnen ----------

    if ((el = event.target.closest('[data-card]'))) {
        event.preventDefault();
        var cardItem = findItem(el.getAttribute('data-card'));
        if (cardItem) openCard(cardItem.card);
    }
});


els.content.addEventListener('input', event => {
    if (event.target.matches('[data-tpl]')) {
        if (!state.draft) state.templateBase = state.template;
        state.draft = readTemplateInputs();
        els.content.querySelector('[data-discard-tpl]').hidden = false;
    }
});
els.content.addEventListener('change', function (event) {

    if (event.target.matches('[data-test-date]') && state.action) {
        state.action.testUntil = event.target.value;
        render();
    }

    if (event.target.matches('[data-rank-target]') && state.action) {
        state.action.toId = event.target.value;
        state.action.error = '';
        render();
    }
});


els.content.addEventListener('keydown', function (event) {

    if (event.key !== 'Enter' && event.key !== ' ') {
        return;
    }

    // Enter auf Buttons und Eingabefeldern nicht an die Zeile weiterreichen
    if (event.target.closest('button, input, select, textarea, a')) {
        return;
    }

    var row = event.target.closest('[role="button"], tr.person');

    if (row) {
        event.preventDefault();
        row.click();
    }
});


function readTemplateInputs() {

    var tpl = Object.assign({}, state.template);

    els.content.querySelectorAll('[data-tpl]').forEach(function (input) {
        tpl[input.getAttribute('data-tpl')] = input.value;
    });

    return tpl;
}


function saveTemplate(tpl) {

    // Board-Daten teilen sich 4096 Zeichen mit Schema und Kriterien
    if (state.savingTemplate) return;
    state.savingTemplate = true;
    els.content.inert = true;
    return t.get('board', 'shared').then(function (shared) {
        const base = state.draft ? state.templateBase : state.template;
        const live = {...DEFAULT_TEMPLATE,...shared?.ctForum};
        if (state.logUnreadable || Object.keys(DEFAULT_TEMPLATE).some(k => base[k] !== live[k]))
            throw new Error('Vorlage nicht gespeichert. Kopiere deine Änderungen und lade die aktuelle Vorlage neu.');

        var projected = Object.assign({}, shared || {}, { ctForum: tpl });

        if (JSON.stringify(projected).length > 4096) {
            throw new Error('Die Vorlage ist zu lang für den Speicher des Boards. Bitte kürzen.');
        }

        return t.set('board', 'shared', 'ctForum', tpl);

    }).then(function () {

        state.template = tpl;
        state.draft = null;
        state.tplMessage = 'Gespeichert';
        render();

        setTimeout(function () {
            state.tplMessage = '';
            if (state.view === 'forum') render();
        }, 2000);

    }).catch(function (error) {

        state.tplMessage = error.message || 'Speichern fehlgeschlagen';
        render();
    }).finally(function () {
        state.savingTemplate = false;
        els.content.inert = state.mutating || state.loading;
    });
}


function flash(button, text) {

    var original = button.textContent;

    button.textContent = text;

    setTimeout(function () {
        button.textContent = original;
    }, 1600);
}


function afterRender() {

    // Fokus in ein geöffnetes Aktionsfeld setzen
    var panel = els.content.querySelector('[data-action-panel]');

    if (panel && !panel.contains(document.activeElement)) {

        var focus = panel.querySelector('[data-confirm-promote], [data-confirm-extend], [data-confirm-rank]');

        if (focus && !state.action.busy) {
            panel.scrollIntoView({ block: 'nearest' });
        }
    }
}


// ======================================================
// SUCHE
// ======================================================

var searchTimer = null;

els.search.addEventListener('input', function () {

    clearTimeout(searchTimer);

    searchTimer = setTimeout(function () {

        state.search = els.search.value;
        state.focusId = null;
        state.action = null;
        if (state.view === 'start') { state.rankFilter=null; state.peopleFilter='all'; }

        render();

    }, 120);
});


// ======================================================
// LADEN
// ======================================================

function load() {

    if (state.loading || state.mutating) {
        return Promise.resolve();
    }

    state.loading = true;
    els.refresh.disabled = true;
    els.content.inert = true;

    if (!state.result) {
        els.loading.hidden = false;
        els.content.hidden = true;
    }


    var cards = [];
    var lists = [];
    let schemaRaw, promoRaw;


    return Promise.all([

        t.get('board', 'shared', 'ctSchema', null),

        t.cards('id', 'name', 'idList', 'url', 'shortLink', 'labels', 'checklists', 'badges', 'desc'),

        t.lists('id', 'name'),

        t.get('board', 'shared', 'ctPromo', null),

        t.board('labels').catch(function () {
            return { labels: [] };
        }),

        loadForum()

    ])

    .then(function (values) {

        schemaRaw = values[0];
        promoRaw = values[3];
        state.schema = ctDecodeSchema(schemaRaw);

        state.boardLabels = (values[4] && values[4].labels) || [];

        state.promo = ctDecodePromo(values[3], state.schema, state.boardLabels);

        state.abbrIndex = ctBuildAbbrIndex(state.promo);

        cards = values[1] || [];
        lists = values[2] || [];
        state.allCards = cards;

        return loadRestData(cards).then(function () {
            return analyze(state.schema, cards, lists);
        });
    })

    .then(function (result) {

        state.ladder = buildLadder(result, cards, lists);

        state.strikeField = findStrikeField();

        // Untereinheiten wie in "Allgemeines" (Zahl/Maximum aus den Kartentiteln)
        var valuesById = {};
        result.items.forEach(function (item) {
            valuesById[item.card.id] = item.values;
        });
        state.headcount = typeof window.ctHeadcountPlan === 'function'
            ? window.ctHeadcountPlan(cards, lists, valuesById, state.schema)
            : [];

        markOverfull(result.items, state.headcount);

        markMissingUnitChecklist(result.items, cards);

        result.items.forEach(function (item) {
            item.strike = strikeInfo(item);
        });
        state.result = result;
        state.lastUpdated = new Date();

        els.error.hidden = true;
        els.loading.hidden = true;
        els.content.hidden = false;

        els.updated.textContent = 'Stand ' + formatTime(state.lastUpdated);

        render();

        // Mitgliederzahlen in "Allgemeines" mitziehen
        if (typeof window.ctHeadcountRun === 'function') {
            window.ctHeadcountRun(t, {
                cards,lists,values:valuesById,schema:schemaRaw,promo:promoRaw,
                info:{token:state.token,write:state.canWrite}
            });
        }
    })

    .catch(function (error) {

        console.error('CT Dashboard Error:', error);

        els.loading.hidden = true;
        els.error.hidden = false;
        els.error.textContent =
            'Das CT Overview konnte nicht geladen werden: ' + (error.message || 'unbekannter Fehler') +
            '. Mit „Aktualisieren“ erneut versuchen.';

        if (state.result) {
            els.content.hidden = false;
        }
    })

    .then(function () {

        state.loading = false;
        els.refresh.disabled = false;
        els.content.inert = false;
    });
}


document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('.confirm-overlay')) return;
    if (event.key === '/' && state.view !== 'forum' && !event.target.matches('input,textarea,select')) {
        event.preventDefault();
        els.search.focus();
        els.search.select();
    }
    if (event.key === 'Escape' && !state.mutating) {
        if (state.action) { state.action = null; render(); }
        else { clearTimeout(searchTimer); els.search.value = state.search = ''; state.focusId=null; els.search.blur(); render(); }
    }
});

els.refresh.addEventListener('click', function () {
    load();
});


// Automatisch aktualisieren – aber nicht, während eine Aktion offen
// ist oder die Vorlage bearbeitet wird
setInterval(function () {

    var editing =
        state.action || state.mutating || state.savingTemplate || state.draft || document.querySelector('.confirm-overlay') ||
        (document.activeElement && document.activeElement.matches && document.activeElement.matches('[data-tpl], textarea'));

    if (!document.hidden && !editing) {
        load();
    }

}, AUTO_REFRESH_MS);


state.view = VIEW_TITLES[storageGet('ctView')] ? storageGet('ctView') : 'start';
state.promoOpen = PROMO_VIEWS.indexOf(state.view) !== -1;

load();
