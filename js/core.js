/*
 * CT Fields – Kern
 *
 * Reine Logik ohne Oberfläche und ohne Trello-Aufrufe:
 *   CT.util    Text, Datum, kleine Helfer
 *   CT.schema  Felder (Kompaktformat lesen/schreiben, Werte, Farben)
 *   CT.ladder  Rangleiter (Rang <-> Spalte)
 *   CT.rules   Pflichtfelder + Plausibilität
 *   CT.promo   Beförderungskriterien (Format + Auswertung)
 *
 * Gespeicherte Formate sind identisch zur Vorversion, damit bestehende
 * Boards ohne Migration weiterlaufen.
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const CONFIG = root.CT_CONFIG || {};

    CT.config = CONFIG;

    const DAY_MS = 86400000;
    const clone = (value) => JSON.parse(JSON.stringify(value));
    const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);


    // ==================================================================
    // UTIL
    // ==================================================================

    const util = CT.util = {

        clone,
        has,

        /* Spalten-/Titelnamen vergleichbar machen ("Sergeant Major ↓" -> "sergeant major") */
        normalize(text) {
            const key = String(text == null ? '' : text)
                .replace(/↓/g, '')
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase();
            const aliases = CONFIG.listAliases || {};
            return has(aliases, key) ? aliases[key] : key;
        },

        /* Wie normalize, aber ohne Aliase (für Kartentitel) */
        normalizeText(text) {
            return String(text == null ? '' : text)
                .replace(/↓/g, '')
                .replace(/\s+/g, ' ')
                .trim()
                .toLowerCase();
        },

        cleanListName(name) {
            return String(name || '').replace(/↓/g, '').trim();
        },

        hasValue(value) {
            return value !== null && value !== undefined && String(value).trim().length > 0;
        },

        escape(value) {
            return String(value == null ? '' : value)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        },

        pad(number) {
            return String(number).padStart(2, '0');
        },

        plural(count, one, many) {
            return count + ' ' + (count === 1 ? one : many);
        },

        // ---------- Datum (immer lokale Tage, 00:00 Uhr) ----------

        parseIso(value) {
            if (!value) return null;
            const parts = String(value).split('-');
            if (parts.length !== 3) return null;
            const date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            if (isNaN(date.getTime())) return null;
            date.setHours(0, 0, 0, 0);
            return date;
        },

        isoDate(date) {
            return date.getFullYear() + '-' + util.pad(date.getMonth() + 1) + '-' + util.pad(date.getDate());
        },

        today() {
            const date = new Date();
            date.setHours(0, 0, 0, 0);
            return date;
        },

        isoToday() {
            return util.isoDate(util.today());
        },

        isoInDays(days, from) {
            const date = from ? (util.parseIso(from) || util.today()) : util.today();
            date.setDate(date.getDate() + days);
            return util.isoDate(date);
        },

        /* Tage von heute bis zum Datum (negativ = vorbei) */
        daysUntil(value) {
            const date = util.parseIso(value);
            return date ? Math.round((date.getTime() - util.today().getTime()) / DAY_MS) : null;
        },

        /* 2026-12-18 -> 18.12.2026 */
        formatDate(value) {
            if (!value) return '';
            const parts = String(value).split('-');
            return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : String(value);
        },

        /* 2026-12-18 -> 18.12. */
        shortDate(value) {
            const date = util.parseIso(value);
            return date ? util.pad(date.getDate()) + '.' + util.pad(date.getMonth() + 1) + '.' : '';
        },

        /* 18.12.2026 -> 2026-12-18 */
        germanToIso(text) {
            const parts = String(text || '').split('.');
            return parts.length === 3 ? parts[2] + '-' + util.pad(parts[1]) + '-' + util.pad(parts[0]) : '';
        },

        germanDate(date) {
            return util.pad(date.getDate()) + '.' + util.pad(date.getMonth() + 1) + '.' + date.getFullYear();
        },

        /* Trello-IDs beginnen mit dem Erstellungszeitpunkt (Sekunden, hex) */
        createdAt(cardId) {
            const seconds = parseInt(String(cardId || '').slice(0, 8), 16);
            return seconds ? new Date(seconds * 1000) : null;
        },

        DAY_MS
    };


    // ==================================================================
    // SCHEMA (Felder)
    // ==================================================================

    const TYPE_TO_CODE = { select: 's', text: 't', date: 'd' };
    const CODE_TO_TYPE = { s: 'select', t: 'text', d: 'date' };

    /* Feld-Flags (optionales 6. Element im Kompaktformat) */
    const FIELD_HIDE_BADGE = 1;

    const schema = CT.schema = {

        colors: () => CONFIG.colors || [],

        colorHex(value) {
            const colors = schema.colors();
            const match = colors.find((item) => item.value === value) || colors[0];
            return match ? match.hex : '#6b778c';
        },

        colorLabel(value) {
            const match = schema.colors().find((item) => item.value === value);
            return match ? match.label : value;
        },

        defaults() {
            return clone(CONFIG.defaultSchema);
        },

        /*
         * Kompaktformat (wegen 4096-Zeichen-Limit):
         *   { v: 2, f: [[id, label, 's'|'t'|'d', color, [[id, label, color], …], flags?], …] }
         * flags fehlt, wenn 0 – ältere Versionen ignorieren es.
         */
        encode(value) {
            return {
                v: 2,
                f: value.fields.map((field) => {
                    const entry = [
                        field.id,
                        field.label,
                        TYPE_TO_CODE[field.type] || 't',
                        field.color || 'light-gray',
                        (field.options || []).map((option) => [option.id, option.label, option.color || 'light-gray'])
                    ];
                    const flags = field.hideBadge ? FIELD_HIDE_BADGE : 0;
                    if (flags) entry.push(flags);
                    return entry;
                })
            };
        },

        decode(raw) {
            if (!raw) return schema.defaults();

            if (raw.version === 2 && Array.isArray(raw.fields)) {
                return clone(raw);
            }

            if (raw.v !== 2 || !Array.isArray(raw.f)) {
                return schema.defaults();
            }

            return {
                version: 2,
                fields: raw.f.map((field) => {
                    const decoded = {
                        id: field[0],
                        label: field[1],
                        type: CODE_TO_TYPE[field[2]] || 'text',
                        color: field[3] || 'light-gray',
                        options: (field[4] || []).map((option) => ({
                            id: option[0],
                            label: option[1],
                            color: option[2] || 'light-gray'
                        }))
                    };
                    if ((Number(field[5]) || 0) & FIELD_HIDE_BADGE) decoded.hideBadge = true;
                    return decoded;
                })
            };
        },

        /* true, wenn ein gespeichertes Schema mindestens ein Feld hat */
        hasFields(raw) {
            if (!raw) return false;
            if (raw.v === 2 && Array.isArray(raw.f) && raw.f.length > 0) return true;
            return raw.version === 2 && Array.isArray(raw.fields) && raw.fields.length > 0;
        },

        field(value, id) {
            return value && Array.isArray(value.fields)
                ? value.fields.find((field) => field.id === id) || null
                : null;
        },

        /* Option über ID – oder (alte Daten) über den sichtbaren Namen */
        findOption(field, stored) {
            if (!field || !stored || field.type !== 'select') return null;
            return (field.options || []).find((option) => option.id === stored || option.label === stored) || null;
        },

        normalizeValue(field, stored) {
            if (!stored) return '';
            if (!field || field.type !== 'select') return stored;
            const option = schema.findOption(field, stored);
            return option ? option.id : stored;
        },

        displayValue(field, stored) {
            if (!stored) return '';
            if (!field || field.type !== 'select') return stored;
            const option = schema.findOption(field, stored);
            return option ? option.label : stored;
        },

        valueColor(field, stored) {
            if (field.type === 'select') {
                const option = schema.findOption(field, stored);
                return option ? option.color : 'light-gray';
            }
            return field.color || 'light-gray';
        },

        /* Normalisierter Wert eines Feldes aus den Kartenwerten */
        value(value, values, id) {
            const field = schema.field(value, id);
            const raw = values ? values[id] : '';
            return field && raw ? schema.normalizeValue(field, raw) : (raw || '');
        },

        /* Gespeicherte Kartendaten -> Werte ({ v: 2, values } oder altes flaches Format) */
        extractValues(data) {
            if (data && data.v === 2 && data.values) return Object.assign({}, data.values);
            return Object.assign({}, data || {});
        },

        wrapValues(values) {
            return { v: 2, values };
        }
    };


    // ==================================================================
    // RANGLEITER
    // ==================================================================

    /*
     * Alle Ränge des Feldes "rank" (ohne ausgeblendete), aufsteigend.
     * listKey = normalisierter Spaltenname, in dem dieser Rang liegt.
     */
    const ladder = CT.ladder = {

        rankField: (value) => {
            const field = schema.field(value, 'rank');
            return field && field.type === 'select' ? field : null;
        },

        build(value) {
            const field = ladder.rankField(value);
            const cfg = CONFIG.ladder || {};
            const hidden = cfg.hiddenRanks || [];

            if (!field) return [];

            return (field.options || [])
                .map((option, index) => ({ option, index }))
                .filter((entry) => hidden.indexOf(entry.option.id) === -1 &&
                    util.normalizeText(entry.option.label) !== 'high general')
                .map((entry) => {
                    const first = entry.option.id === cfg.firstRank;
                    return {
                        rankId: entry.option.id,
                        index: entry.index,
                        label: first ? cfg.firstListLabel : entry.option.label,
                        rankLabel: first ? cfg.firstRankLabel : entry.option.label,
                        color: entry.option.color,
                        listKey: first ? cfg.firstList : util.normalize(entry.option.label)
                    };
                });
        },

        /* listKey -> rankId */
        rankByList(value) {
            const map = {};
            ladder.build(value).forEach((rung) => { map[rung.listKey] = rung.rankId; });
            return map;
        },

        isFirstRank: (rankId) => rankId === (CONFIG.ladder || {}).firstRank,

        isFirstList: (listKey) => listKey === (CONFIG.ladder || {}).firstList,

        countsOnce: (rankId) => ((CONFIG.ladder || {}).countOnce || []).indexOf(rankId) !== -1,

        hasUnitSlot: (rankId) => ((CONFIG.ladder || {}).noUnitSlot || []).indexOf(rankId) === -1
    };


    // ==================================================================
    // REGELN: PFLICHTFELDER + PLAUSIBILITÄT
    // ==================================================================

    const rules = CT.rules = {

        positionFor(rankId) {
            return (CONFIG.positionByRank || {})[rankId] || '';
        },

        /* Fehlende Pflichtfelder (Feldnamen) */
        missing(value, values, listKey) {
            const rank = schema.value(value, values, 'rank');
            const firstRank = ladder.isFirstRank(rank) || ladder.isFirstList(listKey);

            return (CONFIG.requiredFields || [])
                .filter((required) => !(required.exceptFirstRank && firstRank))
                .filter((required) => !util.hasValue(values[required.id]))
                .map((required) => {
                    const field = schema.field(value, required.id);
                    return field ? field.label : required.fallback;
                });
        },

        /*
         * Plausibilität – nur in den Spalten der Rangleiter, nur für
         * bekannte Ränge (erster Rang oder Rang mit Position).
         *   1. Rang muss zur Spalte passen
         *   2. Position muss zum Rang passen (nicht beim ersten Rang)
         */
        plausibility(value, values, listKey) {
            const listRank = ladder.rankByList(value)[listKey];
            const rankField = ladder.rankField(value);

            if (!listRank || !rankField) return [];

            const rank = schema.normalizeValue(rankField, values.rank || '');
            if (!rank) return [];

            const expectedPosition = rules.positionFor(rank);
            if (!ladder.isFirstRank(rank) && !expectedPosition) return [];

            const issues = [];

            if (rank !== listRank) {
                issues.push({
                    kind: 'list-rank',
                    text: 'Plausibilität: Liste ↔ Rang',
                    detail: 'Rang „' + schema.displayValue(rankField, rank) + '“ passt nicht zur Spalte „' +
                        schema.displayValue(rankField, listRank) + '“',
                    severity: 'warning',
                    priority: 75
                });
            }

            const positionField = schema.field(value, 'position');

            if (expectedPosition && positionField) {
                const position = schema.normalizeValue(positionField, values.position || '');
                if (position !== expectedPosition) {
                    issues.push({
                        kind: 'rank-position',
                        text: 'Plausibilität: Rang ↔ Position',
                        detail: 'Zum Rang „' + schema.displayValue(rankField, rank) + '“ gehört die Position „' +
                            schema.displayValue(positionField, expectedPosition) + '“',
                        severity: 'warning',
                        priority: 70
                    });
                }
            }

            return issues;
        }
    };


    // ==================================================================
    // BEFÖRDERUNGSKRITERIEN
    // ==================================================================

    /*
     * Gespeichert unter board / shared / ctPromo (Kompaktformat):
     *   { v: 1, c: 'Checkliste', l: [labelId…], i: [Fortbildung…],
     *     r: [[rankId, aktiv, tage, flags, 'KÜRZEL', '1101…'?], …] }
     * flags: 1 kein Strike · 2 Fortbildungen · 4 keine Plausi-Fehler · 8 Pflichtfelder
     * Feld 6 (optional): pro Fortbildung aus "i" Pflicht (1) oder nicht (0).
     */

    const FLAG_STRIKE = 1;
    const FLAG_TRAINING = 2;
    const FLAG_PLAUS = 4;
    const FLAG_COMPLETE = 8;

    const promoCfg = () => CONFIG.promotion || {};

    function normalizeAbbr(value) {
        return String(value || '').toUpperCase().replace(/[\s.\-_]/g, '');
    }

    function splitAbbr(value) {
        return String(value || '').split(',').map(normalizeAbbr).filter(Boolean);
    }

    function toInt(value, fallback) {
        const number = parseInt(value, 10);
        return isNaN(number) || number < 0 ? fallback : number;
    }

    function normalizeItemName(name) {
        return String(name || '').replace(/\s+/g, ' ').trim().toLowerCase();
    }

    function defaultRank(rankId, index, total) {
        const first = index === 0;
        const last = index === total - 1;
        return {
            id: rankId,
            on: !last && (promoCfg().offFrom || []).indexOf(rankId) === -1,
            days: promoCfg().days,
            strike: !first,
            training: !first,
            plaus: false,
            complete: false,
            abbr: (promoCfg().abbr || {})[rankId] || '',
            req: null
        };
    }

    const TAG_PATTERN = /\(\s*ab\s+([^)]+?)\s*\)/gi;

    const promo = CT.promo = {

        splitAbbr,
        normalizeAbbr,
        normalizeItemName,

        defaults(value, boardLabels) {
            const field = ladder.rankField(value);
            const options = field ? field.options || [] : [];
            return {
                checklist: promoCfg().checklist,
                items: [],
                strikeLabels: (boardLabels || [])
                    .filter((label) => /strike/i.test(String(label.name || '')))
                    .map((label) => label.id),
                ranks: options.map((option, index) => defaultRank(option.id, index, options.length))
            };
        },

        encode(value) {
            const items = (value.items || []).slice();

            const encoded = {
                v: 1,
                c: String(value.checklist || promoCfg().checklist).trim(),
                l: (value.strikeLabels || []).slice(),
                r: (value.ranks || []).map((rank) => {
                    const flags =
                        (rank.strike ? FLAG_STRIKE : 0) |
                        (rank.training ? FLAG_TRAINING : 0) |
                        (rank.plaus ? FLAG_PLAUS : 0) |
                        (rank.complete ? FLAG_COMPLETE : 0);

                    const entry = [rank.id, rank.on ? 1 : 0, toInt(rank.days, 0), flags, String(rank.abbr || '').trim()];

                    if (Array.isArray(rank.req) && items.length) {
                        const wanted = {};
                        rank.req.forEach((name) => { wanted[normalizeItemName(name)] = true; });
                        entry.push(items.map((name) => (wanted[normalizeItemName(name)] ? '1' : '0')).join(''));
                    }

                    return entry;
                })
            };

            if (items.length) encoded.i = items;

            return encoded;
        },

        /* Immer gegen das aktuelle Schema gelegt: neue Ränge -> Standard, gelöschte -> weg */
        decode(raw, value, boardLabels) {
            const defaults = promo.defaults(value, boardLabels);

            if (!raw || raw.v !== 1 || !Array.isArray(raw.r)) {
                defaults.isDefault = true;
                return defaults;
            }

            const stored = {};
            raw.r.forEach((entry) => {
                if (Array.isArray(entry) && entry[0]) stored[entry[0]] = entry;
            });

            const items = Array.isArray(raw.i) ? raw.i.slice() : [];

            return {
                checklist: raw.c || promoCfg().checklist,
                items,
                strikeLabels: Array.isArray(raw.l) ? raw.l.slice() : [],
                ranks: defaults.ranks.map((fallback) => {
                    const entry = stored[fallback.id];
                    if (!entry) return fallback;
                    const flags = toInt(entry[3], 0);
                    return {
                        id: fallback.id,
                        on: entry[1] === 1,
                        days: toInt(entry[2], 0),
                        strike: !!(flags & FLAG_STRIKE),
                        training: !!(flags & FLAG_TRAINING),
                        plaus: !!(flags & FLAG_PLAUS),
                        complete: !!(flags & FLAG_COMPLETE),
                        abbr: typeof entry[4] === 'string' ? entry[4] : fallback.abbr,
                        req: typeof entry[5] === 'string'
                            ? items.filter((name, index) => entry[5].charAt(index) === '1')
                            : null
                    };
                })
            };
        },

        /* Kürzel -> Rang-Index */
        abbrIndex(value) {
            const map = {};
            (value.ranks || []).forEach((rank, index) => {
                splitAbbr(rank.abbr).forEach((abbr) => { map[abbr] = index; });
            });
            return map;
        },

        /*
         * "(ab XYZ)" aus einem Checklisten-Punkt.
         * null = kein Tag · { abbr, index } · { abbr, index: -1 } = unbekannt.
         * Mehrere Tags: der höchste Rang zählt.
         */
        parseRankTag(text, abbrIndex) {
            let result = null;
            let match;
            TAG_PATTERN.lastIndex = 0;
            while ((match = TAG_PATTERN.exec(String(text || ''))) !== null) {
                const abbr = normalizeAbbr(match[1]);
                const index = has(abbrIndex, abbr) ? abbrIndex[abbr] : -1;
                if (!result || index > result.index) {
                    result = { abbr: match[1].trim(), index };
                }
            }
            return result;
        },

        /* Automatik: Pflicht, wenn kein/unbekannter Tag oder Rang >= Tag */
        autoRequired(itemName, rankIndex, abbrIndex) {
            const tag = promo.parseRankTag(itemName, abbrIndex);
            return !tag || tag.index === -1 || rankIndex >= tag.index;
        },

        /* Alle unterschiedlichen Punkte der Checkliste über alle Karten */
        collectItems(checklists, checklistName) {
            const wanted = normalizeItemName(checklistName);
            const seen = {};
            const result = [];

            (checklists || [])
                .filter((list) => normalizeItemName(list.name) === wanted && Array.isArray(list.checkItems))
                .sort((a, b) => b.checkItems.length - a.checkItems.length)
                .forEach((list) => {
                    list.checkItems
                        .slice()
                        .sort((a, b) => (a.pos || 0) - (b.pos || 0))
                        .forEach((item) => {
                            const key = normalizeItemName(item.name);
                            if (key && !seen[key]) {
                                seen[key] = true;
                                result.push(String(item.name).trim());
                            }
                        });
                });

            return result;
        },

        needsChecklists(value) {
            return !!(value && value.ranks.some((rank) => rank.on && rank.training));
        },

        /*
         * Auswertung für den Schritt "aktueller Rang -> nächster Rang".
         *
         * input: { schema, promo, abbrIndex?, rankId, promotionDate, testUntil,
         *          labels, checklists, plausibilityCount, missingCount, today }
         *
         * Rückgabe null (nicht geprüft) oder
         *   { status: 'ready'|'waiting'|'blocked', fromId, fromLabel, toId, toLabel,
         *     earliest, testUntil, daysLeft, reasons[{type,text}], missingTrainings,
         *     doneTrainings, requiredTrainings, unknownTags, unconfiguredItems,
         *     checklistUnreadable, checks[] }
         */
        evaluate(input) {
            const rankField = ladder.rankField(input.schema);
            if (!rankField || !input.rankId) return null;

            const options = rankField.options || [];
            const rankIndex = options.findIndex((option) => option.id === input.rankId);
            if (rankIndex === -1 || rankIndex >= options.length - 1) return null;

            const config = (input.promo.ranks || []).find((rank) => rank.id === input.rankId);
            if (!config || !config.on) return null;

            const abbrIndex = input.abbrIndex || promo.abbrIndex(input.promo);
            const today = input.today;

            const result = {
                status: 'ready',
                fromId: options[rankIndex].id,
                fromLabel: options[rankIndex].label,
                toId: options[rankIndex + 1].id,
                toLabel: options[rankIndex + 1].label,
                earliest: '',
                testUntil: '',
                daysLeft: 0,
                reasons: [],
                missingTrainings: [],
                doneTrainings: [],
                unknownTags: [],
                unconfiguredItems: [],
                checklistUnreadable: false,
                checks: []        // für die Detailansicht: { type, ok, text }
            };

            let blocked = false;
            let waiting = false;

            // ---------- Wartezeit + Testzeit ----------
            // frühestens = max(letzte Beförderung, Testzeit-Ende) + Tage
            const last = util.parseIso(input.promotionDate);
            const testEnd = util.parseIso(input.testUntil);
            const testRunning = !!testEnd && testEnd.getTime() >= today.getTime();

            if (testEnd) result.testUntil = util.isoDate(testEnd);

            const testReason = () => ({ type: 'test', text: 'Testzeit bis ' + util.shortDate(util.isoDate(testEnd)) });

            if (config.days > 0 && !last) {
                blocked = true;
                result.reasons.push({ type: 'date', text: 'Letzte Beförderung fehlt' });
                if (testRunning) result.reasons.push(testReason());
                result.checks.push({ type: 'wait', ok: false, text: 'Letzte Beförderung fehlt – Wartezeit nicht berechenbar' });

            } else if (config.days > 0 || testEnd) {
                let base = last;
                let offset = config.days;

                if (testEnd && (!base || testEnd.getTime() > base.getTime())) {
                    base = testEnd;
                    offset = Math.max(offset, 1);
                }

                const earliest = new Date(base.getTime());
                earliest.setDate(earliest.getDate() + offset);
                result.earliest = util.isoDate(earliest);

                const diff = Math.round((earliest.getTime() - today.getTime()) / DAY_MS);

                if (diff > 0) {
                    waiting = true;
                    result.daysLeft = diff;
                    if (testRunning) result.reasons.push(testReason());
                    result.reasons.push({ type: 'wait', text: 'noch ' + diff + (diff === 1 ? ' Tag' : ' Tage') });
                }

                result.checks.push({
                    type: 'wait',
                    ok: diff <= 0,
                    text: (config.days > 0 ? config.days + ' Tage Wartezeit' : 'Keine Wartezeit') +
                        (testEnd && base === testEnd ? ' ab Testzeit-Ende' : last ? ' ab ' + util.formatDate(util.isoDate(last)) : '') +
                        ' → frühestens ' + util.formatDate(result.earliest) +
                        (diff > 0 ? ' (noch ' + util.plural(diff, 'Tag', 'Tage') + ')' : '')
                });

                if (testEnd) {
                    result.checks.push({
                        type: 'test',
                        ok: !testRunning,
                        text: testRunning ? 'Testzeit läuft bis ' + util.formatDate(result.testUntil) : 'Testzeit beendet (' + util.formatDate(result.testUntil) + ')'
                    });
                }
            } else {
                result.checks.push({ type: 'wait', ok: true, text: 'Keine Wartezeit' });
            }

            // ---------- Strike ----------
            if (config.strike) {
                const strikeIds = input.promo.strikeLabels || [];
                const found = [];
                (input.labels || []).forEach((label) => {
                    if (strikeIds.indexOf(label.id) !== -1) {
                        blocked = true;
                        found.push(label.name || 'Strike');
                        result.reasons.push({ type: 'strike', text: label.name || 'Strike' });
                    }
                });
                result.checks.push({ type: 'strike', ok: !found.length, text: found.length ? 'Strike: ' + found.join(', ') : 'Kein Strike' });
            }

            // ---------- Fortbildungen ----------
            if (config.training) {
                const wanted = String(input.promo.checklist || '').trim().toLowerCase();
                const lists = (input.checklists || []).filter((list) => String(list.name || '').trim().toLowerCase() === wanted);

                if (!lists.length) {
                    blocked = true;
                    result.reasons.push({ type: 'training', text: 'Checkliste „' + input.promo.checklist + '“ fehlt' });
                    result.checks.push({ type: 'training', ok: false, text: 'Checkliste „' + input.promo.checklist + '“ fehlt' });

                } else if (lists.some((list) => !Array.isArray(list.checkItems))) {
                    blocked = true;
                    result.checklistUnreadable = true;
                    result.reasons.push({ type: 'training', text: 'Checkliste nicht lesbar' });
                    result.checks.push({ type: 'training', ok: false, text: 'Checkliste nicht lesbar (Trello-Zugriff fehlt)' });

                } else {
                    // Manuell festgelegte Pflicht (Matrix) für bekannte Punkte, sonst Automatik
                    const known = {};
                    const manual = {};
                    const hasManual = Array.isArray(config.req);

                    (input.promo.items || []).forEach((name) => { known[normalizeItemName(name)] = true; });
                    (config.req || []).forEach((name) => { manual[normalizeItemName(name)] = true; });

                    lists.forEach((list) => {
                        list.checkItems.forEach((item) => {
                            const key = normalizeItemName(item.name);
                            const tag = promo.parseRankTag(item.name, abbrIndex);
                            let required;

                            if (hasManual && known[key]) {
                                required = !!manual[key];
                            } else {
                                if (tag && tag.index === -1) result.unknownTags.push(tag.abbr);
                                if (hasManual) result.unconfiguredItems.push(item.name);
                                required = !tag || tag.index === -1 || rankIndex >= tag.index;
                            }

                            const done = item.state === 'complete' || item.state === true;

                            if (required && !done) result.missingTrainings.push(item.name);
                            if (required && done) result.doneTrainings.push(item.name);
                        });
                    });

                    if (result.missingTrainings.length) {
                        blocked = true;
                        const count = result.missingTrainings.length;
                        result.reasons.push({ type: 'training', text: count === 1 ? '1 Fortbildung offen' : count + ' Fortbildungen offen' });
                    }

                    const total = result.missingTrainings.length + result.doneTrainings.length;
                    result.checks.push({
                        type: 'training',
                        ok: !result.missingTrainings.length,
                        text: total
                            ? 'Fortbildungen: ' + result.doneTrainings.length + ' von ' + total + ' abgeschlossen'
                            : 'Keine Pflicht-Fortbildungen für diesen Schritt'
                    });
                }
            }

            // ---------- Plausibilität ----------
            if (config.plaus) {
                if (input.plausibilityCount > 0) {
                    blocked = true;
                    result.reasons.push({ type: 'plaus', text: 'Plausibilitätsfehler' });
                }
                result.checks.push({ type: 'plaus', ok: !(input.plausibilityCount > 0), text: input.plausibilityCount > 0 ? 'Plausibilitätsfehler' : 'Rang, Spalte und Position stimmig' });
            }

            // ---------- Pflichtfelder ----------
            if (config.complete) {
                if (input.missingCount > 0) {
                    blocked = true;
                    result.reasons.push({ type: 'complete', text: 'Pflichtfelder fehlen' });
                }
                result.checks.push({ type: 'complete', ok: !(input.missingCount > 0), text: input.missingCount > 0 ? 'Pflichtfelder fehlen' : 'Pflichtfelder vollständig' });
            }

            result.status = blocked ? 'blocked' : waiting ? 'waiting' : 'ready';

            return result;
        }
    };

})(typeof window !== 'undefined' ? window : globalThis);
