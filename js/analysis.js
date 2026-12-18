/*
 * CT Fields – Auswertung fürs Overview
 *
 * Nimmt Karten, Listen und Kartenwerte und liefert alles, was das
 * Overview anzeigt – ohne DOM und ohne Trello-Aufrufe (testbar).
 *
 *   items      eine Zeile pro Person (Spalten der Rangleiter)
 *   ladder     Rangstufen mit Belegung, Listenlimit, Beförderungskandidaten
 *   headcount  Allgemeines/Adjutanten wie von der Automatik berechnet
 *   memberCount, units, duplicateIds, strikeField
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const util = CT.util;

    const overviewCfg = () => CT.config.overview || {};

    function testStatus(value) {
        const days = util.daysUntil(value);
        if (days === null) return null;
        if (days < 0) return { id: 'expired', label: 'Abgelaufen', days };
        if (days <= (overviewCfg().testSoonDays || 3)) return { id: 'soon', label: 'Läuft bald ab', days };
        return { id: 'running', label: 'Läuft', days };
    }

    function priorityOf(item) {
        return item.problems.length ? Math.max.apply(null, item.problems.map((p) => p.priority || 0)) : 0;
    }

    function isStrikeLabel(promo, label) {
        const configured = (promo && promo.strikeLabels) || [];
        return configured.indexOf(label.id) !== -1 || /strike/i.test(String(label.name || ''));
    }

    /*
     * Strike = Label (1./2./3. Strike) + Enddatum im Feld "Strike".
     * status: expired | soon | active | nodate · null = nichts offen
     */
    function strikeInfo(item, strikeField, promo) {
        const labels = (item.card.labels || []).filter((label) => isStrikeLabel(promo, label)).map((label) => label.name || 'Strike');
        const end = strikeField ? (item.values[strikeField.id] || '') : '';
        const endDate = util.parseIso(end);
        const days = endDate ? util.daysUntil(end) : null;

        if (!labels.length && (!endDate || days < 0)) return null;

        return {
            labels,
            end: endDate ? end : '',
            days,
            status: !endDate ? 'nodate' : days < 0 ? 'expired' : days <= (overviewCfg().strikeSoonDays || 3) ? 'soon' : 'active',
            noLabel: !labels.length,
            reason: item.values.strikeReason || ''
        };
    }

    function strikeLevel(item, promo) {
        let level = 0;
        (item.card.labels || []).filter((label) => isStrikeLabel(promo, label)).forEach((label) => {
            const match = /(\d)\.?\s*strike/i.exec(label.name || '');
            if (match) level = Math.max(level, +match[1]);
        });
        return level;
    }


    /*
     * input: { schema, promo, abbrIndex, cards, lists, values: { cardId: Werte }, limits: { listId: n|null } | null }
     */
    function build(input) {
        const schemaValue = input.schema;
        const promo = input.promo;
        const cards = input.cards || [];
        const lists = input.lists || [];
        const today = util.today();

        const rungs = CT.ladder.build(schemaValue);
        const monitored = {};
        rungs.forEach((rung) => { monitored[rung.listKey] = rung; });

        const listMap = {};
        lists.forEach((list) => {
            listMap[list.id] = { id: list.id, name: list.name, clean: util.cleanListName(list.name), key: util.normalize(list.name) };
        });

        const rankField = CT.ladder.rankField(schemaValue);
        const unitField = CT.schema.field(schemaValue, 'unit');
        const strikeField = CT.sync.findStrikeField(schemaValue);

        const result = { items: [], memberCount: 0, units: [], duplicateIds: [], strikeField };
        const unitMap = {};
        ((unitField && unitField.options) || []).forEach((option) => {
            unitMap[option.id] = { id: option.id, label: option.label, color: option.color, count: 0 };
        });

        const countedOnce = {};
        const ids = {};

        cards.forEach((card) => {
            const list = listMap[card.idList];
            if (!list || !monitored[list.key]) return;

            const listRung = monitored[list.key];
            const values = (input.values || {})[card.id] || {};
            const isMember = !CT.ladder.isFirstRank(listRung.rankId);

            const missing = CT.rules.missing(schemaValue, values, list.key);
            const plausibility = CT.rules.plausibility(schemaValue, values, list.key);
            const test = util.hasValue(values.testUntil) ? testStatus(values.testUntil) : null;
            const ctId = util.hasValue(values.ctId) ? String(values.ctId).trim() : '';
            const rankId = rankField && values.rank ? CT.schema.normalizeValue(rankField, values.rank) : '';
            const unitId = unitField && values.unit ? CT.schema.normalizeValue(unitField, values.unit) : '';

            const item = {
                card, list, values, isMember, missing, plausibility,
                testStatus: test, ctId, rankId, unitId,
                duplicateId: false,
                problems: []
            };

            // Mitglieder (erster Rang zählt nicht, Commander höchstens einmal)
            if (isMember) {
                if (CT.ladder.countsOnce(listRung.rankId)) {
                    if (!countedOnce[listRung.rankId]) {
                        result.memberCount++;
                        countedOnce[listRung.rankId] = true;
                    }
                } else {
                    result.memberCount++;
                }
            }

            // Untereinheiten (Major/Commander belegen keinen Platz)
            if (unitId && unitMap[unitId] && isMember && CT.ladder.hasUnitSlot(listRung.rankId)) {
                unitMap[unitId].count++;
            }

            missing.forEach((name) => item.problems.push({ kind: 'missing', text: name + ' fehlt', severity: 'muted', priority: 20 }));
            plausibility.forEach((problem) => item.problems.push(problem));

            if (test && test.id === 'soon') item.problems.push({ kind: 'test-soon', text: 'Testzeit läuft bald ab', severity: 'warning', priority: 60 });
            if (test && test.id === 'expired') item.problems.push({ kind: 'test-expired', text: 'Testzeit abgelaufen', severity: 'error', priority: 90 });

            if (ctId) {
                const key = ctId.toLowerCase();
                (ids[key] = ids[key] || { display: ctId, items: [] }).items.push(item);
            }

            item.promotion = promo ? CT.promo.evaluate({
                schema: schemaValue,
                promo,
                abbrIndex: input.abbrIndex,
                rankId,
                promotionDate: values.promotion || '',
                testUntil: values.testUntil || '',
                labels: card.labels || [],
                checklists: card.checklists || [],
                plausibilityCount: plausibility.length,
                missingCount: missing.length,
                today
            }) : null;

            result.items.push(item);
        });

        // Doppelte IDs
        Object.keys(ids).forEach((key) => {
            const group = ids[key];
            if (group.items.length <= 1) return;
            result.duplicateIds.push({ id: group.display, items: group.items });
            group.items.forEach((item) => {
                item.duplicateId = true;
                item.problems.push({ kind: 'duplicate-id', text: 'ID doppelt vergeben', severity: 'error', priority: 100 });
            });
        });

        result.units = Object.keys(unitMap).map((key) => unitMap[key]);
        result.items.sort((a, b) => a.card.name.localeCompare(b.card.name, 'de'));

        result.ladder = buildLadder(result, rungs, cards, lists, input.limits);
        result.headcount = CT.sync.plan(cards, lists, input.values || {}, schemaValue);

        markOverfull(result.items, result.headcount, schemaValue);

        result.items.forEach((item) => {
            item.strike = strikeInfo(item, strikeField, promo);
            item.strikeLevel = strikeLevel(item, promo);
            item.priority = priorityOf(item);
        });

        return result;
    }


    /*
     * Eine Stufe pro Rang, verknüpft mit der Spalte. Belegung = offene Karten
     * der Spalte, Limit = Listenlimit. Wer bereit ist, aber in einen vollen
     * Rang befördert würde, bekommt den Status "full". Höchster Rang zuerst.
     */
    function buildLadder(result, rungs, cards, lists, limits) {
        const counts = {};
        cards.forEach((card) => { counts[card.idList] = (counts[card.idList] || 0) + 1; });

        const ladder = rungs.map((rung) => {
            const list = lists.find((item) => util.normalize(item.name) === rung.listKey);
            return {
                rankId: rung.rankId,
                label: rung.label,
                rankLabel: rung.rankLabel,
                color: rung.color,
                hex: CT.schema.colorHex(rung.color),
                listId: list ? list.id : null,
                listKey: rung.listKey,
                count: list ? counts[list.id] || 0 : 0,
                limit: list && limits ? limits[list.id] : null,
                ready: [],
                full: [],
                waiting: []
            };
        });

        const byRank = {};
        ladder.forEach((rung) => { byRank[rung.rankId] = rung; });

        result.items.forEach((item) => {
            const promotion = item.promotion;
            if (!promotion) return;
            const target = byRank[promotion.toId];
            if (!target) return;

            const isFull = target.limit != null && target.count >= target.limit;

            if (isFull && (promotion.status === 'ready' || promotion.status === 'waiting')) {
                promotion.reasons.push({ type: 'full', text: target.label + ' voll (' + target.count + '/' + target.limit + ')' });
                if (promotion.status === 'ready') promotion.status = 'full';
            }

            promotion.checks.push({
                type: 'full',
                ok: !isFull,
                text: target.limit != null
                    ? (isFull ? target.label + ' ist voll' : 'Platz in ' + target.label) + ' (' + target.count + '/' + target.limit + ')'
                    : 'Kein Listenlimit für ' + target.label
            });

            if (promotion.status === 'ready') target.ready.push(item);
            if (promotion.status === 'full') target.full.push(item);
            if (promotion.status === 'waiting') target.waiting.push(item);
        });

        return ladder.reverse();
    }


    /* Adjutanten-Gruppe mit mehr Namen als Plätzen: jede Person bekommt einen Datenfehler */
    function markOverfull(items, headcount, schemaValue) {
        const adjField = CT.schema.field(schemaValue, 'adjutant');

        (headcount || []).forEach((entry) => {
            if (entry.group !== 'adjutant' || !entry.max || entry.count <= entry.max) return;
            const optionId = entry.kind.replace(/^adjutant:/, '');

            items.forEach((item) => {
                const raw = item.values.adjutant;
                const value = raw && adjField ? CT.schema.normalizeValue(adjField, raw) : raw;
                if (value === optionId) {
                    item.problems.push({
                        kind: 'adjutant-full',
                        severity: 'error',
                        priority: 95,
                        text: 'Adjutant ' + entry.label + ' überbelegt (' + entry.count + '/' + entry.max + ')'
                    });
                }
            });
        });
    }

    CT.analysis = { build, testStatus, strikeInfo, isStrikeLabel, priorityOf };

})(typeof window !== 'undefined' ? window : globalThis);
