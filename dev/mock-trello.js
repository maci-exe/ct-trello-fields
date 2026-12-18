/*
 * CT Fields – Demo-Modus (nur zum Ausprobieren und Testen)
 *
 * Wird statt power-up.min.js geladen, wenn die Seite mit ?ctdemo
 * aufgerufen wird, z. B. dashboard.html?ctdemo
 *
 * Simuliert ein Board mit Spalten, Karten, Labels, Checklisten und die
 * Trello-REST-API. Alles liegt im localStorage ("ctDemoBoard").
 *   ?ctdemo=reset   Demo-Board neu erzeugen
 *   ?card=<id>      Kartenrückseite für diese Karte (fields.html)
 *   ?theme=dark     dunkles Trello-Theme
 */
(function () {
    'use strict';

    const KEY = 'ctDemoBoard';
    const params = new URLSearchParams(location.search);
    const DAY = 86400000;

    function iso(offset) {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + offset);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
    const german = (offset) => iso(offset).split('-').reverse().join('.');

    let seq = 0;
    function trelloId(daysAgo) {
        const seconds = Math.floor((Date.now() - daysAgo * DAY) / 1000);
        seq++;
        return seconds.toString(16).padStart(8, '0') + (0x100000 + seq).toString(16).padStart(16, '0');
    }

    // ------------------------------------------------------------------
    // Demo-Board erzeugen
    // ------------------------------------------------------------------
    function createBoard() {
        const listNames = ['Allgemeines', 'Adjutanten', 'Interessenten', 'Lance Corporal', 'Corporal', 'Sergeant', 'Staff Sergeant', 'Sergeant Major ↓', 'Lieutenant', 'First Lieutenant', 'Captain', 'Major', 'Commander'];
        const limits = { 'Lance Corporal': 8, 'Corporal': 6, 'Sergeant': 4, 'Staff Sergeant': 3, 'Sergeant Major ↓': 2, 'Lieutenant': 2, 'First Lieutenant': 2, 'Captain': 1, 'Major': 1, 'Commander': 1 };
        const lists = listNames.map((name, i) => ({ id: 'list' + String(i).padStart(2, '0'), name, softLimit: limits[name] || null }));
        const listId = (name) => lists.find((l) => l.name === name).id;

        const labels = [
            { id: 'lab1', name: '1. Strike', color: 'yellow' },
            { id: 'lab2', name: '2. Strike', color: 'orange' },
            { id: 'lab3', name: '3. Strike', color: 'red' },
            { id: 'lab4', name: 'Urlaub', color: 'sky' },
            { id: 'lab5', name: 'Ausbilder', color: 'green' }
        ];

        const trainings = ['Grundausbildung', 'Funkverkehr', 'Formationen (ab CPL)', 'Truppführung (ab SGT)', 'Einsatzplanung (ab LT)'];
        const rankIds = ['private-first-class', 'lance-corporal', 'corporal', 'sergeant', 'staff-sergeant', 'sergeant-major', 'lieutenant', 'first-lieutenant', 'captain', 'major', 'commander'];
        const rankList = { 'private-first-class': 'Interessenten', 'lance-corporal': 'Lance Corporal', 'corporal': 'Corporal', 'sergeant': 'Sergeant', 'staff-sergeant': 'Staff Sergeant', 'sergeant-major': 'Sergeant Major ↓', 'lieutenant': 'Lieutenant', 'first-lieutenant': 'First Lieutenant', 'captain': 'Captain', 'major': 'Major', 'commander': 'Commander' };
        const position = { 'lance-corporal': 'mannschaft', 'corporal': 'mannschaft', 'sergeant': 'unteroffizierebene', 'staff-sergeant': 'unteroffizierebene', 'sergeant-major': 'unteroffizierebene', 'lieutenant': 'fuehrungsebene', 'first-lieutenant': 'fuehrungsebene', 'captain': 'hohe-fuehrungsebene', 'major': 'hohe-fuehrungsebene', 'commander': 'hohe-fuehrungsebene' };

        // [Name, Rang, Untereinheit, Adjutant, letzte Beförderung (Tage), Testzeit (Tage)|null, erledigte Fortbildungen, Labels, Besonderheit]
        const people = [
            ['Aldric', 'commander', 'rancor-battalion', '', -400, null, 5, []],
            ['Brannok', 'major', 'muunilinst-10', 'rmc', -120, null, 5, []],
            ['Cael', 'captain', 'rancor-battalion', 'rmc', -60, null, 5, ['lab5']],
            ['Dovan', 'first-lieutenant', 'muunilinst-10', '41st', -30, null, 5, []],
            ['Esker', 'lieutenant', 'rancor-battalion', '501st', -12, null, 4, []],
            ['Falk', 'lieutenant', 'tactical-combat-instructor', '', -3, 9, 4, []],
            ['Garrow', 'sergeant-major', 'rancor-battalion', '', -20, null, 4, []],
            ['Halden', 'staff-sergeant', 'muunilinst-10', '41st', -15, null, 4, []],
            ['Iver', 'staff-sergeant', 'rancor-battalion', '', -9, null, 3, ['lab1']],
            ['Joren', 'sergeant', 'rancor-battalion', '501st', -18, null, 4, []],
            ['Kessa', 'sergeant', 'muunilinst-10', '', -2, 12, 3, []],
            ['Lorcan', 'sergeant', 'tactical-combat-instructor', '', -40, -2, 4, []],
            ['Merek', 'corporal', 'rancor-battalion', '', -25, null, 4, []],
            ['Nyra', 'corporal', 'muunilinst-10', 'rmc', -10, null, 3, []],
            ['Orin', 'corporal', 'rancor-battalion', '', -5, 2, 2, []],
            ['Pell', 'corporal', '', '', -30, null, 3, ['lab2']],
            ['Quill', 'lance-corporal', 'rancor-battalion', '', -14, null, 3, []],
            ['Rhosk', 'lance-corporal', 'muunilinst-10', '', -8, null, 2, []],
            ['Sable', 'lance-corporal', 'rancor-battalion', '', -3, null, 1, []],
            ['Tarn', 'lance-corporal', 'tactical-combat-instructor', '', -21, null, 3, [], 'plaus'],
            ['Ulric', 'lance-corporal', 'rancor-battalion', '', -11, null, 2, [], 'dup'],
            ['Vesk', 'private-first-class', '', '', -9, null, 2, []],
            ['Wren', 'private-first-class', '', '', -2, null, 0, []],
            ['Yorrik', 'private-first-class', '', '', -4, null, 1, [], 'noid'],
            ['Zane', 'private-first-class', '', '', -12, null, 2, []]
        ];

        const cards = [];
        const values = {};
        let number = 1000;

        people.forEach(([name, rank, unit, adjutant, promoted, test, done, cardLabels, special]) => {
            const id = trelloId(Math.max(3, -promoted + 30));
            number += 7;
            const list = special === 'plaus' ? 'Corporal' : rankList[rank];
            const ctId = special === 'dup' ? '62-1007' : special === 'noid' ? '' : '62-' + number;
            const prefix = rank === 'private-first-class' ? 'PFC' : { 'lance-corporal': 'LCPL', corporal: 'CPL', sergeant: 'SGT', 'staff-sergeant': 'SSGT', 'sergeant-major': 'SGM', lieutenant: 'LT', 'first-lieutenant': '1LT', captain: 'CPT', major: 'MAJ', commander: 'CMD' }[rank];
            const rankIndex = rankIds.indexOf(rank);

            const promoLines = rankIds.slice(1, 10).map((r, i) => {
                const label = { 'lance-corporal': 'Lance Corporal', corporal: 'Corporal', sergeant: 'Sergeant', 'staff-sergeant': 'Staff Sergeant', 'sergeant-major': 'Sergeant Major', lieutenant: 'Lieutenant', 'first-lieutenant': 'First Lieutenant', captain: 'Captain', major: 'Major' }[r];
                return '- Beförderung zum ' + label + ':' + (i + 1 <= rankIndex ? ' ' + german(promoted - (rankIndex - i - 1) * 21) : '');
            });

            const desc = ['## Einheitsbeitritt', '', '- Aufgenommen am: ' + german(promoted - rankIndex * 21 - 5), '', '## Beförderungen', '']
                .concat(promoLines)
                .concat(cardLabels.includes('lab2') ? ['', '## Strikes', '', '- 1. Strike: ' + german(-60) + ' bis ' + german(-46) + ', Grund: §3.2 (ersetzt am ' + german(-6) + ')', '- 2. Strike: ' + german(-6) + ' bis ' + german(8) + ', Grund: §4.7'] : [])
                .concat(cardLabels.includes('lab1') ? ['', '## Strikes', '', '- 1. Strike: ' + german(-4) + ' bis ' + german(2) + ', Grund: §2.1'] : [])
                .concat(['', '\u200c', '', '## Kontakt', '', '- Forum: ' + name, '- Discord: ' + name.toLowerCase(), '- TeamSpeak:'])
                .join('\n');

            cards.push({
                id, name, idList: listId(list), shortLink: 's' + id.slice(-6), url: '#',
                labels: labels.filter((l) => cardLabels.includes(l.id)),
                desc,
                checklists: [{ id: 'cl' + id.slice(-6), name: 'Fortbildungen', checkItems: trainings.map((t, i) => ({ id: 'ci' + i + id.slice(-6), name: t, state: i < done ? 'complete' : 'incomplete', pos: i })) }]
            });

            values[id] = {
                v: 2,
                values: {
                    unit, rank: special === 'plaus' ? 'lance-corporal' : rank, adjutant,
                    position: special === 'plaus' ? 'unteroffizierebene' : (position[rank] || ''),
                    promotion: iso(promoted), testUntil: test === null ? '' : iso(test), ctId,
                    strike: cardLabels.includes('lab2') ? iso(8) : cardLabels.includes('lab1') ? iso(2) : '',
                    strikeReason: cardLabels.includes('lab2') ? '§4.7' : cardLabels.includes('lab1') ? '§2.1' : ''
                }
            };
        });

        [['[0/30] Mitglieder', 'Allgemeines'], ['[0/12] Rancor Battalion', 'Allgemeines'], ['[0/8] Muunilinst 10', 'Allgemeines'], ['[0/4] Tactical Combat Instructor', 'Allgemeines'],
         ['RMC [0/3]', 'Adjutanten'], ['41st [0/2]', 'Adjutanten'], ['501st [0/2]', 'Adjutanten']].forEach(([name, list]) => {
            cards.push({ id: trelloId(200), name, idList: listId(list), shortLink: 's' + seq, url: '#', labels: [], desc: '', checklists: [] });
        });

        return {
            board: { id: 'demoBoard01', name: 'Demo – 62nd Clone Trooper Unit', labels },
            lists, cards,
            data: {
                board: { shared: {}, private: {} },
                member: { private: { ctRestTokenRW: 'demo-token' } },
                cards: values
            }
        };
    }

    function loadBoard() {
        if (params.get('ctdemo') === 'reset') localStorage.removeItem(KEY);
        try {
            const stored = JSON.parse(localStorage.getItem(KEY));
            if (stored && stored.cards) return stored;
        } catch (error) { /* neu */ }
        const board = createBoard();
        localStorage.setItem(KEY, JSON.stringify(board));
        return board;
    }

    const db = loadBoard();
    const persist = () => localStorage.setItem(KEY, JSON.stringify(db));
    const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
    const wait = (v) => new Promise((resolve) => setTimeout(() => resolve(clone(v)), 15));

    function pick(object, fields) {
        if (!fields.length || fields[0] === 'all') return clone(object);
        const out = {};
        fields.forEach((f) => { if (f in object) out[f] = clone(object[f]); });
        if (fields.includes('badges')) {
            out.badges = { checkItems: (object.checklists || []).reduce((s, l) => s + l.checkItems.length, 0) };
        }
        return out;
    }

    // Demo-Schema = Standardfelder + Datumsfeld "Strike bis" (config.js ist erst später geladen)
    function ensureSchema() {
        if (db.data.board.shared.ctSchema || db.data.schemaSeeded || !window.CT_CONFIG) return;
        db.data.schemaSeeded = true;
        const cfg = window.CT_CONFIG;
        const fields = cfg.defaultSchema.fields.map((f) => [f.id, f.label, { select: 's', text: 't', date: 'd' }[f.type], f.color, (f.options || []).map((o) => [o.id, o.label, o.color])]);
        fields.push(['strike', 'Strike bis', 'd', 'red', []]);
        db.data.board.shared.ctSchema = { v: 2, f: fields };
        persist();
    }

    // ------------------------------------------------------------------
    // Power-Up-Client
    // ------------------------------------------------------------------
    const currentCardId = () => params.get('card') || db.cards[2].id;

    function scopeStore(scope, visibility, create) {
        if (scope === 'board') return db.data.board[visibility] || (db.data.board[visibility] = {});
        if (scope === 'member') return db.data.member[visibility] || (db.data.member[visibility] = {});
        const id = scope === 'card' ? currentCardId() : scope;
        if (visibility === 'private') {
            db.data.cardPrivate = db.data.cardPrivate || {};
            return db.data.cardPrivate[id] || (db.data.cardPrivate[id] = {});
        }
        if (create && !db.data.cardShared) db.data.cardShared = {};
        return { __card: id };
    }

    const t = {
        get(scope, visibility, key, fallback) {
            ensureSchema();
            if (scope !== 'board' && scope !== 'member') {
                const id = scope === 'card' ? currentCardId() : scope;
                const stored = db.data.cards[id] ? { characterData: db.data.cards[id] } : {};
                if (key === undefined) return wait(stored);
                return wait(key in stored ? stored[key] : fallback);
            }
            const store = scopeStore(scope, visibility);
            if (key === undefined) return wait(store);
            return wait(key in store ? store[key] : fallback);
        },
        set(scope, visibility, key, value) {
            const entries = typeof key === 'object' ? key : { [key]: value };
            if (scope !== 'board' && scope !== 'member') {
                const id = scope === 'card' ? currentCardId() : scope;
                if (entries.characterData !== undefined) db.data.cards[id] = clone(entries.characterData);
            } else {
                Object.assign(scopeStore(scope, visibility), clone(entries));
            }
            persist();
            return wait();
        },
        remove(scope, visibility, key) {
            if (scope === 'board' || scope === 'member') delete scopeStore(scope, visibility)[key];
            persist();
            return wait();
        },
        cards: (...fields) => wait(db.cards.map((c) => pick(c, fields))),
        lists: (...fields) => wait(db.lists.map((l) => pick(l, fields))),
        board: (...fields) => wait(pick(db.board, fields)),
        card: (...fields) => wait(pick(db.cards.find((c) => c.id === currentCardId()), fields)),
        list: () => wait(db.lists.find((l) => l.id === db.cards.find((c) => c.id === currentCardId()).idList)),
        getContext: () => ({ board: db.board.id, card: currentCardId(), permissions: { board: 'write', card: 'write' }, theme: params.get('theme') || 'light' }),
        memberCanWriteToModel: () => true,
        render(fn) { setTimeout(fn, 0); },
        sizeTo: () => Promise.resolve(),
        showCard: (id) => { console.info('[Demo] Karte öffnen:', id); return Promise.resolve(); },
        closeModal: () => Promise.resolve(),
        modal: (opts) => { console.info('[Demo] Modal:', opts.url); return Promise.resolve(); },
        signUrl: (url) => url,
        getRestApi: () => ({
            getToken: () => Promise.resolve('demo-token'),
            authorize: () => Promise.resolve('demo-token'),
            clearToken: () => Promise.resolve()
        })
    };

    window.TrelloPowerUp = {
        iframe: () => t,
        initialize: (capabilities) => { window.ctDemoCapabilities = capabilities; return t; }
    };
    window.ctDemo = { db, reset() { localStorage.removeItem(KEY); location.reload(); } };


    // ------------------------------------------------------------------
    // Trello-REST-API
    // ------------------------------------------------------------------
    const realFetch = window.fetch.bind(window);

    function respond(status, body) {
        return Promise.resolve(new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
    }

    window.fetch = function (input, init) {
        const url = new URL(typeof input === 'string' ? input : input.url);
        if (url.hostname !== 'api.trello.com') return realFetch(input, init);

        const method = (init && init.method) || 'GET';
        const query = url.searchParams;
        if (init && init.body instanceof URLSearchParams) init.body.forEach((v, k) => query.set(k, v));
        const path = url.pathname.replace(/^\/1/, '');
        let m;

        if ((m = /^\/tokens\/([^/]+)$/.exec(path))) return respond(200, { permissions: [{ modelType: 'Board', read: true, write: true }] });

        if ((m = /^\/boards\/[^/]+\/lists$/.exec(path))) return respond(200, db.lists.map((l) => ({ id: l.id, name: l.name, softLimit: l.softLimit })));
        if ((m = /^\/boards\/[^/]+\/cards$/.exec(path))) return respond(200, db.cards.map((c) => ({ id: c.id })));
        if ((m = /^\/boards\/[^/]+\/checklists$/.exec(path))) {
            return respond(200, db.cards.reduce((all, c) => all.concat((c.checklists || []).map((l) => Object.assign({ idCard: c.id }, clone(l)))), []));
        }

        if ((m = /^\/cards\/([^/]+)\/checklists$/.exec(path))) {
            const card = db.cards.find((c) => c.id === decodeURIComponent(m[1]));
            return card ? respond(200, clone(card.checklists || [])) : respond(404);
        }
        if ((m = /^\/cards\/([^/]+)\/idLabels(?:\/([^/]+))?$/.exec(path))) {
            const card = db.cards.find((c) => c.id === decodeURIComponent(m[1]));
            if (!card) return respond(404);
            if (method === 'POST') {
                const label = db.board.labels.find((l) => l.id === query.get('value'));
                if (!label || card.labels.some((l) => l.id === label.id)) return respond(400);
                card.labels.push(clone(label));
            } else {
                const id = decodeURIComponent(m[2]);
                if (!card.labels.some((l) => l.id === id)) return respond(404);
                card.labels = card.labels.filter((l) => l.id !== id);
            }
            persist();
            return respond(200, []);
        }
        if ((m = /^\/cards\/([^/]+)$/.exec(path))) {
            const card = db.cards.find((c) => c.id === decodeURIComponent(m[1]));
            if (!card) return respond(404);
            if (method === 'PUT') {
                ['idList', 'name', 'desc'].forEach((k) => { if (query.has(k)) card[k] = query.get(k); });
                persist();
            }
            return respond(200, { id: card.id, name: card.name, desc: card.desc, idList: card.idList });
        }

        return respond(404);
    };
})();
