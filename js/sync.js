/*
 * CT Fields – Automatik im Hintergrund
 *
 * Läuft, solange jemand mit Schreibzugriff das Board offen hat
 * (gebündelt nach Badge-Abfragen + alle 90 s). Geschrieben wird nur,
 * wenn sich wirklich etwas ändert.
 *
 * 1. Spalte "Allgemeines": Titel "[29/30] Mitglieder", "[4/12] Rancor Battalion"
 *      erste Zahl wird gezählt, das Maximum bleibt.
 *      Mitglieder:     alle Rang-Spalten ohne Interessenten, Commander max. 1×
 *      Untereinheiten: Feld "Untereinheit" inkl. Leitung / stellv. Leitung,
 *                      Major und Commander belegen keinen Platz.
 *                      Beschreibung = Besetzungsliste.
 * 2. Spalte "Adjutanten": "RMC [1/3]" – Zahl + Namensliste aus Feld "Adjutant".
 * 3. Strikes: Verlauf in der Beschreibung; abgelaufen -> Label + Datum weg.
 * 4. Neue Karten (≤ 7 Tage): "Aufgenommen am" + "Letzte Beförderung" füllen.
 *
 * Neu: Die Teile laufen unabhängig voneinander (früher brauchten auch
 * Strikes und neue Karten eine Spalte "Allgemeines").
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const util = CT.util;
    const text = CT.text;

    const cfg = () => CT.config.sync || {};

    const TITLE_PATTERN = /^(\s*\[\s*)(\d+)(\s*\/\s*\d+\s*\]\s*)(.+?)\s*$/;
    const ADJ_TITLE = /^(.+?)(\s*\[\s*)(\d+)(\s*\/\s*(\d+)\s*\]\s*)$/;

    const byRankThenName = (a, b) => b.rank - a.rank || a.name.localeCompare(b.name, 'de');


    /* Spalten der Mitglieder (Rangleiter ohne ersten Rang): listKey -> { rankId, order } */
    function memberLists(schemaValue) {
        const map = {};
        CT.ladder.build(schemaValue)
            .filter((rung) => !CT.ladder.isFirstRank(rung.rankId))
            .forEach((rung, order) => { map[rung.listKey] = { rankId: rung.rankId, order }; });
        return map;
    }


    /*
     * Reine Rechnung (testbar).
     *   cards  [{ id, name, idList, desc }]
     *   lists  [{ id, name }]
     *   values { cardId: Kartenwerte }
     * Rückgabe [{ cardId, group, label, max, color, desc, newDesc, name, newName, count, kind }]
     */
    function plan(cards, lists, values, schemaValue) {
        const listName = {};
        lists.forEach((list) => { listName[list.id] = util.normalize(list.name); });

        const members = memberLists(schemaValue);
        const unitField = CT.schema.field(schemaValue, 'unit');
        const unitOptions = unitField ? unitField.options || [] : [];
        const adjField = CT.schema.field(schemaValue, 'adjutant');
        const adjOptions = adjField ? adjField.options || [] : [];

        let memberCount = 0;
        const countedOnce = {};
        const unitCounts = {};
        const unitPeople = {};
        const adjPeople = {};

        cards.forEach((card) => {
            const member = members[listName[card.idList]];
            if (!member) return;

            if (CT.ladder.countsOnce(member.rankId)) {
                if (!countedOnce[member.rankId]) {
                    memberCount++;
                    countedOnce[member.rankId] = true;
                }
            } else {
                memberCount++;
            }

            const cardValues = values[card.id] || {};
            const person = { name: text.shortName(card.name), rank: member.order };

            // Adjutant: zählt bei jedem Rang
            const adjId = adjField && cardValues.adjutant ? CT.schema.normalizeValue(adjField, cardValues.adjutant) : '';
            if (adjId) (adjPeople[adjId] = adjPeople[adjId] || []).push(person);

            if (!CT.ladder.hasUnitSlot(member.rankId) || !unitField) return;

            const unitId = cardValues.unit ? CT.schema.normalizeValue(unitField, cardValues.unit) : '';
            if (unitId) {
                unitCounts[unitId] = (unitCounts[unitId] || 0) + 1;
                (unitPeople[unitId] = unitPeople[unitId] || []).push({ name: person.name, rank: person.rank });
            }
        });

        const result = [];

        // ---------- Allgemeines ----------
        cards.forEach((card) => {
            if (listName[card.idList] !== cfg().infoList) return;

            const match = TITLE_PATTERN.exec(card.name || '');
            if (!match) return;

            const label = util.normalizeText(match[4]);
            let count = null;
            let kind = null;
            let group = null;

            if (label === 'mitglieder') {
                count = memberCount;
                kind = 'members';
            } else {
                group = unitOptions.filter((option) => text.optionMatchesTitle(option, label));
                if (group.length) {
                    count = group.reduce((sum, option) => sum + (unitCounts[option.id] || 0), 0);
                    kind = group.map((option) => option.id).join(',');
                }
            }

            if (count === null) return;

            const max = parseInt(match[3].replace(/[^0-9]/g, ''), 10) || 0;

            result.push({
                cardId: card.id,
                label: match[4].trim(),
                max,
                group: kind === 'members' ? 'members' : 'unit',
                color: kind !== 'members' && group && group[0] ? group[0].color : null,
                desc: card.desc,
                newDesc: kind !== 'members' ? text.updateRoster(card.desc || '', text.rosterLines(group, unitPeople, max)) : card.desc,
                name: card.name,
                newName: card.name.replace(TITLE_PATTERN, (all, a, old, b, rest) => a + count + b + rest),
                count,
                kind
            });
        });

        // ---------- Adjutanten ----------
        cards.forEach((card) => {
            if (listName[card.idList] !== cfg().adjutantList || !adjField) return;

            const match = ADJ_TITLE.exec(card.name || '');
            if (!match) return;

            const label = util.normalizeText(match[1]);
            const option = adjOptions.find((item) => util.normalizeText(item.label) === label || util.normalizeText(item.id) === label);
            if (!option) return;

            const people = (adjPeople[option.id] || []).slice().sort(byRankThenName);
            const max = parseInt(match[5], 10) || 0;
            const lines = people.map((person) => '- ' + person.name);
            while (lines.length < max) lines.push('- Vakant');

            result.push({
                cardId: card.id,
                group: 'adjutant',
                label: match[1].trim(),
                max,
                color: option.color || null,
                desc: card.desc,
                newDesc: text.updateList(card.desc || '', lines),
                name: card.name,
                newName: match[1] + match[2] + people.length + match[4],
                count: people.length,
                kind: 'adjutant:' + option.id
            });
        });

        return result;
    }


    /*
     * Neue Karten (≤ newcomerDays alt, nicht "Vorlage"):
     *   "Aufgenommen am:" ohne echtes Datum -> Erstellungsdatum
     *   "Letzte Beförderung" leer          -> Erstellungsdatum
     */
    function newcomerPlan(cards, values, now) {
        const result = [];

        cards.forEach((card) => {
            const created = util.createdAt(card.id);
            if (!created || now - created.getTime() > cfg().newcomerDays * util.DAY_MS || /vorlage/i.test(card.name || '')) return;

            const newDesc = text.fillJoinDate(card.desc || '', util.germanDate(created));
            const promotion = (values[card.id] || {}).promotion ? '' : util.isoDate(created);

            if (newDesc !== null || promotion) {
                result.push({ cardId: card.id, newDesc, promotion });
            }
        });

        return result;
    }


    /*
     * Strikes pro Karte.
     * Rückgabe [{ cardId, newDesc | null, removeLabels: [ids], clearDate }]
     */
    function strikePlan(cards, values, strikeFieldId, isStrikeLabel, now) {
        const today = new Date(now);
        today.setHours(0, 0, 0, 0);
        const todayGerman = util.germanDate(today);
        const result = [];

        cards.forEach((card) => {
            const labels = (card.labels || []).filter(isStrikeLabel);
            const endIso = strikeFieldId ? (values[card.id] || {})[strikeFieldId] : '';
            const end = endIso ? util.parseIso(endIso) : null;

            if (!labels.length || !end) {
                // Datum abgelaufen, Label schon weg: Datum aufräumen
                if (!labels.length && end && end < today) {
                    result.push({ cardId: card.id, newDesc: null, removeLabels: [], clearDate: true });
                }
                return;
            }

            const expired = end < today;
            const desc = card.desc || '';
            const reason = (values[card.id] || {}).strikeReason || '';
            let next = desc;

            labels.forEach((label) => {
                next = text.updateStrikeHistory(next, label.name || 'Strike', text.isoToGerman(endIso), expired ? 'expired' : 'active', todayGerman, reason);
            });

            if (next === desc && !expired) return;

            result.push({
                cardId: card.id,
                newDesc: next !== desc ? next : null,
                removeLabels: expired ? labels.map((label) => label.id) : [],
                clearDate: expired
            });
        });

        return result;
    }


    function findStrikeField(schemaValue) {
        return ((schemaValue && schemaValue.fields) || []).find((field) =>
            field.type === 'date' && /strike/i.test(String(field.label || ''))) || null;
    }


    // ==================================================================
    // AUSFÜHREN
    // ==================================================================

    let running = false;
    const lastWritten = {};

    async function sequential(items, step) {
        for (const item of items) {
            await step(item);
        }
    }

    /* Zählt neu und schreibt Änderungen. Rückgabe: Liste der Titel-/Besetzungsänderungen */
    async function run(t) {
        if (running || !CT.rest.hasKey()) return [];

        running = true;

        try {
            const [info, cards, lists, rawSchema, rawPromo] = await Promise.all([
                CT.rest.tokenInfo(t),
                t.cards('id', 'name', 'idList', 'desc', 'labels'),
                t.lists('id', 'name'),
                t.get('board', 'shared', 'ctSchema', null),
                t.get('board', 'shared', 'ctPromo', null)
            ]);

            if (!info || !info.token || !info.write) return [];

            const token = info.token;
            const schemaValue = CT.schema.decode(rawSchema);
            const members = memberLists(schemaValue);
            const listKey = {};
            (lists || []).forEach((list) => { listKey[list.id] = util.normalize(list.name); });

            // Mitglieder + erster Rang (für neue Karten)
            const people = (cards || []).filter((card) => {
                const key = listKey[card.idList];
                return members[key] || CT.ladder.isFirstList(key);
            });

            const values = {};
            await Promise.all(people.map((card) =>
                t.get(card.id, 'shared', 'characterData', {}).then((data) => { values[card.id] = CT.schema.extractValues(data); })));

            // Titel + Besetzung (nur wenn sich etwas ändert und nicht gerade erst geschrieben)
            const changes = plan(cards || [], lists || [], values, schemaValue).filter((item) =>
                (item.newName !== item.name || item.newDesc !== item.desc) &&
                lastWritten[item.cardId] !== item.newName + '\u0000' + item.newDesc);

            // Strikes
            const strikeField = findStrikeField(schemaValue);
            const strikeIds = rawPromo && Array.isArray(rawPromo.l) ? rawPromo.l : [];
            const strikes = strikePlan(people, values, strikeField ? strikeField.id : null,
                (label) => strikeIds.indexOf(label.id) !== -1 || /strike/i.test(String(label.name || '')), Date.now());

            // Beschreibung mit Strike-Verlauf weiterreichen, damit "Aufgenommen am" darauf aufbaut
            strikes.forEach((item) => {
                const card = people.find((c) => c.id === item.cardId);
                if (item.newDesc !== null && card) card.desc = item.newDesc;
                if (item.clearDate && strikeField && values[item.cardId]) values[item.cardId][strikeField.id] = '';
            });

            const newcomers = newcomerPlan(people, values, Date.now());

            await sequential(strikes, async (item) => {
                const key = 'strike:' + item.cardId;
                const signature = JSON.stringify(item);
                if (lastWritten[key] === signature) return;

                const steps = [];
                if (item.newDesc !== null) steps.push(CT.rest.writeDescription(token, item.cardId, item.newDesc));
                item.removeLabels.forEach((labelId) => steps.push(CT.rest.removeLabel(token, item.cardId, labelId)));
                if (item.clearDate && strikeField) {
                    const next = Object.assign({}, values[item.cardId] || {});
                    next[strikeField.id] = '';
                    next.strikeReason = '';
                    steps.push(t.set(item.cardId, 'shared', 'characterData', CT.schema.wrapValues(next)));
                }

                await Promise.all(steps);
                lastWritten[key] = signature;
            });

            await sequential(newcomers, async (item) => {
                const steps = [];
                if (item.newDesc !== null && lastWritten['join:' + item.cardId] !== item.newDesc) {
                    steps.push(CT.rest.writeDescription(token, item.cardId, item.newDesc)
                        .then(() => { lastWritten['join:' + item.cardId] = item.newDesc; }));
                }
                if (item.promotion) {
                    const next = Object.assign({}, values[item.cardId] || {}, { promotion: item.promotion });
                    steps.push(t.set(item.cardId, 'shared', 'characterData', CT.schema.wrapValues(next)));
                }
                await Promise.all(steps);
            });

            await sequential(changes, async (item) => {
                const params = {};
                if (item.newName !== item.name) params.name = item.newName;
                if (item.newDesc !== item.desc) params.desc = item.newDesc;
                await CT.rest.updateCard(token, item.cardId, params);
                lastWritten[item.cardId] = item.newName + '\u0000' + item.newDesc;
            });

            return changes;

        } catch (error) {
            console.warn('CT Fields Automatik:', error);
            return [];
        } finally {
            running = false;
        }
    }


    /*
     * Viele Aufrufe kurz hintereinander (Trello fragt bei jeder Änderung die
     * Badges ab) werden zu einem Durchlauf. Zusätzlich alle 90 s, falls eine
     * Karte archiviert wurde (dafür fragt Trello keine Badges ab).
     */
    let timer = null;
    let lastT = null;
    let interval = null;

    function schedule(t) {
        lastT = t;
        clearTimeout(timer);
        timer = setTimeout(() => run(lastT), cfg().debounceMs);

        if (!interval) {
            interval = setInterval(() => {
                if (lastT && !document.hidden) run(lastT);
            }, cfg().intervalMs);
        }
    }

    CT.sync = { plan, newcomerPlan, strikePlan, findStrikeField, run, schedule };

})(typeof window !== 'undefined' ? window : globalThis);
