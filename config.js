// ======================================================
// TRELLO API-KEY (für Checklisten im CT Overview)
// ======================================================

/*
 * Power-Up-Admin-Portal -> dein Power-Up -> Tab "Trello Auth"
 * -> "Generate a new API Key" und den Key hier eintragen.
 *
 * Der API-Key ist nicht geheim (er identifiziert nur die App).
 * Geheim ist der Token, den jeder Nutzer beim Klick auf
 * "Zugriff erlauben" bekommt – der liegt nur in seinen
 * privaten Power-Up-Daten.
 *
 * Unter "Allowed origins" muss die Adresse eingetragen sein,
 * von der das Power-Up geladen wird, z. B.
 *   https://maci-exe.github.io
 */

window.CT_TRELLO_APP_KEY = 'b9a87639c85dd19f34f0d0508d17ed85';

window.CT_TRELLO_APP_NAME = 'CT Fields';


(function () {

    // =========================
    // VERFÜGBARE FARBEN
    // =========================

    window.CT_COLOR_OPTIONS = [
        { value: 'light-gray', label: 'Grau' },
        { value: 'red',        label: 'Rot' },
        { value: 'blue',       label: 'Blau' },
        { value: 'green',      label: 'Grün' },
        { value: 'purple',     label: 'Violett / Lila' },
        { value: 'orange',     label: 'Orange' },
        { value: 'yellow',     label: 'Gelb' },
        { value: 'sky',        label: 'Türkis' },
        { value: 'lime',       label: 'Kaki / Grün' }
    ];


    // =========================
    // STANDARD-SCHEMA
    // =========================

    var DEFAULT_SCHEMA = {

        version: 2,

        fields: [

            {
                id: 'unit',
                label: 'Untereinheit',
                type: 'select',
                color: 'light-gray',

                options: [
                    {
                        id: 'muunilinst-10',
                        label: 'Muunilinst 10',
                        color: 'blue'
                    },
                    {
                        id: 'rancor-battalion',
                        label: 'Rancor Battalion',
                        color: 'red'
                    },
                    {
                        id: 'tactical-combat-instructor',
                        label: 'Tactical Combat Instructor',
                        color: 'green'
                    }
                ]
            },


            {
                id: 'rank',
                label: 'Rang',
                type: 'select',
                color: 'light-gray',

                options: [
                    { id: 'private-first-class', label: 'Private First Class', color: 'light-gray' },
                    { id: 'lance-corporal', label: 'Lance Corporal', color: 'purple' },
                    { id: 'corporal', label: 'Corporal', color: 'purple' },

                    { id: 'sergeant', label: 'Sergeant', color: 'green' },
                    { id: 'staff-sergeant', label: 'Staff Sergeant', color: 'green' },
                    { id: 'sergeant-major', label: 'Sergeant Major', color: 'green' },

                    { id: 'lieutenant', label: 'Lieutenant', color: 'blue' },
                    { id: 'first-lieutenant', label: 'First Lieutenant', color: 'blue' },

                    { id: 'captain', label: 'Captain', color: 'red' },
                    { id: 'major', label: 'Major', color: 'orange' },
                    { id: 'commander', label: 'Commander', color: 'yellow' },
                    { id: 'high-general', label: 'High General', color: 'purple' }
                ]
            },


            {
                id: 'position',
                label: 'Position',
                type: 'select',
                color: 'light-gray',

                options: [
                    { id: 'mannschaft', label: 'Mannschaft', color: 'purple' },
                    { id: 'unteroffizierebene', label: 'Unteroffizierebene', color: 'green' },
                    { id: 'fuehrungsebene', label: 'Führungsebene', color: 'blue' },
                    { id: 'hohe-fuehrungsebene', label: 'Hohe Führungsebene', color: 'red' }
                ]
            },


            {
                id: 'adjutant',
                label: 'Adjutant',
                type: 'select',
                color: 'light-gray',

                options: [
                    { id: '5th', label: '5th', color: 'sky' },
                    { id: '41st', label: '41st', color: 'green' },
                    { id: '104th', label: '104th', color: 'light-gray' },
                    { id: '187th', label: '187th', color: 'purple' },
                    { id: '212th', label: '212th', color: 'orange' },
                    { id: '501st', label: '501st', color: 'blue' },

                    { id: 'ctp', label: 'CTP', color: 'lime' },
                    { id: 'gmc', label: 'GMC', color: 'purple' },
                    { id: 'rmc', label: 'RMC', color: 'red' },
                    { id: 'so', label: 'SO', color: 'sky' },
                    { id: 'st', label: 'ST', color: 'red' }
                ]
            },


            {
                id: 'promotion',
                label: 'Letzte Beförderung',
                type: 'date',
                color: 'red',
                options: []
            },


            {
                id: 'testUntil',
                label: 'Testzeit',
                type: 'date',
                color: 'yellow',
                options: []
            },


            {
                id: 'ctId',
                label: 'ID',
                type: 'text',
                color: 'light-gray',
                options: []
            }

        ]
    };


    // =========================
    // CLONE
    // =========================

    window.ctGetDefaultSchema = function () {

        return JSON.parse(
            JSON.stringify(DEFAULT_SCHEMA)
        );

    };


    // =========================
    // KOMPAKT SPEICHERN
    // =========================

    window.ctEncodeSchema = function (schema) {

        var typeMap = {
            select: 's',
            text: 't',
            date: 'd'
        };


        return {

            v: 2,

            f: schema.fields.map(function (field) {

                return [

                    field.id,
                    field.label,
                    typeMap[field.type] || 't',
                    field.color || 'light-gray',

                    (field.options || []).map(function (option) {

                        return [
                            option.id,
                            option.label,
                            option.color || 'light-gray'
                        ];

                    })

                ];

            })

        };

    };


    // =========================
    // KOMPAKT LADEN
    // =========================

    window.ctDecodeSchema = function (raw) {

        if (!raw) {
            return ctGetDefaultSchema();
        }


        if (
            raw.version === 2 &&
            Array.isArray(raw.fields)
        ) {

            return JSON.parse(
                JSON.stringify(raw)
            );

        }


        if (
            raw.v !== 2 ||
            !Array.isArray(raw.f)
        ) {

            return ctGetDefaultSchema();

        }


        var typeMap = {
            s: 'select',
            t: 'text',
            d: 'date'
        };


        return {

            version: 2,

            fields: raw.f.map(function (field) {

                return {

                    id: field[0],

                    label: field[1],

                    type:
                        typeMap[field[2]] || 'text',

                    color:
                        field[3] || 'light-gray',

                    options:
                        (field[4] || []).map(function (option) {

                            return {

                                id: option[0],

                                label: option[1],

                                color:
                                    option[2] || 'light-gray'

                            };

                        })

                };

            })

        };

    };


    // =========================
    // OPTION FINDEN
    // =========================

    window.ctFindOption = function (
        field,
        storedValue
    ) {

        if (
            !field ||
            !storedValue ||
            field.type !== 'select'
        ) {
            return null;
        }


        return (field.options || []).find(
            function (option) {

                // Unterstützt auch unsere alten Testdaten,
                // bei denen der sichtbare Name gespeichert wurde.

                return (
                    option.id === storedValue ||
                    option.label === storedValue
                );

            }
        ) || null;

    };


    // =========================
    // WERT NORMALISIEREN
    // =========================

    window.ctNormalizeValue = function (
        field,
        storedValue
    ) {

        if (!storedValue) {
            return '';
        }


        if (field.type !== 'select') {
            return storedValue;
        }


        var option =
            ctFindOption(
                field,
                storedValue
            );


        return option
            ? option.id
            : storedValue;

    };


    // =========================
    // SICHTBARER TEXT
    // =========================

    window.ctGetDisplayValue = function (
        field,
        storedValue
    ) {

        if (!storedValue) {
            return '';
        }


        if (field.type !== 'select') {
            return storedValue;
        }


        var option =
            ctFindOption(
                field,
                storedValue
            );


        return option
            ? option.label
            : storedValue;

    };


    // =========================
    // FARBE
    // =========================

    window.ctGetValueColor = function (
        field,
        storedValue
    ) {

        if (
            field.type === 'select'
        ) {

            var option =
                ctFindOption(
                    field,
                    storedValue
                );


            return option
                ? option.color
                : 'light-gray';

        }


        return field.color || 'light-gray';

    };

})();


// ======================================================
// BEFÖRDERUNGSKRITERIEN
// ======================================================

/*
 * Gespeichert unter board / shared / ctPromo.
 *
 * Kompaktformat (wegen 4096-Zeichen-Limit):
 *
 * {
 *   v: 1,
 *   c: 'Fortbildungen',            // Name der Checkliste
 *   l: ['labelId', ...],           // Labels, die als Strike zählen
 *   i: ['Einweisung', ...],        // bekannte Fortbildungen (Checklisten-Punkte)
 *   r: [
 *     [rankId, aktiv, tage, flags, 'KÜRZEL', '1101…'],
 *     ...
 *   ]
 * }
 *
 * Feld 6 (optional): pro Fortbildung aus "i" eine 1 (Pflicht)
 * oder 0 (nicht Pflicht) für diesen Beförderungsschritt.
 * Fehlt es, gilt die Automatik über "(ab XYZ)".
 * Fortbildungen, die nicht in "i" stehen (neu auf dem Board),
 * laufen immer über die Automatik.
 *
 * flags (Bitmaske):
 *   1 = kein Strike-Label
 *   2 = Fortbildungen vollständig
 *   4 = keine Plausibilitätsfehler
 *   8 = Pflichtfelder vollständig
 *
 * Kriterien gelten immer für den Schritt
 * "aktueller Rang -> nächster Rang".
 * Der nächste Rang ist die nächste Option im Feld "Rang".
 */

(function () {

    var FLAG_STRIKE = 1;
    var FLAG_TRAINING = 2;
    var FLAG_PLAUS = 4;
    var FLAG_COMPLETE = 8;


    var DEFAULT_ABBR = {
        'private-first-class': 'PFC',
        'lance-corporal': 'LCPL',
        'corporal': 'CPL',
        'sergeant': 'SGT',
        'staff-sergeant': 'SSGT',
        'sergeant-major': 'SGM',
        'lieutenant': 'LT',
        'first-lieutenant': '1LT',
        'captain': 'CPT',
        'major': 'MAJ',
        'commander': 'CMD',
        'high-general': 'HG'
    };


    var DEFAULT_CHECKLIST = 'Fortbildungen';

    var DEFAULT_DAYS = 7;


    // =========================
    // HILFSFUNKTIONEN
    // =========================

    function getRankField(schema) {

        if (!schema || !Array.isArray(schema.fields)) {
            return null;
        }

        return schema.fields.find(function (field) {
            return field.id === 'rank' && field.type === 'select';
        }) || null;
    }


    function normalizeAbbr(value) {

        return String(value || '')
            .toUpperCase()
            .replace(/[\s.\-_]/g, '');
    }


    function splitAbbr(value) {

        return String(value || '')
            .split(',')
            .map(normalizeAbbr)
            .filter(function (item) {
                return !!item;
            });
    }


    function toInt(value, fallback) {

        var number = parseInt(value, 10);

        return isNaN(number) || number < 0
            ? fallback
            : number;
    }


    function normalizeItemName(name) {

        return String(name || '')
            .replace(/\s+/g, ' ')
            .trim()
            .toLowerCase();
    }


    function isStrikeName(name) {

        return /strike/i.test(String(name || ''));
    }


    function defaultRankConfig(rankId, index, total) {

        var isFirst = index === 0;
        var isLast = index === total - 1;

        /*
         * Standard:
         * - Interessent (erster Rang): nur Wartezeit
         * - Commander und höher: aus
         * - Rest: Wartezeit, kein Strike, Fortbildungen
         */

        var on =
            !isLast &&
            rankId !== 'commander' &&
            rankId !== 'high-general';

        return {
            id: rankId,
            on: on,
            days: DEFAULT_DAYS,
            strike: !isFirst,
            training: !isFirst,
            plaus: false,
            complete: false,
            abbr: DEFAULT_ABBR[rankId] || '',
            req: null
        };
    }


    // =========================
    // STANDARDWERTE
    // =========================

    /*
     * boardLabels optional:
     * Labels mit "Strike" im Namen werden vorausgewählt.
     */

    window.ctGetDefaultPromo = function (schema, boardLabels) {

        var rankField = getRankField(schema);

        var options =
            rankField && Array.isArray(rankField.options)
                ? rankField.options
                : [];

        return {
            checklist: DEFAULT_CHECKLIST,

            items: [],

            strikeLabels: (boardLabels || [])
                .filter(function (label) {
                    return isStrikeName(label.name);
                })
                .map(function (label) {
                    return label.id;
                }),

            ranks: options.map(function (option, index) {
                return defaultRankConfig(option.id, index, options.length);
            })
        };
    };


    // =========================
    // KOMPAKT SPEICHERN
    // =========================

    window.ctEncodePromo = function (promo) {

        var items = (promo.items || []).slice();

        var encoded = {
            v: 1,

            c: String(promo.checklist || DEFAULT_CHECKLIST).trim(),

            l: (promo.strikeLabels || []).slice(),

            r: (promo.ranks || []).map(function (rank) {

                var flags =
                    (rank.strike ? FLAG_STRIKE : 0) |
                    (rank.training ? FLAG_TRAINING : 0) |
                    (rank.plaus ? FLAG_PLAUS : 0) |
                    (rank.complete ? FLAG_COMPLETE : 0);

                var entry = [
                    rank.id,
                    rank.on ? 1 : 0,
                    toInt(rank.days, 0),
                    flags,
                    String(rank.abbr || '').trim()
                ];

                if (Array.isArray(rank.req) && items.length) {

                    var wanted = {};

                    rank.req.forEach(function (name) {
                        wanted[normalizeItemName(name)] = true;
                    });

                    entry.push(items.map(function (name) {
                        return wanted[normalizeItemName(name)] ? '1' : '0';
                    }).join(''));
                }

                return entry;
            })
        };

        if (items.length) {
            encoded.i = items;
        }

        return encoded;
    };


    // =========================
    // KOMPAKT LADEN
    // =========================

    /*
     * Wird immer gegen das aktuelle Schema gelegt:
     * - Reihenfolge = Reihenfolge der Rang-Optionen
     * - neue Ränge bekommen Standardwerte
     * - gelöschte Ränge fallen weg
     *
     * raw leer -> Standardwerte (mit Strike-Erkennung über boardLabels)
     */

    window.ctDecodePromo = function (raw, schema, boardLabels) {

        var defaults = ctGetDefaultPromo(schema, boardLabels);

        if (!raw || raw.v !== 1 || !Array.isArray(raw.r)) {

            defaults.isDefault = true;

            return defaults;
        }

        var stored = {};

        raw.r.forEach(function (entry) {

            if (Array.isArray(entry) && entry[0]) {
                stored[entry[0]] = entry;
            }
        });

        var items = Array.isArray(raw.i) ? raw.i.slice() : [];

        return {
            checklist: raw.c || DEFAULT_CHECKLIST,

            items: items,

            strikeLabels: Array.isArray(raw.l) ? raw.l.slice() : [],

            ranks: defaults.ranks.map(function (fallback) {

                var entry = stored[fallback.id];

                if (!entry) {
                    return fallback;
                }

                var flags = toInt(entry[3], 0);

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
                        ? items.filter(function (name, index) {
                            return entry[5].charAt(index) === '1';
                        })
                        : null
                };
            })
        };
    };


    // =========================
    // KÜRZEL -> RANG-INDEX
    // =========================

    window.ctBuildAbbrIndex = function (promo) {

        var map = {};

        (promo.ranks || []).forEach(function (rank, index) {

            splitAbbr(rank.abbr).forEach(function (abbr) {
                map[abbr] = index;
            });
        });

        return map;
    };


    window.ctSplitAbbr = splitAbbr;

    window.ctNormalizeItemName = normalizeItemName;


    /*
     * Automatik: Ist ein Checklisten-Punkt für jemanden
     * mit Rang-Index rankIndex Pflicht?
     * - kein "(ab XYZ)"        -> Pflicht
     * - unbekanntes Kürzel     -> Pflicht (sicherheitshalber)
     * - sonst Pflicht, wenn rankIndex >= Rang aus dem Tag
     */

    window.ctAutoRequired = function (itemName, rankIndex, abbrIndex) {

        var tag = ctParseRankTag(itemName, abbrIndex);

        return !tag || tag.index === -1 || rankIndex >= tag.index;
    };


    // =========================
    // "(ab XYZ)" AUS CHECKLISTEN-PUNKT
    // =========================

    /*
     * Rückgabe:
     *   null                    -> kein Rang-Tag, immer Pflicht
     *   { abbr, index }         -> Pflicht ab Rang-Index
     *   { abbr, index: -1 }     -> unbekanntes Kürzel
     *
     * Mehrere Tags: der höchste Rang zählt.
     */

    var TAG_PATTERN = /\(\s*ab\s+([^)]+?)\s*\)/gi;

    window.ctParseRankTag = function (text, abbrIndex) {

        var result = null;
        var match;

        TAG_PATTERN.lastIndex = 0;

        while ((match = TAG_PATTERN.exec(String(text || ''))) !== null) {

            var abbr = normalizeAbbr(match[1]);

            var index = Object.prototype.hasOwnProperty.call(abbrIndex, abbr)
                ? abbrIndex[abbr]
                : -1;

            if (!result || index > result.index) {
                result = { abbr: match[1].trim(), index: index };
            }
        }

        return result;
    };


    // =========================
    // DATUM
    // =========================

    function parseIsoDate(value) {

        var parts = String(value || '').split('-');

        if (parts.length !== 3) {
            return null;
        }

        var date = new Date(
            Number(parts[0]),
            Number(parts[1]) - 1,
            Number(parts[2])
        );

        if (isNaN(date.getTime())) {
            return null;
        }

        date.setHours(0, 0, 0, 0);

        return date;
    }


    function toIsoDate(date) {

        return (
            date.getFullYear() + '-' +
            String(date.getMonth() + 1).padStart(2, '0') + '-' +
            String(date.getDate()).padStart(2, '0')
        );
    }


    var DAY_MS = 24 * 60 * 60 * 1000;


    function formatShortDate(date) {

        return (
            String(date.getDate()).padStart(2, '0') + '.' +
            String(date.getMonth() + 1).padStart(2, '0') + '.'
        );
    }


    // =========================
    // AUSWERTUNG
    // =========================

    /*
     * input:
     *   schema, promo, abbrIndex (optional)
     *   rankId            normalisierte Rang-ID der Karte
     *   promotionDate     'YYYY-MM-DD' oder ''
     *   testUntil         'YYYY-MM-DD' oder '' (Testzeit bis)
     *   labels            [{ id, name, color }]
     *   checklists        [{ name, checkItems: [{ name, state }] }]
     *   plausibilityCount Anzahl Plausibilitätsfehler
     *   missingCount      Anzahl fehlender Pflichtfelder
     *   today             Date (00:00)
     *
     * Rückgabe:
     *   null, wenn für diesen Rang keine Beförderung geprüft wird
     *   sonst {
     *     status: 'ready' | 'waiting' | 'blocked',
     *     fromId, fromLabel, toId, toLabel,
     *     earliest: 'YYYY-MM-DD' | '',
     *     daysLeft: Zahl,
     *     reasons: [{ type, text }],
     *     missingTrainings: [Name],
     *     unknownTags: [Text],
     *     checklistUnreadable: bool
     *   }
     */

    window.ctEvaluatePromotion = function (input) {

        var rankField = getRankField(input.schema);

        if (!rankField || !input.rankId) {
            return null;
        }

        var options = rankField.options || [];

        var rankIndex = options.findIndex(function (option) {
            return option.id === input.rankId;
        });

        if (rankIndex === -1 || rankIndex >= options.length - 1) {
            return null;
        }

        var config = (input.promo.ranks || []).find(function (rank) {
            return rank.id === input.rankId;
        });

        if (!config || !config.on) {
            return null;
        }

        var abbrIndex = input.abbrIndex || ctBuildAbbrIndex(input.promo);

        var result = {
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
            unknownTags: [],
            unconfiguredItems: [],
            checklistUnreadable: false
        };

        var blocked = false;
        var waiting = false;


        // ---------- Wartezeit + Testzeit ----------

        /*
         * Während einer Testzeit ist keine Beförderung möglich.
         * Die Wartezeit zählt ab dem späteren Datum von
         * "Letzte Beförderung" und "Testzeit (bis)":
         *
         *   frühestens = max(letzte Beförderung, Testzeit-Ende) + Tage
         *
         * Ohne Wartezeit (0 Tage) ist der Tag nach dem
         * Testzeit-Ende der früheste Termin.
         */

        var last = parseIsoDate(input.promotionDate);
        var testEnd = parseIsoDate(input.testUntil);

        var testRunning =
            !!testEnd &&
            testEnd.getTime() >= input.today.getTime();

        if (testEnd) {
            result.testUntil = toIsoDate(testEnd);
        }


        if (config.days > 0 && !last) {

            blocked = true;

            result.reasons.push({
                type: 'date',
                text: 'Letzte Beförderung fehlt'
            });

            if (testRunning) {

                result.reasons.push({
                    type: 'test',
                    text: 'Testzeit bis ' + formatShortDate(testEnd)
                });
            }

        } else if (config.days > 0 || testEnd) {

            var base = last;
            var offset = config.days;

            if (testEnd && (!base || testEnd.getTime() > base.getTime())) {

                base = testEnd;

                offset = Math.max(offset, 1);
            }


            var earliest = new Date(base.getTime());

            earliest.setDate(earliest.getDate() + offset);

            result.earliest = toIsoDate(earliest);


            var diff = Math.round(
                (earliest.getTime() - input.today.getTime()) / DAY_MS
            );

            if (diff > 0) {

                waiting = true;

                result.daysLeft = diff;

                if (testRunning) {

                    result.reasons.push({
                        type: 'test',
                        text: 'Testzeit bis ' + formatShortDate(testEnd)
                    });
                }

                result.reasons.push({
                    type: 'wait',
                    text: 'noch ' + diff + (diff === 1 ? ' Tag' : ' Tage')
                });
            }
        }


        // ---------- Strike ----------

        if (config.strike) {

            var strikeIds = input.promo.strikeLabels || [];

            (input.labels || []).forEach(function (label) {

                if (strikeIds.indexOf(label.id) !== -1) {

                    blocked = true;

                    result.reasons.push({
                        type: 'strike',
                        text: label.name || 'Strike'
                    });
                }
            });
        }


        // ---------- Fortbildungen ----------

        if (config.training) {

            var wanted = String(input.promo.checklist || '').trim().toLowerCase();

            var lists = (input.checklists || []).filter(function (list) {
                return String(list.name || '').trim().toLowerCase() === wanted;
            });

            if (!lists.length) {

                blocked = true;

                result.reasons.push({
                    type: 'training',
                    text: 'Checkliste „' + input.promo.checklist + '“ fehlt'
                });

            } else if (lists.some(function (list) {
                return !Array.isArray(list.checkItems);
            })) {

                blocked = true;

                result.checklistUnreadable = true;

                result.reasons.push({
                    type: 'training',
                    text: 'Checkliste nicht lesbar'
                });

            } else {

                /*
                 * Manuell festgelegte Pflicht-Fortbildungen
                 * (Einstellungen -> Matrix). Nur Punkte, die dort
                 * bekannt sind, werden so entschieden; neue Punkte
                 * laufen über die Automatik.
                 */

                var known = {};
                var manual = {};
                var hasManual = Array.isArray(config.req);

                (input.promo.items || []).forEach(function (name) {
                    known[normalizeItemName(name)] = true;
                });

                (config.req || []).forEach(function (name) {
                    manual[normalizeItemName(name)] = true;
                });


                lists.forEach(function (list) {

                    list.checkItems.forEach(function (item) {

                        var key = normalizeItemName(item.name);

                        var tag = ctParseRankTag(item.name, abbrIndex);

                        var required;

                        if (hasManual && known[key]) {

                            required = !!manual[key];

                        } else {

                            if (tag && tag.index === -1) {
                                result.unknownTags.push(tag.abbr);
                            }

                            if (hasManual) {
                                result.unconfiguredItems.push(item.name);
                            }

                            required =
                                !tag ||
                                tag.index === -1 ||
                                rankIndex >= tag.index;
                        }

                        var done =
                            item.state === 'complete' ||
                            item.state === true;

                        if (required && !done) {
                            result.missingTrainings.push(item.name);
                        }
                    });
                });

                if (result.missingTrainings.length) {

                    blocked = true;

                    var count = result.missingTrainings.length;

                    result.reasons.push({
                        type: 'training',
                        text: count === 1
                            ? '1 Fortbildung offen'
                            : count + ' Fortbildungen offen'
                    });
                }
            }
        }


        // ---------- Plausibilität ----------

        if (config.plaus && input.plausibilityCount > 0) {

            blocked = true;

            result.reasons.push({
                type: 'plaus',
                text: 'Plausibilitätsfehler'
            });
        }


        // ---------- Pflichtfelder ----------

        if (config.complete && input.missingCount > 0) {

            blocked = true;

            result.reasons.push({
                type: 'complete',
                text: 'Pflichtfelder fehlen'
            });
        }


        result.status = blocked
            ? 'blocked'
            : waiting
                ? 'waiting'
                : 'ready';

        return result;
    };

})();



// ======================================================
// TRELLO REST (gemeinsam für Overview und Einstellungen)
// ======================================================

/*
 * Token liegt in member/private/ctRestToken (eigene Kopie,
 * robust gegen Chrome-Storage-Partitionierung) und
 * zusätzlich bei Trello über t.getRestApi().
 */

(function () {

    /*
     * Zwei Token-Stufen:
     *   ctRestTokenRW  lesen + schreiben (Karten verschieben beim Befördern)
     *   ctRestToken    nur lesen (ältere Erlaubnis)
     *
     * ctRestGetTokenInfo liefert { token, write }.
     */

    window.ctRestGetTokenInfo = function (t) {

        return t.get('member', 'private')

            .then(function (data) {

                data = data || {};

                var stored = data.ctRestTokenRW || data.ctRestToken;

                if (stored) {

                    return ctRestTokenCanWrite(stored).then(function (canWrite) {
                        return { token: stored, write: canWrite };
                    });
                }

                if (!window.CT_TRELLO_APP_KEY) {
                    return { token: null, write: false };
                }

                return t.getRestApi().getToken()
                    .then(function (token) {
                        return { token: token || null, write: false };
                    })
                    .catch(function () {
                        return { token: null, write: false };
                    });
            })

            .catch(function () {
                return { token: null, write: false };
            });
    };


    window.ctRestGetToken = function (t) {

        return ctRestGetTokenInfo(t).then(function (info) {
            return info.token;
        });
    };


    window.ctRestClearToken = function (t) {

        return Promise.all([

            t.remove('member', 'private', 'ctRestToken')
                .catch(function () {}),

            t.remove('member', 'private', 'ctRestTokenRW')
                .catch(function () {}),

            Promise.resolve()
                .then(function () {
                    return t.getRestApi().clearToken();
                })
                .catch(function () {})
        ]);
    };


    /*
     * Muss direkt aus einem Klick aufgerufen werden,
     * sonst blockiert der Browser das Popup.
     * Fragt Lesen + Schreiben an (Schreiben nur fürs Verschieben
     * von Karten beim Befördern / Rückgängig machen).
     */

    window.ctRestAuthorize = function (t) {

        var api = t.getRestApi();

        /*
         * Alten Token zuerst verwerfen: Sonst gibt die Trello-Bibliothek
         * einfach den gespeicherten (evtl. nur lesenden) Token zurück,
         * ohne bei Trello einen neuen mit Schreibrecht anzufordern.
         */

        return Promise.resolve()

            .then(function () {
                return api.clearToken();
            })

            .catch(function () {})

            .then(function () {

                return api.authorize({
                    scope: 'read,write',
                    expiration: 'never'
                });
            })

            .then(function (token) {

                if (!token) {
                    throw new Error('Kein Token erhalten');
                }

                return ctRestTokenCanWrite(token).then(function (canWrite) {

                    if (!canWrite) {
                        throw new Error(
                            'Trello hat nur Lesezugriff erteilt. Entferne CT Fields unter Trello → Einstellungen → Anwendungen und erlaube den Zugriff erneut.'
                        );
                    }

                    return Promise.all([
                        t.set('member', 'private', 'ctRestTokenRW', token),
                        t.remove('member', 'private', 'ctRestToken').catch(function () {})
                    ]);
                })

                .then(function () {
                    return token;
                });
            });
    };


    /*
     * Fragt bei Trello nach, ob der Token Boards beschreiben darf.
     * Ergebnis pro Token zwischengespeichert.
     */

    var writeCache = {};

    window.ctRestTokenCanWrite = function (token) {

        if (!token) {
            return Promise.resolve(false);
        }

        if (writeCache.hasOwnProperty(token)) {
            return Promise.resolve(writeCache[token]);
        }

        var url =
            'https://api.trello.com/1/tokens/' +
            encodeURIComponent(token) +
            '?fields=permissions' +
            '&key=' + encodeURIComponent(window.CT_TRELLO_APP_KEY) +
            '&token=' + encodeURIComponent(token);

        return fetch(url)

            .then(function (response) {
                return response.ok ? response.json() : { permissions: [] };
            })

            .then(function (data) {

                var canWrite = (data.permissions || []).some(function (permission) {
                    return permission.modelType === 'Board' && permission.write === true;
                });

                writeCache[token] = canWrite;

                return canWrite;
            })

            .catch(function () {
                return false;
            });
    };


    /*
     * Karte in eine andere Spalte verschieben (ans Ende).
     */

    window.ctRestMoveCard = function (t, token, cardId, listId) {

        var url =
            'https://api.trello.com/1/cards/' +
            encodeURIComponent(cardId) +
            '?idList=' + encodeURIComponent(listId) +
            '&pos=bottom' +
            '&key=' + encodeURIComponent(window.CT_TRELLO_APP_KEY) +
            '&token=' + encodeURIComponent(token);

        return fetch(url, { method: 'PUT' }).then(function (response) {

            if (!response.ok) {

                var error = new Error(
                    'Trello-API antwortet mit HTTP ' + response.status
                );

                error.status = response.status;

                throw error;
            }

            return response.json();
        });
    };


    /*
     * Alle Checklisten des Boards inkl. Punkte.
     * Rückgabe: [{ id, name, idCard, checkItems: [{ name, state, pos }] }]
     * Fehler: error.status = 401/403 bei ungültigem Token.
     */

    window.ctRestFetchBoardChecklists = function (t, token) {

        var base =
            'https://api.trello.com/1/boards/' +
            encodeURIComponent(t.getContext().board);

        var auth =
            '&key=' + encodeURIComponent(window.CT_TRELLO_APP_KEY) +
            '&token=' + encodeURIComponent(token);


        function get(url) {

            return fetch(url).then(function (response) {

                if (!response.ok) {

                    var error = new Error(
                        'Trello-API antwortet mit HTTP ' + response.status
                    );

                    error.status = response.status;

                    throw error;
                }

                return response.json();
            });
        }


        /*
         * /checklists liefert auch Checklisten archivierter Karten
         * (dort stehen oft alte Schreibweisen). Deshalb nur
         * Checklisten von offenen Karten behalten.
         */

        return Promise.all([

            get(
                base + '/checklists' +
                '?fields=name,idCard' +
                '&checkItems=all' +
                '&checkItem_fields=name,state,pos' +
                auth
            ),

            get(
                base + '/cards' +
                '?filter=open' +
                '&fields=id' +
                auth
            )

        ]).then(function (values) {

            var open = {};

            (values[1] || []).forEach(function (card) {
                open[card.id] = true;
            });

            return (values[0] || []).filter(function (list) {
                return open[list.idCard];
            });
        });
    };


    /*
     * Alle offenen Listen des Boards inkl. Listenlimit
     * (softLimit = "x von y" im Spaltenkopf).
     * Rückgabe: [{ id, name, softLimit }]
     */

    window.ctRestFetchBoardLists = function (t, token) {

        var url =
            'https://api.trello.com/1/boards/' +
            encodeURIComponent(t.getContext().board) +
            '/lists' +
            '?filter=open' +
            '&fields=name,softLimit' +
            '&key=' + encodeURIComponent(window.CT_TRELLO_APP_KEY) +
            '&token=' + encodeURIComponent(token);

        return fetch(url).then(function (response) {

            if (!response.ok) {

                var error = new Error(
                    'Trello-API antwortet mit HTTP ' + response.status
                );

                error.status = response.status;

                throw error;
            }

            return response.json();
        });
    };


    /*
     * Alle unterschiedlichen Punkte der Checkliste <name>
     * über alle Karten, in sinnvoller Reihenfolge
     * (Reihenfolge der Karte mit den meisten Punkten zuerst).
     */

    window.ctCollectChecklistItems = function (checklists, checklistName) {

        var wanted = ctNormalizeItemName(checklistName);

        var lists = (checklists || [])
            .filter(function (list) {
                return ctNormalizeItemName(list.name) === wanted &&
                    Array.isArray(list.checkItems);
            })
            .sort(function (a, b) {
                return b.checkItems.length - a.checkItems.length;
            });

        var seen = {};
        var result = [];

        lists.forEach(function (list) {

            list.checkItems
                .slice()
                .sort(function (a, b) {
                    return (a.pos || 0) - (b.pos || 0);
                })
                .forEach(function (item) {

                    var key = ctNormalizeItemName(item.name);

                    if (key && !seen[key]) {
                        seen[key] = true;
                        result.push(String(item.name).trim());
                    }
                });
        });

        return result;
    };

})();
