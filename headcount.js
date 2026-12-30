/*
 * CT Fields – Mitgliederzahlen in den Kartentiteln
 *
 * Spalte "Allgemeines" enthält Karten wie
 *   [29/30] Mitglieder
 *   [4/12] Rancor Battalion
 *   [4/8] Muunilinst 10
 *   [2/10] Tactical Combat Instructor
 *
 * Die erste Zahl wird automatisch gesetzt, die zweite (Maximum)
 * bleibt so, wie sie im Titel steht.
 *
 * Zählregeln:
 *   Mitglieder:     Lance Corporal bis Commander, ohne Interessenten.
 *                   Commander zählt höchstens einmal (wie im CT Overview).
 *   Untereinheiten: Feld "Untereinheit" der Mitglieder, inkl. Leitung und
 *                   stellv. Leitung ("RB Leitung" zählt bei Rancor Battalion).
 *                   Major und Commander belegen keinen Slot.
 *
 * Untereinheiten-Karten bekommen zusätzlich die Besetzungsliste
 * in der Beschreibung (Leitung, Stellv. Leitung, Mitglieder, Vakant).
 *
 * Spalte "Adjutanten": Karten wie "RMC [1/3]" bekommen die Zahl im
 * Titel und die Namensliste ("- Name" / "- Vakant") aus dem Feld
 * "Adjutant" aller Mitglieder (jeder Rang zählt).
 *
 * Strikes: Jeder Strike (Label + Enddatum im Feld "Strike") bekommt einen
 * Eintrag im Abschnitt "## Strikes" der Beschreibung. Ist das Enddatum
 * vorbei, werden Label und Datum entfernt und der Eintrag als
 * "abgelaufen am …" markiert.
 *
 * Läuft im Hintergrund, solange jemand mit Schreibzugriff
 * (CT Fields → Schreibzugriff erlaubt) das Board offen hat.
 * Geschrieben wird nur, wenn sich die Zahl geändert hat.
 */

(function () {

    var INFO_LIST = 'allgemeines';

    const MEMBER_LISTS = CTRules.members;

    // Adjutanten-Karten: "RMC [1/3]" in der Spalte "Adjutanten"
    var ADJ_LIST = 'adjutanten';
    var ADJ_TITLE = /^(.+?)(\s*\[\s*)(\d+)(\s*\/\s*(\d+)\s*\]\s*)$/;
    var LIST_LINE = /^\s*[-*+]\s+/;

    // Neue Karten (z. B. aus der Vorlage) werden auch hier erkannt
    var NEWCOMER_LISTS = ['interessenten', 'interesenten'];

    // Nur Karten, die höchstens so alt sind, gelten als neu
    var NEWCOMER_DAYS = 7;

    // Diese Ränge belegen keinen Untereinheiten-Slot
    var NO_UNIT_SLOT = ['major', 'commander'];

    var TITLE_PATTERN = /^(\s*\[\s*)(\d+)(\s*\/\s*\d+\s*\]\s*)(.+?)\s*$/;

    var DEBOUNCE_MS = 4000;
    var INTERVAL_MS = 90000;


    function normalize(text) {

        return String(text || '')
            .replace(/↓/g, '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }


    const storedValues = CTRules.values;

    /*
     * Titel "Rancor Battalion" -> Kürzel "rb",
     * "Muunilinst 10" -> "m10", "Tactical Combat Instructor" -> "tci".
     */

    function abbreviation(label) {

        return label.split(' ').map(function (word) {
            return /^\d+$/.test(word) ? word : word.charAt(0);
        }).join('');
    }


    function slug(text) {

        return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    }


    /*
     * Gehört die Untereinheit-Option zur Titelkarte?
     * Passt auf den vollen Namen, die Options-ID oder das Kürzel –
     * inklusive "RB Leitung", "RB stellv. Leitung" usw.
     */

    function optionMatchesTitle(option, titleLabel) {

        var name = normalize(String(option.label || '').replace(/[^\p{L}\p{N}\s.]/gu, ''));
        var firstWord = name.split(' ')[0];
        var short = abbreviation(titleLabel);

        return (
            name === titleLabel ||
            name.indexOf(titleLabel + ' ') === 0 ||
            option.id === slug(titleLabel) ||
            firstWord === short
        );
    }


    /*
     * Kartenname -> Name für die Besetzungsliste
     *   "Novaris (Gollner)"     -> "Novaris"
     *   "Able-3333 | Cooldown"  -> "Cooldown"
     */

    function shortName(cardName) {

        var name = String(cardName || '');

        if (name.indexOf('|') !== -1) {
            name = name.slice(name.lastIndexOf('|') + 1);
        }

        return name.replace(/\s*\([^)]*\)\s*$/, '').trim() || String(cardName || '').trim();
    }


    function optionRole(option) {

        var name = normalize(option.label);

        if (/leitung$/.test(name)) {
            return /stellv/.test(name) ? 'deputy' : 'lead';
        }

        return 'member';
    }


    /*
     * Besetzungsliste einer Untereinheit, genau "max" Zeilen
     * (mehr nur, wenn die Einheit überbelegt ist):
     *
     *   **Leitung:** Name            (oder Vakant)
     *   **Stellv. Leitung:** Name    (oder Vakant, nur wenn es die Option gibt)
     *   **Mitglied:** Name           (nach Rang absteigend, dann Name)
     *   **Mitglied:** Vakant         (restliche Plätze)
     *
     * Major und Commander stehen nicht drin (belegen keinen Slot).
     */

    function rosterLines(group, unitPeople, max) {

        var people = { lead: [], deputy: [], member: [] };
        var hasRole = { lead: false, deputy: false, member: false };

        group.forEach(function (option) {
            var role = optionRole(option);
            hasRole[role] = true;
            people[role] = people[role].concat(unitPeople[option.id] || []);
        });

        Object.keys(people).forEach(function (role) {
            people[role].sort(function (a, b) {
                return b.rank - a.rank || a.name.localeCompare(b.name, 'de');
            });
        });

        var lines = [];

        function add(label, list, show) {
            if (list.length) {
                list.forEach(function (person) {
                    lines.push('**' + label + ':** ' + person.name);
                });
            } else if (show) {
                lines.push('**' + label + ':** Vakant');
            }
        }

        add('Leitung', people.lead, hasRole.lead);
        add('Stellv. Leitung', people.deputy, hasRole.deputy);
        add('Mitglied', people.member, false);

        while (lines.length < Math.min(max, 1000)) {
            lines.push('**Mitglied:** Vakant');
        }

        return lines;
    }


    var ROSTER_LINE = /^\s*\**\s*(Leitung|Stellv\.?\s*Leitung|Mitglied)\s*:/i;

    /*
     * Ersetzt nur den Block mit Leitung/Mitglied-Zeilen.
     * Text davor und danach bleibt. Leere Beschreibung -> nur die Liste.
     * Beschreibung mit anderem Text, aber ohne Liste -> Liste darunter.
     */

    function updateRoster(desc, lines) {

        var block = lines.join('\n\n');
        var all = desc.split('\n');
        var first = -1;
        var last = -1;

        all.forEach(function (line, index) {
            if (ROSTER_LINE.test(line)) {
                if (first === -1) {
                    first = index;
                }
                last = index;
            }
        });

        if (first === -1) {
            return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;
        }

        return all.slice(0, first).concat([block], all.slice(last + 1)).join('\n');
    }


    /*
     * Neue Karten (höchstens 7 Tage alt, z. B. aus der Vorlage erstellt):
     *   - "Aufgenommen am:" ohne echtes Datum (leer oder "XX.XX.2026")
     *     -> Erstellungsdatum der Karte
     *   - Feld "Letzte Beförderung" leer -> Erstellungsdatum
     * Das Erstellungsdatum steckt in den ersten 8 Zeichen der Karten-ID.
     * Karten mit "Vorlage" im Namen werden übersprungen.
     */

    var JOIN_LINE = /^(\s*[-*+]\s*Aufgenommen am\s*:)[ \t]*(.*)$/;
    var REAL_DATE = /\d{1,2}\.\d{1,2}\.\d{2,4}/;

    function createdAt(cardId) {
        var seconds = parseInt(String(cardId).slice(0, 8), 16);
        return seconds ? new Date(seconds * 1000) : null;
    }

    function pad(number) {
        return String(number).padStart(2, '0');
    }

    function newcomerPlan(cards, values, now) {

        var result = [];

        cards.forEach(function (card) {

            var created = createdAt(card.id);

            if (!created || now - created.getTime() > NEWCOMER_DAYS * 86400000 || /vorlage/i.test(card.name || '')) {
                return;
            }

            var german = pad(created.getDate()) + '.' + pad(created.getMonth() + 1) + '.' + created.getFullYear();
            var iso = created.getFullYear() + '-' + pad(created.getMonth() + 1) + '-' + pad(created.getDate());

            var desc = card.desc || '';
            var changed = false;

            var lines = desc.split('\n').map(function (line) {
                var match = JOIN_LINE.exec(line);
                if (match && !REAL_DATE.test(match[2])) {
                    changed = true;
                    return match[1] + ' ' + german;
                }
                return line;
            });

            var promotion = (values[card.id] || {}).promotion ? '' : iso;

            if (changed || promotion) {
                result.push({
                    cardId: card.id,
                    newDesc: changed ? lines.join('\n') : null,
                    promotion: promotion
                });
            }
        });

        return result;
    }


    // ------------------------------------------------------
    // STRIKES: Verlauf in der Beschreibung + automatischer Ablauf
    // ------------------------------------------------------

    var STRIKE_HEAD = /^\s*#{1,6}\s*\**\s*Strikes\s*\**\s*$/i;
    var ANY_HEAD = /^\s*#{1,6}\s/;
    var STRIKE_LINE = /^(\s*[-*+]\s*)(.*?strike)\s*:\s*(.*)$/i;
    var GERMAN_DATE = /\d{1,2}\.\d{1,2}\.\d{4}/g;

    function germanDate(date) {
        return pad(date.getDate()) + '.' + pad(date.getMonth() + 1) + '.' + date.getFullYear();
    }

    function isoToGerman(iso) {
        var p = String(iso || '').split('-');
        return p.length === 3 ? p[2] + '.' + p[1] + '.' + p[0] : '';
    }

    function startOfDay(date) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    const parseIso = CTRules.date;

    /*
     * Fügt einen Verlaufseintrag hinzu / aktualisiert ihn.
     *   action 'active':  Label läuft bis endGerman
     *   action 'expired': Label ist abgelaufen (heute)
     * Format der Zeile:  - 2. Strike: 18.12.2026 bis 20.12.2026
     *                    - 2. Strike: 18.12.2026 bis 20.12.2026 (abgelaufen am 21.12.2026)
     */
    function updateStrikeHistory(desc, label, endGerman, action, todayGerman, reason) {

        var lines = desc.split('\n');
        var head = -1;

        for (var i = 0; i < lines.length; i++) {
            if (STRIKE_HEAD.test(lines[i])) {
                head = i;
                break;
            }
        }

        // offene (nicht abgelaufene) Zeile zu diesem Label suchen
        var open = -1;
        var lastItem = -1;

        if (head !== -1) {
            for (var j = head + 1; j < lines.length && !ANY_HEAD.test(lines[j]); j++) {
                var m = STRIKE_LINE.exec(lines[j]);
                if (m) {
                    lastItem = j;
                    if (m[2].trim().toLowerCase() === label.trim().toLowerCase() && !/abgelaufen|ersetzt/i.test(m[3])) {
                        open = j;
                    }
                }
            }
        }

        if (open !== -1) {

            var match = STRIKE_LINE.exec(lines[open]);
            var rest = match[3];
            var dates = rest.match(GERMAN_DATE) || [];
            var start = dates.length >= 2 ? dates[0] : (dates.length === 1 && !/^\s*bis/i.test(rest) ? dates[0] : '');
            var extra = rest.replace(/^.*?\d{1,2}\.\d{1,2}\.\d{4}(\s*bis\s*\d{1,2}\.\d{1,2}\.\d{4})?/i, '');

            if (action === 'replaced') {
                lines[open] = lines[open].replace(/\s+$/, '') + ' (ersetzt am ' + todayGerman + ')';
                return lines.join('\n');
            }

            var core = (start ? start + ' bis ' : 'bis ') + endGerman;
            var next = match[1] + match[2] + ': ' + core + extra + (action === 'expired' ? ' (abgelaufen am ' + todayGerman + ')' : '');

            if (next === lines[open]) {
                return desc;
            }

            lines[open] = next;
            return lines.join('\n');
        }

        if (action === 'replaced') {
            return desc;
        }

        var line = '- ' + label + ': ' +
            (action === 'expired' ? 'bis ' + endGerman : todayGerman + ' bis ' + endGerman) +
            (reason ? ', Grund: ' + String(reason).replace(/\s+/g, ' ').trim() : '') +
            (action === 'expired' ? ' (abgelaufen am ' + todayGerman + ')' : '');

        if (head !== -1) {
            lines.splice(lastItem !== -1 ? lastItem + 1 : head + 1, 0, lastItem !== -1 ? line : '\n' + line);
            return lines.join('\n').replace(/\n{3,}/g, '\n\n');
        }

        // Abschnitt neu: vor "## Kontakt", sonst ans Ende
        var block = '## Strikes\n\n' + line;
        var contact = -1;

        for (var k = 0; k < lines.length; k++) {
            if (/^\s*#{1,6}\s*\**\s*Kontakt/i.test(lines[k])) {
                contact = k;
                break;
            }
        }

        if (contact !== -1) {
            lines.splice(contact, 0, block, '');
            return lines.join('\n');
        }

        return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;
    }


    /*
     * Was pro Karte zu tun ist.
     *   strikeFieldId  ID des Datumsfelds "Strike" (oder null)
     *   isStrikeLabel  function(label) -> bool
     * Rückgabe: [{ cardId, newDesc (oder null), removeLabels: [ids], clearDate: bool }]
     */
    function strikePlan(cards, values, strikeFieldId, isStrikeLabel, now) {

        var today = startOfDay(new Date(now));
        var todayGerman = germanDate(today);
        var result = [];

        cards.forEach(function (card) {

            var labels = (card.labels || []).filter(isStrikeLabel);
            var endIso = strikeFieldId ? (values[card.id] || {})[strikeFieldId] : '';
            var end = parseIso(endIso);

            if (!labels.length || !end) {
                // ohne Label oder ohne Datum: nichts automatisch (Overview zeigt den Hinweis)
                if (!labels.length && end && end < today) {
                    // Datum abgelaufen, Label schon weg: Datum aufräumen
                    result.push({ cardId: card.id, newDesc: null, removeLabels: [], clearDate: true });
                }
                return;
            }

            var expired = end < today;
            var desc = card.desc || '';
            var next = desc;

            var reason = (values[card.id] || {}).strikeReason || '';

            labels.forEach(function (label) {
                next = updateStrikeHistory(next, label.name || 'Strike', isoToGerman(endIso), expired ? 'expired' : 'active', todayGerman, reason);
            });

            if (next === desc && !expired) {
                return;
            }

            result.push({
                cardId: card.id,
                newDesc: next !== desc ? next : null,
                removeLabels: expired ? labels.map(function (label) { return label.id; }) : [],
                clearDate: expired
            });
        });

        return result;
    }


    /*
     * Checklisten der Untereinheiten
     *
     * Vorlagen liegen als Checklisten auf der Karte "Checklisten Untereinheit".
     * Die Checkliste passt zur Untereinheit über den vollen Namen, die
     * Options-ID oder das Kürzel (wie bei den Kartentiteln): "Rancor Battalion"
     * gilt auch für "RB Leitung", "Munilinst 10" für "M10".
     * Diese Checklisten zählen nicht für Beförderungen.
     */

    var MASTER_NAME = 'checklisten untereinheit';

    function findMaster(cards) {
        return (cards || []).find(function (card) {
            return normalize(card.name) === MASTER_NAME;
        }) || null;
    }

    function sameChecklist(a, b) {
        return normalize(a) === normalize(b);
    }

    function unitOptionId(schema, value) {
        var field = ((schema && schema.fields) || []).find(function (item) { return item.id === 'unit'; });
        if (!field || !value) return '';
        return typeof ctNormalizeValue === 'function' ? ctNormalizeValue(field, value) : value;
    }

    function unitChecklistFor(unitId, schema, masterChecklists) {

        var field = ((schema && schema.fields) || []).find(function (item) { return item.id === 'unit'; });
        var option = field && unitId ? (field.options || []).find(function (item) { return item.id === unitId; }) : null;

        if (!option) {
            return null;
        }

        var lists = masterChecklists || [];
        var label = normalize(option.label);

        // Genauer Name zuerst, dann Kürzel / "… Leitung", zuletzt gleiche
        // Kürzel bei Tippfehlern ("Muunilinst 10" ↔ "Munilinst 10" = M10).
        return lists.find(function (list) { return normalize(list.name) === label; }) ||
            lists.find(function (list) { return optionMatchesTitle(option, normalize(list.name)); }) ||
            lists.find(function (list) {
                var name = normalize(list.name);
                return name.indexOf(' ') !== -1 && label.indexOf(' ') !== -1 && abbreviation(name) === abbreviation(label);
            }) || null;
    }

    /*
     * Untereinheit von "previous" auf "next" geändert:
     *   - Checkliste der neuen Untereinheit kopieren, wenn sie fehlt
     *   - Checkliste der alten löschen, wenn darin nichts abgehakt ist
     * Rückgabe: { added, removed, kept } (jeweils Name oder null)
     */
    async function syncUnitChecklist(token, cardId, previous, next, schema, cards) {

        var result = { added: null, removed: null, kept: null };
        var master = findMaster(cards);

        if (!master || master.id === cardId) {
            return result;
        }

        var data = await Promise.all([
            ctRequest(token, 'cards/' + encodeURIComponent(master.id) + '/checklists', { fields: 'name', checkItems: 'none' }),
            ctRequest(token, 'cards/' + encodeURIComponent(cardId) + '/checklists', { fields: 'name', checkItem_fields: 'state' })
        ]);

        var templates = data[0] || [];
        var mine = data[1] || [];
        var target = unitChecklistFor(unitOptionId(schema, next), schema, templates);
        var old = unitChecklistFor(unitOptionId(schema, previous), schema, templates);

        if (old && (!target || old.id !== target.id)) {
            for (const list of mine.filter(function (l) { return sameChecklist(l.name, old.name); })) {
                var ticked = (list.checkItems || []).some(function (item) { return item.state === 'complete'; });
                if (ticked) {
                    result.kept = list.name;
                } else {
                    await ctRequest(token, 'checklists/' + encodeURIComponent(list.id), {}, 'DELETE', [404]);
                    result.removed = list.name;
                }
            }
        }

        if (target && !mine.some(function (list) { return sameChecklist(list.name, target.name); })) {
            await ctRequest(token, 'cards/' + encodeURIComponent(cardId) + '/checklists', {
                idChecklistSource: target.id, name: target.name, pos: 'bottom'
            }, 'POST');
            result.added = target.name;

            // Haben mehrere Leute das Board offen, kann dieselbe Checkliste
            // gleichzeitig doppelt entstehen. Alle behalten die älteste.
            var after = await ctRequest(token, 'cards/' + encodeURIComponent(cardId) + '/checklists', { fields: 'name', checkItem_fields: 'state' });
            var same = (after || []).filter(function (list) { return sameChecklist(list.name, target.name); })
                .sort(function (a, b) { return a.id < b.id ? -1 : 1; });
            for (const extra of same.slice(1)) {
                if (!(extra.checkItems || []).some(function (item) { return item.state === 'complete'; })) {
                    await ctRequest(token, 'checklists/' + encodeURIComponent(extra.id), {}, 'DELETE', [404]);
                }
            }
        }

        return result;
    }


    /*
     * Reine Rechnung, ohne Trello-Zugriff (testbar).
     *
     * cards:  [{ id, name, idList }]
     * lists:  [{ id, name }]
     * values: { cardId: characterData-Werte }
     * schema: dekodiertes ctSchema
     *
     * Rückgabe: [{ cardId, name, newName, count, kind }]
     *   nur Karten aus "Allgemeines" mit [x/y]-Titel, die erkannt wurden.
     */

    function plan(cards, lists, values, schema) {

        var listName = {};

        lists.forEach(function (list) {
            listName[list.id] = normalize(list.name);
        });


        var unitField = ((schema && schema.fields) || []).find(function (field) {
            return field.id === 'unit';
        }) || null;

        var unitOptions = unitField ? (unitField.options || []) : [];


        var memberCount = 0;
        var commanderCounted = false;
        var unitCounts = {};
        var unitPeople = {};   // optionId -> [{ name, rank }]

        var adjField = ((schema && schema.fields) || []).find(function (field) {
            return field.id === 'adjutant';
        }) || null;

        var adjOptions = adjField ? (adjField.options || []) : [];
        var adjPeople = {};    // optionId -> [{ name, rank }]

        cards.forEach(function (card) {

            var list = listName[card.idList];

            if (MEMBER_LISTS.indexOf(list) === -1) {
                return;
            }


            if (list === 'commander') {
                if (!commanderCounted) {
                    memberCount++;
                    commanderCounted = true;
                }
            } else {
                memberCount++;
            }


            // Adjutant: zählt bei jedem Rang
            var rawAdj = adjField ? (values[card.id] || {}).adjutant : '';
            var adjId = rawAdj && typeof ctNormalizeValue === 'function'
                ? ctNormalizeValue(adjField, rawAdj)
                : rawAdj;

            if (adjId) {
                (adjPeople[adjId] = adjPeople[adjId] || []).push({
                    name: shortName(card.name),
                    rank: MEMBER_LISTS.indexOf(list)
                });
            }

            if (NO_UNIT_SLOT.indexOf(list) !== -1 || !unitField) {
                return;
            }

            var raw = (values[card.id] || {}).unit;

            var unitId = raw && typeof ctNormalizeValue === 'function'
                ? ctNormalizeValue(unitField, raw)
                : raw;

            if (unitId) {
                unitCounts[unitId] = (unitCounts[unitId] || 0) + 1;
                (unitPeople[unitId] = unitPeople[unitId] || []).push({
                    name: shortName(card.name),
                    rank: MEMBER_LISTS.indexOf(list)
                });
            }
        });


        var result = [];

        cards.forEach(function (card) {

            if (listName[card.idList] !== INFO_LIST) {
                return;
            }

            var match = TITLE_PATTERN.exec(card.name || '');

            if (!match) {
                return;
            }

            var label = normalize(match[4]);
            var count = null;
            var kind = null;

            if (label === 'mitglieder') {

                count = memberCount;
                kind = 'members';

            } else {

                var group = unitOptions.filter(function (item) {
                    return optionMatchesTitle(item, label);
                });

                if (group.length) {
                    count = group.reduce(function (sum, item) {
                        return sum + (unitCounts[item.id] || 0);
                    }, 0);
                    kind = group.map(function (item) { return item.id; }).join(',');
                }
            }

            var max = parseInt(match[3].replace(/[^0-9]/g, ''), 10) || 0;
            var newDesc = card.desc;

            if (count !== null && kind !== 'members') {
                newDesc = updateRoster(card.desc || '', rosterLines(group, unitPeople, max));
            }

            if (count === null) {
                return;
            }

            result.push({
                cardId: card.id,
                label: match[4].trim(),
                max: max,
                group: kind === 'members' ? 'members' : 'unit',
                color: kind !== 'members' && group && group[0] ? group[0].color : null,
                desc: card.desc,
                newDesc: newDesc,
                name: card.name,
                newName: card.name.replace(TITLE_PATTERN, function (all, a, old, b, rest) {
                    return a + count + b + rest;
                }),
                count: count,
                kind: kind
            });
        });

        // ---------- Adjutanten ----------

        cards.forEach(function (card) {

            if (listName[card.idList] !== ADJ_LIST || !adjField) {
                return;
            }

            var match = ADJ_TITLE.exec(card.name || '');

            if (!match) {
                return;
            }

            var label = normalize(match[1]);

            var option = adjOptions.find(function (item) {
                return normalize(item.label) === label || normalize(item.id) === label;
            });

            if (!option) {
                return;
            }

            var people = (adjPeople[option.id] || []).slice().sort(function (a, b) {
                return b.rank - a.rank || a.name.localeCompare(b.name, 'de');
            });

            var max = parseInt(match[5], 10) || 0;
            var lines = people.map(function (person) { return '- ' + person.name; });

            while (lines.length < Math.min(max, 1000)) {
                lines.push('- Vakant');
            }

            result.push({
                cardId: card.id,
                group: 'adjutant',
                label: match[1].trim(),
                max: max,
                color: option.color || null,
                desc: card.desc,
                newDesc: updateList(card.desc || '', lines),
                name: card.name,
                newName: match[1] + match[2] + people.length + match[4],
                count: people.length,
                kind: 'adjutant:' + option.id
            });
        });

        return result;
    }


    /*
     * Ersetzt die erste Aufzählung ("- …"-Zeilen) der Beschreibung.
     * Text davor und danach bleibt. Ohne Aufzählung: Liste anhängen.
     */

    function updateList(desc, lines) {

        var all = desc.split('\n');
        var first = -1;
        var last = -1;

        for (var i = 0; i < all.length; i++) {
            if (LIST_LINE.test(all[i])) {
                if (first === -1) {
                    first = i;
                }
                last = i;
            } else if (first !== -1 && all[i].trim() !== '') {
                break;
            }
        }

        var block = lines.join('\n');

        if (first === -1) {
            return desc.trim() ? desc.replace(/\s+$/, '') + '\n\n' + block : block;
        }

        return all.slice(0, first).concat([block], all.slice(last + 1)).join('\n');
    }


    const removeLabel = (token,id,label) => ctLabelApi(token,id,label,'DELETE');
    const updateCard = (token,id,params) => ctCardApi(token,id,params,'PUT');

    var running = false;
    var lastWritten = {};


    /*
     * Zählt neu und schreibt geänderte Titel.
     * Gibt die Liste der Änderungen zurück ([] wenn nichts zu tun).
     */

    function run(t, snapshot) {

        if (running || !window.CT_TRELLO_APP_KEY || typeof ctRestGetTokenInfo !== 'function') {
            return Promise.resolve([]);
        }

        running = true;

        var cards, lists, schema, promoRaw;

        // Vom Dashboard liegen dieselben Daten schon vor. Kopien verhindern, dass
        // die Automatik den angezeigten Stand während der Bearbeitung verändert.
        const initial = snapshot ? Promise.resolve([
            snapshot.info, snapshot.cards.map(c=>({...c})), snapshot.lists, snapshot.schema, snapshot.promo
        ]) : Promise.all([
            ctRestGetTokenInfo(t),
            t.cards('id', 'name', 'idList', 'desc', 'labels'),
            t.lists('id', 'name'),
            t.get('board', 'shared', 'ctSchema', null),
            t.get('board', 'shared', 'ctPromo', null)
        ]);

        return initial.then(function (data) {

            var info = data[0];

            if (!info || !info.token || !info.write) {
                return [];
            }

            cards = data[1] || [];
            lists = data[2] || [];
            schema = ctDecodeSchema(data[3]);
            promoRaw = data[4];

            var infoList = lists.find(function (list) {
                return normalize(list.name) === INFO_LIST;
            });

            if (!infoList) {
                return [];
            }

            // Mitglieder + Interessenten (für neue Karten)
            var members = cards.filter(function (card) {
                var list = normalize((lists.find(function (l) { return l.id === card.idList; }) || {}).name);
                return MEMBER_LISTS.indexOf(list) !== -1 || NEWCOMER_LISTS.indexOf(list) !== -1;
            });

            var values = {};
            const before = new Map(cards.map(c=>[c.id,{...c}]));
            async function unchanged(id,keys) {
                const previous = before.get(id);
                const live = await ctCardApi(info.token,id,{fields:'name,desc,idList,labels'});
                const labelIDs = card => (card.labels || []).map(l=>l.id).sort().join(',');
                return live.idList === previous.idList && keys.every(k=>k==='labels'
                    ? labelIDs(live)===labelIDs(previous) : (live[k] || '')===(previous[k] || ''));
            }

            return Promise.all(members.map(function (card) {
                if (snapshot && snapshot.values[card.id]) {
                    values[card.id]={...snapshot.values[card.id]};
                    return;
                }
                return t.get(card.id, 'shared', 'characterData', {}).then(function (data) {
                    values[card.id] = storedValues(data);
                });
            }))

            .then(function () {

                var changes = plan(cards, lists, values, schema).filter(function (item) {
                    if (item.newName === item.name && item.newDesc === item.desc) {
                        delete lastWritten[item.cardId];
                        return false;
                    }
                    var key = item.newName + '\u0000' + item.newDesc;
                    return lastWritten[item.cardId] !== key;
                });

                // Strikes: Verlauf + Ablauf
                var strikeField = ((schema && schema.fields) || []).find(function (field) {
                    return field.type === 'date' && /strike/i.test(String(field.label || ''));
                });
                var strikeIds = promoRaw && Array.isArray(promoRaw.l) ? promoRaw.l : [];
                var strikes = strikePlan(members, values, strikeField ? strikeField.id : null, function (label) {
                    return strikeIds.indexOf(label.id) !== -1 || /strike/i.test(String(label.name || ''));
                }, Date.now());

                // Nicht aus dem alten Board-Snapshot ganze Karten zurückschreiben.
                const original = JSON.parse(JSON.stringify(values));
                async function patch(id, fields) {
                    const live = storedValues(await t.get(id, 'shared', 'characterData', {}));
                    if (Object.keys(fields).some(key => (live[key] || '') !== (original[id][key] || ''))) return;
                    await t.set(id, 'shared', 'characterData', {v:2, values:{...live,...fields}});
                }

                // Beschreibungen mit Strike-Verlauf weiterreichen, damit
                // "Aufgenommen am" darauf aufbaut und nichts überschreibt
                strikes.forEach(function (item) {
                    if (item.newDesc !== null) {
                        var card = members.find(function (c) { return c.id === item.cardId; });
                        if (card) card.desc = item.newDesc;
                    }
                    if (item.clearDate && strikeField && values[item.cardId]) {
                        values[item.cardId][strikeField.id] = '';
                    }
                });

                // Neue Karten: Aufgenommen am + Letzte Beförderung
                var fresh = newcomerPlan(members, values, Date.now());

                // Neue Karten mit Untereinheit bekommen deren Checkliste.
                // Ältere Karten werden nicht nachgetragen.
                var freshUnits = members.filter(function (card) {
                    var created = createdAt(card.id);
                    var unit = unitOptionId(schema, (values[card.id] || {}).unit);
                    return unit && created && findMaster(cards) && Date.now() - created.getTime() <= NEWCOMER_DAYS * 86400000 &&
                        !/vorlage/i.test(card.name || '') && !lastWritten['cl:' + card.id + ':' + unit];
                });

                var checklistsDone = freshUnits.reduce(function (chain, card) {
                    return chain.then(function () {
                        var unit = unitOptionId(schema, values[card.id].unit);
                        return t.get(card.id, 'shared', 'characterData', {}).then(function (data) {
                            // Untereinheit inzwischen geändert: nächster Durchlauf
                            if (unitOptionId(schema, storedValues(data).unit) !== unit) return;
                            return syncUnitChecklist(info.token, card.id, '', unit, schema, cards).then(function () {
                                lastWritten['cl:' + card.id + ':' + unit] = true;
                            });
                        });
                    });
                }, Promise.resolve()).catch(function (error) {
                    console.warn('CT Fields Untereinheit-Checkliste:', error);
                });

                return checklistsDone.then(function () { return strikes.reduce(function (chain, item) {
                    return chain.then(function () {

                        var key = 'strike:' + item.cardId;
                        var sig = JSON.stringify(item);

                        if (lastWritten[key] === sig) {
                            return null;
                        }

                        // Verlauf sichern, bevor Label und Enddatum entfernt werden.
                        return (async () => {
                            if (!await unchanged(item.cardId,['labels','desc'])) return;
                            const live = storedValues(await t.get(item.cardId,'shared','characterData',{}));
                            if ([strikeField?.id,'strikeReason'].filter(Boolean).some(k=>
                                (live[k]||'') !== (original[item.cardId][k]||''))) return;
                            if (item.newDesc !== null) {
                                await updateCard(info.token,item.cardId,{desc:item.newDesc});
                                before.get(item.cardId).desc = item.newDesc;
                            }
                            for (const id of item.removeLabels) await removeLabel(info.token,item.cardId,id);
                            if (item.clearDate && strikeField) await patch(item.cardId,{[strikeField.id]:'',strikeReason:''});
                            lastWritten[key] = sig;
                        })();
                    });
                }, Promise.resolve())


                .then(function () {
                    return fresh.reduce(function (chain, item) {
                    return chain.then(function () {

                        var steps = [];

                        if (item.newDesc !== null && lastWritten['join:' + item.cardId] !== item.newDesc) {
                            steps.push(unchanged(item.cardId,['desc']).then(async ok=>{
                                if (!ok) return;
                                await updateCard(info.token,item.cardId,{desc:item.newDesc});
                                lastWritten['join:' + item.cardId] = item.newDesc;
                            }));
                        }

                        if (item.promotion) {
                            steps.push(patch(item.cardId, {promotion:item.promotion}));
                        }

                        return Promise.all(steps);
                    });
                }, Promise.resolve());
                })

                .then(function () {
                    return changes.reduce(function (chain, item) {
                    return chain.then(function () {

                        var params = {};

                        if (item.newName !== item.name) {
                            params.name = item.newName;
                        }

                        if (item.newDesc !== item.desc) {
                            params.desc = item.newDesc;
                        }

                        return unchanged(item.cardId,['name','desc']).then(async ok=>{
                            if (!ok) return;
                            await updateCard(info.token,item.cardId,params);
                            lastWritten[item.cardId] = item.newName + '\u0000' + item.newDesc;
                        });
                    });
                }, Promise.resolve())

                .then(function () {
                    return changes;
                });
                });
            }); });
        })

        .catch(function (error) {
            console.warn('CT Fields Mitgliederzahl:', error);
            if (snapshot) window.CTUI?.toast('Automatische Aktualisierung unvollständig. Bitte Board prüfen.');
            return [];
        })

        .then(function (changes) {
            running = false;
            return changes;
        });
    }


    /*
     * Für den Hintergrund: viele Aufrufe kurz hintereinander
     * (Trello fragt bei jeder Änderung die Badges ab)
     * werden zu einem Durchlauf zusammengefasst.
     * Zusätzlich alle 90 s, falls eine Karte archiviert oder
     * gelöscht wurde (dafür fragt Trello keine Badges ab).
     */

    var timer = null;
    var lastT = null;
    var interval = null;

    function schedule(t) {

        lastT = t;

        clearTimeout(timer);

        timer = setTimeout(function () {
            run(lastT);
        }, DEBOUNCE_MS);

        if (!interval) {
            interval = setInterval(function () {
                if (lastT && !document.hidden) {
                    run(lastT);
                }
            }, INTERVAL_MS);
        }
    }


    window.ctHeadcountPlan = plan;
    window.ctNewcomerPlan = newcomerPlan;
    window.ctStrikePlan = strikePlan;
    window.ctStrikeHistory = updateStrikeHistory;
    window.ctHeadcountRun = run;
    window.ctHeadcountSchedule = schedule;
    window.ctUnitChecklistFor = unitChecklistFor;
    window.ctUnitOptionId = unitOptionId;
    window.ctSameChecklist = sameChecklist;
    window.ctFindUnitMaster = findMaster;
    window.ctSyncUnitChecklist = syncUnitChecklist;

})();
