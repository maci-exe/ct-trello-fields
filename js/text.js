/*
 * CT Fields – Kartentexte
 *
 * Alle Änderungen an Beschreibungen und Titeln als reine Funktionen
 * (Text rein, Text raus) – damit testbar und an einer Stelle:
 *
 *   Beförderungs-Zeilen   "- Beförderung zum Corporal: 01.04.2026"
 *   Einheitsbeitritt      "- Aufgenommen am: 01.04.2026"
 *   Strike-Verlauf        "## Strikes" / "- 2. Strike: 18.12.2026 bis 20.12.2026"
 *   Besetzungslisten      "**Leitung:** Name" / "- Name" / "- Vakant"
 *
 * Die Formate sind identisch zur Vorversion.
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const util = CT.util;

    const SPACER = '\u200c';

    const text = CT.text = {};


    // ==================================================================
    // NAMEN
    // ==================================================================

    /* "Novaris (Gollner)" -> "Novaris", "Able-3333 | Cooldown" -> "Cooldown" */
    text.shortName = function (cardName) {
        let name = String(cardName || '');
        if (name.indexOf('|') !== -1) name = name.slice(name.lastIndexOf('|') + 1);
        return name.replace(/\s*\([^)]*\)\s*$/, '').trim() || String(cardName || '').trim();
    };

    /* "Rancor Battalion" -> "rb", "Muunilinst 10" -> "m10" */
    text.abbreviation = function (label) {
        return label.split(' ').map((word) => (/^\d+$/.test(word) ? word : word.charAt(0))).join('');
    };

    text.slug = function (value) {
        return util.normalizeText(value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };

    /*
     * Gehört eine Untereinheit-Option zur Titelkarte?
     * Voller Name, Options-ID oder Kürzel – inkl. "RB Leitung", "RB stellv. Leitung".
     */
    text.optionMatchesTitle = function (option, titleLabel) {
        const name = util.normalizeText(String(option.label || '').replace(/[^\p{L}\p{N}\s.]/gu, ''));
        return (
            name === titleLabel ||
            name.indexOf(titleLabel + ' ') === 0 ||
            option.id === text.slug(titleLabel) ||
            name.split(' ')[0] === text.abbreviation(titleLabel)
        );
    };

    text.optionRole = function (option) {
        const name = util.normalizeText(option.label);
        if (/leitung$/.test(name)) return /stellv/.test(name) ? 'deputy' : 'lead';
        return 'member';
    };


    // ==================================================================
    // BESETZUNGSLISTEN (Untereinheiten + Adjutanten)
    // ==================================================================

    const ROSTER_LINE = /^\s*\**\s*(Leitung|Stellv\.?\s*Leitung|Mitglied)\s*:/i;
    const LIST_LINE = /^\s*[-*+]\s+/;

    const byRankThenName = (a, b) => b.rank - a.rank || a.name.localeCompare(b.name, 'de');

    /*
     * Genau "max" Zeilen (mehr nur bei Überbelegung):
     *   **Leitung:** Name | Vakant
     *   **Stellv. Leitung:** Name | Vakant   (nur wenn es die Option gibt)
     *   **Mitglied:** Name                   (Rang absteigend, dann Name)
     *   **Mitglied:** Vakant                 (restliche Plätze)
     */
    text.rosterLines = function (group, unitPeople, max) {
        const people = { lead: [], deputy: [], member: [] };
        const hasRole = { lead: false, deputy: false, member: false };

        group.forEach((option) => {
            const role = text.optionRole(option);
            hasRole[role] = true;
            people[role] = people[role].concat(unitPeople[option.id] || []);
        });

        Object.keys(people).forEach((role) => people[role].sort(byRankThenName));

        const lines = [];
        const add = (label, list, show) => {
            if (list.length) list.forEach((person) => lines.push('**' + label + ':** ' + person.name));
            else if (show) lines.push('**' + label + ':** Vakant');
        };

        add('Leitung', people.lead, hasRole.lead);
        add('Stellv. Leitung', people.deputy, hasRole.deputy);
        add('Mitglied', people.member, false);

        while (lines.length < max) lines.push('**Mitglied:** Vakant');

        return lines;
    };

    /* Ersetzt nur den Block mit Leitung/Mitglied-Zeilen; ohne Block: anhängen */
    text.updateRoster = function (desc, lines) {
        const block = lines.join('\n\n');
        const all = desc.split('\n');
        let first = -1;
        let last = -1;

        all.forEach((line, index) => {
            if (ROSTER_LINE.test(line)) {
                if (first === -1) first = index;
                last = index;
            }
        });

        if (first === -1) return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;

        return all.slice(0, first).concat([block], all.slice(last + 1)).join('\n');
    };

    /* Ersetzt die erste Aufzählung ("- …"); ohne Aufzählung: anhängen */
    text.updateList = function (desc, lines) {
        const all = desc.split('\n');
        let first = -1;
        let last = -1;

        for (let i = 0; i < all.length; i++) {
            if (LIST_LINE.test(all[i])) {
                if (first === -1) first = i;
                last = i;
            } else if (first !== -1 && all[i].trim() !== '') {
                break;
            }
        }

        const block = lines.join('\n');

        if (first === -1) return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;

        return all.slice(0, first).concat([block], all.slice(last + 1)).join('\n');
    };


    // ==================================================================
    // EINHEITSBEITRITT ("Aufgenommen am")
    // ==================================================================

    text.JOIN_LINE = /^(\s*[-*+]\s*Aufgenommen am\s*:)[ \t]*(.*)$/;
    text.REAL_DATE = /\d{1,2}\.\d{1,2}\.\d{2,4}/;

    /* Leere / Platzhalter-Datumszeile ("XX.XX.2026") durch germanDate ersetzen */
    text.fillJoinDate = function (desc, germanDate) {
        let changed = false;
        const lines = desc.split('\n').map((line) => {
            const match = text.JOIN_LINE.exec(line);
            if (match && !text.REAL_DATE.test(match[2])) {
                changed = true;
                return match[1] + ' ' + germanDate;
            }
            return line;
        });
        return changed ? lines.join('\n') : null;
    };


    // ==================================================================
    // STRIKE-VERLAUF
    // ==================================================================

    const STRIKE_HEAD = /^\s*#{1,6}\s*\**\s*Strikes\s*\**\s*$/i;
    const ANY_HEAD = /^\s*#{1,6}\s/;
    const STRIKE_LINE = /^(\s*[-*+]\s*)(.*?strike)\s*:\s*(.*)$/i;
    const GERMAN_DATE = /\d{1,2}\.\d{1,2}\.\d{4}/g;

    text.isoToGerman = function (iso) {
        const parts = String(iso || '').split('-');
        return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : '';
    };

    /*
     * Verlaufseintrag hinzufügen / aktualisieren.
     *   action 'active'    Label läuft bis endGerman
     *   action 'expired'   Label ist abgelaufen (heute)
     *   action 'replaced'  offener Eintrag wurde durch einen neuen Strike ersetzt
     * Zeile:  - 2. Strike: 18.12.2026 bis 20.12.2026[, Grund: …][ (abgelaufen am 21.12.2026)]
     */
    text.updateStrikeHistory = function (desc, label, endGerman, action, todayGerman, reason) {
        const lines = desc.split('\n');
        let head = -1;

        for (let i = 0; i < lines.length; i++) {
            if (STRIKE_HEAD.test(lines[i])) { head = i; break; }
        }

        // offene (nicht abgelaufene) Zeile zu diesem Label suchen
        let open = -1;
        let lastItem = -1;

        if (head !== -1) {
            for (let j = head + 1; j < lines.length && !ANY_HEAD.test(lines[j]); j++) {
                const m = STRIKE_LINE.exec(lines[j]);
                if (m) {
                    lastItem = j;
                    if (m[2].trim().toLowerCase() === label.trim().toLowerCase() && !/abgelaufen|ersetzt/i.test(m[3])) {
                        open = j;
                    }
                }
            }
        }

        if (open !== -1) {
            const match = STRIKE_LINE.exec(lines[open]);
            const rest = match[3];
            const dates = rest.match(GERMAN_DATE) || [];
            const start = dates.length >= 2 ? dates[0] : (dates.length === 1 && !/^\s*bis/i.test(rest) ? dates[0] : '');
            const extra = rest.replace(/^.*?\d{1,2}\.\d{1,2}\.\d{4}(\s*bis\s*\d{1,2}\.\d{1,2}\.\d{4})?/i, '');

            if (action === 'replaced') {
                lines[open] = lines[open].replace(/\s+$/, '') + ' (ersetzt am ' + todayGerman + ')';
                return lines.join('\n');
            }

            const core = (start ? start + ' bis ' : 'bis ') + endGerman;
            const next = match[1] + match[2] + ': ' + core + extra + (action === 'expired' ? ' (abgelaufen am ' + todayGerman + ')' : '');

            if (next === lines[open]) return desc;

            lines[open] = next;
            return lines.join('\n');
        }

        if (action === 'replaced') return desc;

        const line = '- ' + label + ': ' +
            (action === 'expired' ? 'bis ' + endGerman : todayGerman + ' bis ' + endGerman) +
            (reason ? ', Grund: ' + String(reason).replace(/\s+/g, ' ').trim() : '') +
            (action === 'expired' ? ' (abgelaufen am ' + todayGerman + ')' : '');

        if (head !== -1) {
            lines.splice(lastItem !== -1 ? lastItem + 1 : head + 1, 0, lastItem !== -1 ? line : '\n' + line);
            return lines.join('\n').replace(/\n{3,}/g, '\n\n');
        }

        // Abschnitt neu: vor "## Kontakt", sonst ans Ende
        const block = '## Strikes\n\n' + line;
        const contact = lines.findIndex((l) => /^\s*#{1,6}\s*\**\s*Kontakt/i.test(l));

        if (contact !== -1) {
            lines.splice(contact, 0, block, '');
            return lines.join('\n');
        }

        return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;
    };

    /* Verlauf aus der Beschreibung lesen */
    text.readStrikeHistory = function (desc) {
        const result = [];
        let inside = false;

        String(desc || '').split('\n').forEach((line) => {
            if (/^\s*#{1,6}\s/.test(line)) {
                inside = STRIKE_HEAD.test(line);
                return;
            }
            if (!inside) return;

            const match = /^\s*[-*+]\s*(.*?strike)\s*:\s*(.*)$/i.exec(line);
            if (!match) return;

            const dates = match[2].match(GERMAN_DATE) || [];
            const ended = /(abgelaufen|ersetzt) am\s*(\d{1,2}\.\d{1,2}\.\d{4})/i.exec(match[2]);
            const hasStart = !/^\s*bis/i.test(match[2]) && dates.length >= 2;

            result.push({
                label: match[1].trim(),
                start: hasStart ? util.germanToIso(dates[0]) : '',
                end: util.germanToIso(hasStart ? dates[1] : dates[0]),
                expiredOn: ended ? util.germanToIso(ended[2]) : '',
                endedHow: ended ? ended[1].toLowerCase() : '',
                note: match[2]
                    .replace(/^[^,]*?\d{4}(\s*bis\s*\d{1,2}\.\d{1,2}\.\d{4})?/, '')
                    .replace(/\((abgelaufen|ersetzt) am[^)]*\)/ig, '')
                    .replace(/^[\s,;–-]+/, '')
                    .trim()
            });
        });

        return result;
    };

    /*
     * Strike zurücknehmen: neuen Eintrag entfernen, ersetzte wieder öffnen,
     * leeren Abschnitt entfernen.
     * entry: { sl: Label, se: Ende (ISO), d: Datum (ISO), pv: { rmn: [ersetzte Labels] } }
     */
    text.undoStrikeHistory = function (desc, entry) {
        const pv = entry.pv || {};
        const endGerman = text.germanDate(entry.se);
        const replacedOn = '(ersetzt am ' + text.germanDate(entry.d) + ')';
        const replaced = (pv.rmn || []).map((name) => name.toLowerCase());
        let removed = false;

        let next = desc.split('\n').filter((line) => {
            const match = /^\s*[-*+]\s*(.*?strike)\s*:\s*(.*)$/i.exec(line);
            if (!removed && match && match[1].trim().toLowerCase() === String(entry.sl).toLowerCase() &&
                match[2].indexOf(endGerman) !== -1 && !/abgelaufen|ersetzt/i.test(match[2])) {
                removed = true;
                return false;
            }
            return true;
        }).map((line) => {
            const match = /^\s*[-*+]\s*(.*?strike)\s*:/i.exec(line);
            return match && replaced.indexOf(match[1].trim().toLowerCase()) !== -1 && line.indexOf(replacedOn) !== -1
                ? line.replace(' ' + replacedOn, '').replace(replacedOn, '')
                : line;
        }).join('\n');

        next = next.replace(/\n*##\s*Strikes\s*\n+(?=##|\u200c|$)/i, '\n\n');

        return next;
    };


    // ==================================================================
    // BEFÖRDERUNGS-ZEILEN
    // ==================================================================

    /*
     * Vorlage auf den Karten:
     *   ## Einheitsbeitritt
     *   - Aufgenommen am: 01.04.2026
     *   ## Beförderungen
     *   - Beförderung zum Lance Corporal: 01.04.2026
     *   - Beförderung zum Corporal:
     *   ## Kontakt
     *
     * Befördern zu X:    Zeile X = heute. Steht dort schon ein Datum, bleibt
     *                    das erste und das neue kommt in Klammern dahinter.
     * Degradieren zu X:  Zeilen aller Ränge über X werden geleert.
     * Aufgenommen am:    wenn leer -> Erstellungsdatum der Karte.
     *
     * Für "Rückgängig": { r: { rankId: alterWert | null }, j: alterWert, o: alteBeschreibung }
     */

    const DESC_LINE = /^(\s*[-*+]\s*Beförderung zum\s+)(.+?)(\s*:)[ \t]*(.*)$/;
    const DESC_HEADING = /^\s*#{1,6}\s*\**\s*(.+?)\s*\**\s*$/;

    const descKey = (value) => String(value || '').toLowerCase().replace(/[^a-zäöüß0-9]/g, '');

    /* 2026-12-18 -> 18.12.2026 (sonst unverändert) */
    text.germanDate = function (iso) {
        const parts = String(iso || '').split('-');
        return parts.length === 3 ? parts[2] + '.' + parts[1] + '.' + parts[0] : iso;
    };

    /* Erstellungsdatum aus der Karten-ID; unplausibel -> heute */
    text.cardCreatedIso = function (cardId, todayIso) {
        const seconds = parseInt(String(cardId).slice(0, 8), 16);
        if (!seconds || seconds < 1293840000 || seconds * 1000 > Date.now()) {
            return todayIso || util.isoToday();
        }
        return util.isoDate(new Date(seconds * 1000));
    };

    /* Ränge mit eigener Zeile (ohne ersten und ausgeblendete), aufsteigend */
    text.descRanks = function (schemaValue) {
        const cfg = CT.config.ladder || {};
        const field = CT.schema.field(schemaValue, 'rank');
        return ((field && field.options) || []).filter((option) =>
            option.id !== cfg.firstRank && (cfg.hiddenRanks || []).indexOf(option.id) === -1);
    };

    text.emptyTemplate = function (ranks) {
        const lines = ['## Einheitsbeitritt', '', '- Aufgenommen am:', '', '## Beförderungen', ''];
        const skip = (CT.config.ladder || {}).noTemplateLine || [];
        ranks.forEach((option) => {
            if (skip.indexOf(option.id) === -1) lines.push('- Beförderung zum ' + option.label + ':');
        });
        return lines.concat(['', SPACER, '', '## Kontakt', '', '- Forum:', '- Discord:', '- TeamSpeak:']).join('\n');
    };

    /* Rückgabe: { desc, change } – change = null, wenn nichts zu tun war */
    text.applyRank = function (desc, cardId, fromId, toId, todayIso, ranks) {
        const order = ranks.map((option) => option.id);
        const toIndex = order.indexOf(toId);
        const fromIndex = order.indexOf(fromId);   // erster Rang = -1
        const up = toIndex > fromIndex;
        const today = text.germanDate(todayIso);
        const change = { r: {} };
        const original = desc;

        if (!/Beförderung zum/i.test(desc)) {
            // Noch keine Vorlage: anlegen. Alter Text (z. B. Bewerbung) bleibt darunter.
            if (desc.length <= 300) change.o = desc;
            desc = text.emptyTemplate(ranks) + (desc.trim() ? '\n\n' + desc : '');
        }

        const lines = desc.split('\n');
        const rankByKey = {};
        ranks.forEach((option) => { rankByKey[descKey(option.label)] = option.id; });

        let targetLine = -1;
        let lastRankLine = -1;
        let promotionHeading = -1;

        lines.forEach((line, index) => {
            const heading = DESC_HEADING.exec(line);
            if (heading && descKey(heading[1]) === 'beförderungen') promotionHeading = index;

            const join = text.JOIN_LINE.exec(line);
            if (join && !text.REAL_DATE.test(join[2])) {
                change.j = join[2];
                lines[index] = join[1] + ' ' + text.germanDate(text.cardCreatedIso(cardId, todayIso));
                return;
            }

            const match = DESC_LINE.exec(line);
            if (!match) return;

            const rankId = rankByKey[descKey(match[2])];
            if (!rankId) return;

            lastRankLine = index;

            const rankIndex = order.indexOf(rankId);
            const value = match[4].trim();
            let next = value;

            if (rankId === toId && up) {
                targetLine = index;
                next = !/\d/.test(value) ? today : value.replace(/\s*\(.*\)\s*$/, '') + ' (' + today + ')';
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
            const insertAt = lastRankLine !== -1 ? lastRankLine + 1 : (promotionHeading !== -1 ? promotionHeading + 2 : lines.length);
            lines.splice(insertAt, 0, '- Beförderung zum ' + ranks[toIndex].label + ': ' + today);
            change.r[toId] = null;
        }

        desc = lines.join('\n');

        if (desc === original) return { desc, change: null };
        if (!Object.keys(change.r).length) delete change.r;

        return { desc, change };
    };

    text.undoRank = function (desc, change, ranks) {
        if (util.has(change, 'o')) return change.o;

        const rankByKey = {};
        ranks.forEach((option) => { rankByKey[descKey(option.label)] = option.id; });
        const restore = change.r || {};

        return desc.split('\n').map((line) => {
            const join = text.JOIN_LINE.exec(line);
            if (join && util.has(change, 'j')) return join[1] + (change.j ? ' ' + change.j : '');

            const match = DESC_LINE.exec(line);
            const rankId = match && rankByKey[descKey(match[2])];
            if (!rankId || !util.has(restore, rankId)) return line;
            if (restore[rankId] === null) return undefined;   // eingefügte Zeile wieder weg

            return match[1] + match[2] + match[3] + (restore[rankId] ? ' ' + restore[rankId] : '');
        }).filter((line) => line !== undefined).join('\n');
    };

})(typeof window !== 'undefined' ? window : globalThis);
