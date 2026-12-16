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
 * Läuft im Hintergrund, solange jemand mit Schreibzugriff
 * (CT Fields → Schreibzugriff erlaubt) das Board offen hat.
 * Geschrieben wird nur, wenn sich die Zahl geändert hat.
 */

(function () {

    var INFO_LIST = 'allgemeines';

    var MEMBER_LISTS = [
        'lance corporal',
        'corporal',
        'sergeant',
        'staff sergeant',
        'sergeant major',
        'lieutenant',
        'first lieutenant',
        'captain',
        'major',
        'commander'
    ];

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


    function storedValues(data) {

        if (data && data.v === 2 && data.values) {
            return data.values;
        }

        return data || {};
    }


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


            if (NO_UNIT_SLOT.indexOf(list) !== -1 || !unitField) {
                return;
            }

            var raw = (values[card.id] || {}).unit;

            var unitId = raw && typeof ctNormalizeValue === 'function'
                ? ctNormalizeValue(unitField, raw)
                : raw;

            if (unitId) {
                unitCounts[unitId] = (unitCounts[unitId] || 0) + 1;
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

            if (count === null) {
                return;
            }

            result.push({
                cardId: card.id,
                name: card.name,
                newName: card.name.replace(TITLE_PATTERN, function (all, a, old, b, rest) {
                    return a + count + b + rest;
                }),
                count: count,
                kind: kind
            });
        });

        return result;
    }


    function renameCard(token, cardId, name) {

        var url =
            'https://api.trello.com/1/cards/' + encodeURIComponent(cardId) +
            '?name=' + encodeURIComponent(name) +
            '&key=' + encodeURIComponent(window.CT_TRELLO_APP_KEY) +
            '&token=' + encodeURIComponent(token);

        return fetch(url, { method: 'PUT' }).then(function (response) {

            if (!response.ok) {
                throw new Error('Trello-API antwortet mit HTTP ' + response.status);
            }

            return response.json();
        });
    }


    var running = false;
    var lastWritten = {};


    /*
     * Zählt neu und schreibt geänderte Titel.
     * Gibt die Liste der Änderungen zurück ([] wenn nichts zu tun).
     */

    function run(t) {

        if (running || !window.CT_TRELLO_APP_KEY || typeof ctRestGetTokenInfo !== 'function') {
            return Promise.resolve([]);
        }

        running = true;

        var cards, lists, schema;

        return Promise.all([
            ctRestGetTokenInfo(t),
            t.cards('id', 'name', 'idList'),
            t.lists('id', 'name'),
            t.get('board', 'shared', 'ctSchema', null)
        ])

        .then(function (data) {

            var info = data[0];

            if (!info || !info.token || !info.write) {
                return [];
            }

            cards = data[1] || [];
            lists = data[2] || [];
            schema = ctDecodeSchema(data[3]);

            var infoList = lists.find(function (list) {
                return normalize(list.name) === INFO_LIST;
            });

            if (!infoList) {
                return [];
            }

            var members = cards.filter(function (card) {
                return MEMBER_LISTS.indexOf(normalize((lists.find(function (l) { return l.id === card.idList; }) || {}).name)) !== -1;
            });

            var values = {};

            return Promise.all(members.map(function (card) {
                return t.get(card.id, 'shared', 'characterData', {}).then(function (data) {
                    values[card.id] = storedValues(data);
                });
            }))

            .then(function () {

                var changes = plan(cards, lists, values, schema).filter(function (item) {
                    return item.newName !== item.name && lastWritten[item.cardId] !== item.newName;
                });

                return changes.reduce(function (chain, item) {
                    return chain.then(function () {
                        return renameCard(info.token, item.cardId, item.newName).then(function () {
                            lastWritten[item.cardId] = item.newName;
                        });
                    });
                }, Promise.resolve())

                .then(function () {
                    return changes;
                });
            });
        })

        .catch(function (error) {
            console.warn('CT Fields Mitgliederzahl:', error);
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
    window.ctHeadcountRun = run;
    window.ctHeadcountSchedule = schedule;

})();
