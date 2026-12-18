/*
 * CT Fields – Trello REST
 *
 * Token-Verwaltung und alle Aufrufe an api.trello.com an einer Stelle.
 * Neu gegenüber der Vorversion:
 *   - automatische Wiederholung bei Ratenlimit (HTTP 429) und Serverfehlern
 *   - lange Werte (z. B. Beschreibungen) gehen im Body statt in der URL
 *   - einheitliche Fehler mit error.status
 *
 * Tokens (unverändert):
 *   member/private ctRestTokenRW  lesen + schreiben
 *   member/private ctRestToken    nur lesen (ältere Erlaubnis)
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const API = 'https://api.trello.com/1';
    const MAX_URL = 6000;

    const appKey = () => (CT.config.trello || {}).appKey || '';

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    function httpError(status, text) {
        const error = new Error(text || 'Trello-API antwortet mit HTTP ' + status);
        error.status = status;
        return error;
    }

    function encode(params) {
        return Object.keys(params || {})
            .filter((key) => params[key] !== undefined && params[key] !== null)
            .map((key) => encodeURIComponent(key) + '=' + encodeURIComponent(params[key]))
            .join('&');
    }

    /*
     * Ein Aufruf mit Wiederholung:
     *   429 (Ratenlimit) bis zu 4×, mit Retry-After bzw. 1 s, 2 s, 4 s, 8 s
     *   5xx / Netzwerkfehler 1×
     * ok: Statuscodes, die als Erfolg gelten (z. B. 404 beim Entfernen)
     */
    async function request(method, path, params, options) {
        options = options || {};

        const auth = encode({ key: appKey(), token: options.token });
        let query = encode(params);
        let body;

        // Lange Werte nicht in die URL (Grenze ~8 KB) – als Formular-Body senden
        if (method !== 'GET' && query.length > MAX_URL) {
            body = new URLSearchParams(params);
            query = '';
        }

        const url = API + path + '?' + (query ? query + '&' : '') + auth;
        const okStatus = options.ok || [];

        for (let attempt = 0; ; attempt++) {
            let response;

            try {
                response = await fetch(url, { method, body });
            } catch (networkError) {
                if (attempt < 1) {
                    await sleep(800);
                    continue;
                }
                throw httpError(0, 'Keine Verbindung zu Trello (' + (networkError.message || 'Netzwerkfehler') + ')');
            }

            if (response.ok) {
                const text = await response.text();
                try { return text ? JSON.parse(text) : null; } catch (e) { return text; }
            }

            if (okStatus.indexOf(response.status) !== -1) return null;

            if (response.status === 429 && attempt < 4) {
                const retry = Number(response.headers.get('Retry-After'));
                await sleep(retry > 0 ? retry * 1000 : 1000 * Math.pow(2, attempt));
                continue;
            }

            if (response.status >= 500 && attempt < 1) {
                await sleep(800);
                continue;
            }

            throw httpError(response.status);
        }
    }

    const writeCache = {};

    const rest = CT.rest = {

        request,

        hasKey: () => !!appKey(),

        /* Darf der Token Boards beschreiben? (pro Token gemerkt) */
        async tokenCanWrite(token) {
            if (!token) return false;
            if (Object.prototype.hasOwnProperty.call(writeCache, token)) return writeCache[token];
            try {
                const data = await request('GET', '/tokens/' + encodeURIComponent(token), { fields: 'permissions' }, { token });
                const canWrite = ((data && data.permissions) || []).some((p) => p.modelType === 'Board' && p.write === true);
                writeCache[token] = canWrite;
                return canWrite;
            } catch (error) {
                return false;
            }
        },

        /* { token, write } – eigene Kopie in member/private, sonst Trello-Client */
        async tokenInfo(t) {
            try {
                const data = (await t.get('member', 'private')) || {};
                const stored = data.ctRestTokenRW || data.ctRestToken;

                if (stored) {
                    return { token: stored, write: await rest.tokenCanWrite(stored) };
                }

                if (!appKey()) return { token: null, write: false };

                try {
                    const token = await t.getRestApi().getToken();
                    return { token: token || null, write: false };
                } catch (error) {
                    return { token: null, write: false };
                }
            } catch (error) {
                return { token: null, write: false };
            }
        },

        async clearToken(t) {
            await Promise.all([
                t.remove('member', 'private', 'ctRestToken').catch(() => {}),
                t.remove('member', 'private', 'ctRestTokenRW').catch(() => {}),
                Promise.resolve().then(() => t.getRestApi().clearToken()).catch(() => {})
            ]);
        },

        /*
         * Lesen + Schreiben anfragen. Muss direkt aus einem Klick kommen,
         * sonst blockiert der Browser das Popup.
         */
        async authorize(t) {
            const api = t.getRestApi();

            // Alten (evtl. nur lesenden) Token verwerfen, sonst kommt er unverändert zurück
            try { await api.clearToken(); } catch (error) { /* egal */ }

            const token = await api.authorize({ scope: 'read,write', expiration: 'never' });

            if (!token) throw new Error('Kein Token erhalten');

            if (!(await rest.tokenCanWrite(token))) {
                throw new Error('Trello hat nur Lesezugriff erteilt. Entferne CT Fields unter Trello → Einstellungen → Anwendungen und erlaube den Zugriff erneut.');
            }

            await Promise.all([
                t.set('member', 'private', 'ctRestTokenRW', token),
                t.remove('member', 'private', 'ctRestToken').catch(() => {})
            ]);

            return token;
        },

        // ---------- Karten ----------

        moveCard: (token, cardId, listId) =>
            request('PUT', '/cards/' + encodeURIComponent(cardId), { idList: listId, pos: 'bottom' }, { token }),

        updateCard: (token, cardId, params) =>
            request('PUT', '/cards/' + encodeURIComponent(cardId), params, { token }),

        async readDescription(token, cardId) {
            const card = await request('GET', '/cards/' + encodeURIComponent(cardId), { fields: 'desc' }, { token });
            return (card && card.desc) || '';
        },

        async writeDescription(token, cardId, desc) {
            const card = await rest.updateCard(token, cardId, { desc });
            // Lange Beschreibung ging im Body: prüfen, ob Trello sie übernommen hat
            if (encode({ desc }).length > MAX_URL && card && typeof card.desc === 'string' && card.desc !== desc) {
                throw new Error('Trello hat die (sehr lange) Beschreibung nicht übernommen.');
            }
            return card;
        },

        /* 400 = Label ist schon drauf */
        addLabel: (token, cardId, labelId) =>
            request('POST', '/cards/' + encodeURIComponent(cardId) + '/idLabels', { value: labelId }, { token, ok: [400] }),

        /* 404 = Label ist schon weg */
        removeLabel: (token, cardId, labelId) =>
            request('DELETE', '/cards/' + encodeURIComponent(cardId) + '/idLabels/' + encodeURIComponent(labelId), null, { token, ok: [404] }),

        cardChecklists: (token, cardId) =>
            request('GET', '/cards/' + encodeURIComponent(cardId) + '/checklists', { fields: 'name', checkItems: 'all', checkItem_fields: 'name,state,pos' }, { token }),

        // ---------- Board ----------

        /*
         * Alle Checklisten offener Karten inkl. Punkte.
         * (/checklists liefert auch archivierte Karten – dort stehen oft alte Schreibweisen.)
         */
        async boardChecklists(t, token) {
            const board = '/boards/' + encodeURIComponent(t.getContext().board);
            const [checklists, cards] = await Promise.all([
                request('GET', board + '/checklists', { fields: 'name,idCard', checkItems: 'all', checkItem_fields: 'name,state,pos' }, { token }),
                request('GET', board + '/cards', { filter: 'open', fields: 'id' }, { token })
            ]);
            const open = {};
            (cards || []).forEach((card) => { open[card.id] = true; });
            return (checklists || []).filter((list) => open[list.idCard]);
        },

        /* Offene Listen inkl. Listenlimit (softLimit = "x von y" im Spaltenkopf) */
        boardLists: (t, token) =>
            request('GET', '/boards/' + encodeURIComponent(t.getContext().board) + '/lists', { filter: 'open', fields: 'name,softLimit' }, { token })
    };

})(typeof window !== 'undefined' ? window : globalThis);
