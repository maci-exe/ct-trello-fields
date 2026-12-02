/*
 * CT Overview – Dashboard für das Clone-Trooper-Board.
 *
 * Aufbau dieser Datei:
 *   1. Kopf: Trello-Client, Konstanten, Zustand
 *   2. Datenschicht: Karten lesen und auswerten
 *      (Pflichtfelder, Plausibilität, Testzeit, IDs, Beförderung)
 *   3. Oberfläche: Rangleiter, Zu erledigen, Personalliste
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

var MONITORED_LISTS = [
    'interessenten',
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


// ======================================================
// MITGLIEDER-SPALTEN
// ======================================================

/*
 * Interessenten zählt nicht.
 * Commander zählt für die Mitgliederzahl maximal einmal.
 */

var MEMBER_LISTS = MONITORED_LISTS.filter(function (name) {
    return name !== 'interessenten';
});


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

    // Filter der Personalliste
    filter: 'all',

    rankFilter: null,

    // aufgeklappte Gruppen in "Zu erledigen"
    expanded: {},

    promo: null,

    abbrIndex: {},

    // REST: 'ok' | 'unauthorized' | 'no-key' | 'error'
    rest: 'ok',

    restError: '',

    // listId -> Listenlimit (oder null)
    limits: null
};


function normalizeListName(name) {

    return String(name || '')

        .replace(
            /↓/g,
            ''
        )

        .replace(
            /\s+/g,
            ' '
        )

        .trim()

        .toLowerCase()

        /*
         * Auf den Boards heißt die Spalte "Interesenten"
         * (ein s) – beide Schreibweisen gelten.
         */
        .replace(
            /^interesenten$/,
            'interessenten'
        );
}


// ======================================================
// KARTENDATEN
// ======================================================

function getStoredValues(data) {

    if (
        data &&
        data.v === 2 &&
        data.values
    ) {

        return data.values;

    }


    return data || {};
}


// ======================================================
// FIELD FINDEN
// ======================================================

function getField(
    schema,
    id
) {

    if (
        !schema ||
        !Array.isArray(
            schema.fields
        )
    ) {

        return null;

    }


    return schema.fields.find(
        function (field) {

            return (
                field.id ===
                id
            );

        }
    ) || null;
}


// ======================================================
// VALUE
// ======================================================

function hasValue(value) {

    return (

        value !== null

        &&

        value !== undefined

        &&

        String(
            value
        ).trim().length > 0

    );
}


// ======================================================
// HTML ESCAPE
// ======================================================

function escapeHtml(value) {

    return String(value || '')

        .replace(
            /&/g,
            '&amp;'
        )

        .replace(
            /</g,
            '&lt;'
        )

        .replace(
            />/g,
            '&gt;'
        )

        .replace(
            /"/g,
            '&quot;'
        )

        .replace(
            /'/g,
            '&#039;'
        );
}


// ======================================================
// DATUM
// ======================================================

function parseDate(value) {

    if (!value) {

        return null;

    }


    var parts =
        String(
            value
        ).split('-');


    if (
        parts.length !==
        3
    ) {

        return null;

    }


    var date =
        new Date(

            Number(
                parts[0]
            ),

            Number(
                parts[1]
            ) - 1,

            Number(
                parts[2]
            )

        );


    if (
        isNaN(
            date.getTime()
        )
    ) {

        return null;

    }


    date.setHours(
        0,
        0,
        0,
        0
    );


    return date;
}


function getToday() {

    var today =
        new Date();


    today.setHours(
        0,
        0,
        0,
        0
    );


    return today;
}


function formatDate(value) {

    if (!value) {

        return '';

    }


    var parts =
        String(
            value
        ).split('-');


    if (
        parts.length !==
        3
    ) {

        return value;

    }


    return (
        parts[2] +
        '.' +
        parts[1] +
        '.' +
        parts[0]
    );
}


function formatTime(date) {

    if (!date) {

        return '–';

    }


    return date.toLocaleTimeString(
        'de-AT',
        {
            hour:
                '2-digit',

            minute:
                '2-digit',

            second:
                '2-digit'
        }
    );
}


// ======================================================
// TESTZEIT
// ======================================================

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

function getCtColorHex(color) {

    var colors = {

        'light-gray':
            '#6b778c',

        'red':
            '#c9372c',

        'blue':
            '#0c66e4',

        'green':
            '#1f845a',

        'purple':
            '#6e5dc6',

        'orange':
            '#e56910',

        'yellow':
            '#b38600',

        'sky':
            '#0e7c86',

        'lime':
            '#5b7f24'

    };


    return (
        colors[
            color
        ]

        ||

        colors[
            'light-gray'
        ]
    );
}


// ======================================================
// PFLICHTFELDER
// ======================================================

function getMissingFields(
    schema,
    values,
    listName
) {

    var rankField =
        getField(
            schema,
            'rank'
        );


    var rank =
        rankField

            ? ctNormalizeValue(
                rankField,
                values.rank || ''
            )

            : '';


    var normalizedList =
        normalizeListName(
            listName
        );


    /*
     * Immer Pflicht:
     *
     * Rang
     * Letzte Beförderung
     * ID
     */

    var required = [

        {
            id:
                'rank',

            fallback:
                'Rang'
        },

        {
            id:
                'promotion',

            fallback:
                'Letzte Beförderung'
        },

        {
            id:
                'ctId',

            fallback:
                'ID'
        }

    ];


    /*
     * Position ist normalerweise Pflicht.
     *
     * Ausnahme:
     * Interessenten / Private First Class.
     */

    var isPfc = (

        rank ===
        'private-first-class'

        ||

        normalizedList ===
        'interessenten'

    );


    if (!isPfc) {

        required.splice(

            1,

            0,

            {
                id:
                    'position',

                fallback:
                    'Position'
            }

        );

    }


    var missing =
        [];


    required.forEach(
        function (requiredField) {

            if (
                hasValue(
                    values[
                        requiredField.id
                    ]
                )
            ) {

                return;

            }


            var field =
                getField(
                    schema,
                    requiredField.id
                );


            missing.push(

                field

                    ? field.label

                    : requiredField.fallback

            );

        }
    );


    return missing;
}


// ======================================================
// PLAUSIBILITÄT
// ======================================================

function getPlausibilityIssues(
    schema,
    values,
    listName
) {

    var normalizedList =
        normalizeListName(
            listName
        );


    // ==================================================
    // LISTE -> RANG
    // ==================================================

    var listRules = {

        'interessenten':
            'private-first-class',

        'lance corporal':
            'lance-corporal',

        'corporal':
            'corporal',

        'sergeant':
            'sergeant',

        'staff sergeant':
            'staff-sergeant',

        'sergeant major':
            'sergeant-major',

        'lieutenant':
            'lieutenant',

        'first lieutenant':
            'first-lieutenant',

        'captain':
            'captain',

        'major':
            'major',

        'commander':
            'commander'

    };


    /*
     * Außerhalb Interessenten -> Commander
     * keinerlei Plausibilitätscheck.
     */

    if (
        !listRules[
            normalizedList
        ]
    ) {

        return [];

    }


    // ==================================================
    // RANG -> POSITION
    // ==================================================

    /*
     * PFC hat keine Positionsebene.
     */

    var positionRules = {

        'lance-corporal':
            'mannschaft',

        'corporal':
            'mannschaft',

        'sergeant':
            'unteroffizierebene',

        'staff-sergeant':
            'unteroffizierebene',

        'sergeant-major':
            'unteroffizierebene',

        'lieutenant':
            'fuehrungsebene',

        'first-lieutenant':
            'fuehrungsebene',

        'captain':
            'hohe-fuehrungsebene',

        'major':
            'hohe-fuehrungsebene',

        'commander':
            'hohe-fuehrungsebene'

    };


    var issues =
        [];


    var rankField =
        getField(
            schema,
            'rank'
        );


    var positionField =
        getField(
            schema,
            'position'
        );


    if (!rankField) {

        return issues;

    }


    var rank =
        ctNormalizeValue(
            rankField,
            values.rank || ''
        );


    /*
     * Fehlender Rang = unvollständig,
     * aber kein Plausibilitätsfehler.
     */

    if (!rank) {

        return issues;

    }


    /*
     * Custom / High General usw.
     * ignorieren.
     */

    var isKnownRank =
        rank ===
        'private-first-class'

        ||

        !!positionRules[
            rank
        ];


    if (!isKnownRank) {

        return issues;

    }


    // ==================================================
    // LISTE <-> RANG
    // ==================================================

    if (
        rank !==
        listRules[
            normalizedList
        ]
    ) {

        issues.push({

            kind:
                'list-rank',

            text:
                'Plausibilität: Liste ↔ Rang',

            severity:
                'warning',

            priority:
                75

        });

    }


    // ==================================================
    // RANG <-> POSITION
    // ==================================================

    /*
     * PFC wird übersprungen.
     */

    if (
        positionRules[
            rank
        ]

        &&

        positionField
    ) {

        var position =
            ctNormalizeValue(
                positionField,
                values.position || ''
            );


        if (
            position !==
            positionRules[
                rank
            ]
        ) {

            issues.push({

                kind:
                    'rank-position',

                text:
                    'Plausibilität: Rang ↔ Position',

                severity:
                    'warning',

                priority:
                    70

            });

        }

    }


    return issues;
}


// ======================================================
// KARTE ÖFFNEN
// ======================================================

function openCard(card) {

    var cardId =
        card.shortLink ||
        card.id;


    return t.showCard(
        cardId
    )

    .then(
        function () {

            return t.closeModal();

        }
    )

    .catch(
        function (error) {

            console.error(
                'CT Dashboard Card Open Error:',
                error
            );

        }
    );
}


// ======================================================
// BOARD ANALYSIEREN
// ======================================================


function analyze(
    schema,
    cards,
    lists
) {

    var listMap =
        {};


    lists.forEach(
        function (list) {

            listMap[
                list.id
            ] = {

                id:
                    list.id,

                name:
                    list.name,

                normalized:
                    normalizeListName(
                        list.name
                    )

            };

        }
    );


    /*
     * Nur Interessenten bis Commander
     * werden im Overview ausgewertet.
     */

    var relevantCards =
        cards.filter(
            function (card) {

                var list =
                    listMap[
                        card.idList
                    ];


                return (

                    list

                    &&

                    MONITORED_LISTS.indexOf(
                        list.normalized
                    ) !== -1

                );

            }
        );


    return Promise.all(

        relevantCards.map(
            function (card) {

                return t.get(

                    card.id,

                    'shared',

                    'characterData',

                    {}

                ).then(
                    function (data) {

                        return {

                            card:
                                card,

                            list:
                                listMap[
                                    card.idList
                                ],

                            values:
                                getStoredValues(
                                    data
                                )

                        };

                    }
                );

            }
        )

    ).then(
        function (items) {

            return buildResult(
                schema,
                items
            );

        }
    );
}


// ======================================================
// RESULT ERSTELLEN
// ======================================================

function buildResult(
    schema,
    sourceItems
) {

    var result = {

        memberCount:
            0,

        testCount:
            0,

        incompleteCount:
            0,

        plausibilityCount:
            0,

        testRunning:
            0,

        testSoon:
            0,

        testExpired:
            0,

        items:
            [],

        tests:
            [],

        issues:
            [],

        duplicateIds:
            [],

        ranks:
            [],

        units:
            []

    };


    var rankField =
        getField(
            schema,
            'rank'
        );


    var unitField =
        getField(
            schema,
            'unit'
        );


    var rankMap =
        {};


    var unitMap =
        {};


    var ids =
        {};


    /*
     * Commander darf bei der Mitgliederzahl
     * nur einmal zählen.
     */

    var commanderAlreadyCounted =
        false;


    /*
     * Commander darf auch in der
     * Rangverteilung nur einmal zählen.
     */

    var commanderRankAlreadyCounted =
        false;


    // ==================================================
    // RÄNGE INITIALISIEREN
    // ==================================================

    if (rankField) {

        (
            rankField.options ||
            []
        ).forEach(
            function (option) {

                var optionId =
                    String(
                        option.id || ''
                    )
                    .trim()
                    .toLowerCase();


                var optionLabel =
                    String(
                        option.label || ''
                    )
                    .trim()
                    .toLowerCase();


                /*
                 * High General wird im Dashboard
                 * komplett ausgeblendet.
                 */

                if (
                    optionId ===
                    'high-general'

                    ||

                    optionLabel ===
                    'high general'
                ) {

                    return;

                }


                rankMap[
                    option.id
                ] = {

                    id:
                        option.id,

                    label:
                        option.label,

                    color:
                        option.color,

                    count:
                        0

                };

            }
        );

    }


    // ==================================================
    // UNTEREINHEITEN INITIALISIEREN
    // ==================================================

    if (unitField) {

        (
            unitField.options ||
            []
        ).forEach(
            function (option) {

                unitMap[
                    option.id
                ] = {

                    id:
                        option.id,

                    label:
                        option.label,

                    color:
                        option.color,

                    count:
                        0

                };

            }
        );

    }


    // ==================================================
    // KARTEN AUSWERTEN
    // ==================================================

    sourceItems.forEach(
        function (source) {

            var card =
                source.card;


            var values =
                source.values;


            var listName =
                source.list.normalized;


            var isMember =
                MEMBER_LISTS.indexOf(
                    listName
                ) !== -1;


            var missing =
                getMissingFields(
                    schema,
                    values,
                    listName
                );


            var plausibilityIssues =
                getPlausibilityIssues(
                    schema,
                    values,
                    listName
                );


            var testStatus =
                hasValue(
                    values.testUntil
                )

                    ? getTestStatus(
                        values.testUntil
                    )

                    : null;


            var ctId =
                hasValue(
                    values.ctId
                )

                    ? String(
                        values.ctId
                    ).trim()

                    : '';


            var rankId =
                rankField &&
                values.rank

                    ? ctNormalizeValue(
                        rankField,
                        values.rank
                    )

                    : '';


            var unitId =
                unitField &&
                values.unit

                    ? ctNormalizeValue(
                        unitField,
                        values.unit
                    )

                    : '';


            var item = {

                card:
                    card,

                list:
                    source.list,

                values:
                    values,

                isMember:
                    isMember,

                missing:
                    missing,

                plausibilityIssues:
                    plausibilityIssues,

                testStatus:
                    testStatus,

                ctId:
                    ctId,

                rankId:
                    rankId,

                unitId:
                    unitId,

                duplicateId:
                    false,

                problems:
                    []

            };


            // ==================================================
            // MITGLIEDER GESAMT
            // ==================================================

            /*
             * Interessenten:
             * 0
             *
             * Lance Corporal bis Major:
             * jede Karte zählt
             *
             * Commander:
             * maximal 1
             */

            if (isMember) {

                if (
                    listName ===
                    'commander'
                ) {

                    if (
                        !commanderAlreadyCounted
                    ) {

                        result.memberCount++;


                        commanderAlreadyCounted =
                            true;

                    }

                } else {

                    result.memberCount++;

                }

            }


            // ==================================================
            // RANGVERTEILUNG
            // ==================================================

            if (
                rankId

                &&

                rankMap[
                    rankId
                ]
            ) {

                /*
                 * Commander ebenfalls
                 * maximal einmal anzeigen.
                 */

                if (
                    rankId ===
                    'commander'
                ) {

                    if (
                        !commanderRankAlreadyCounted
                    ) {

                        rankMap[
                            rankId
                        ].count++;


                        commanderRankAlreadyCounted =
                            true;

                    }

                } else {

                    rankMap[
                        rankId
                    ].count++;

                }

            }


            // ==================================================
            // UNTEREINHEITEN
            // ==================================================

            if (
                unitId

                &&

                unitMap[
                    unitId
                ]
            ) {

                unitMap[
                    unitId
                ].count++;

            }


            // ==================================================
            // UNVOLLSTÄNDIG
            // ==================================================

            if (
                missing.length >
                0
            ) {

                result.incompleteCount++;


                missing.forEach(
                    function (name) {

                        item.problems.push({

                            kind:
                                'missing',

                            text:
                                name +
                                ' fehlt',

                            severity:
                                'muted',

                            priority:
                                20

                        });

                    }
                );

            }


            // ==================================================
            // PLAUSIBILITÄT
            // ==================================================

            if (
                plausibilityIssues.length >
                0
            ) {

                result.plausibilityCount++;


                plausibilityIssues.forEach(
                    function (problem) {

                        item.problems.push(
                            problem
                        );

                    }
                );

            }


            // ==================================================
            // TESTZEIT
            // ==================================================

            if (
                hasValue(
                    values.testUntil
                )
            ) {

                result.testCount++;


                if (testStatus) {

                    if (
                        testStatus.id ===
                        'running'
                    ) {

                        result.testRunning++;

                    }


                    if (
                        testStatus.id ===
                        'soon'
                    ) {

                        result.testSoon++;

                    }


                    if (
                        testStatus.id ===
                        'expired'
                    ) {

                        result.testExpired++;

                    }


                    result.tests.push({

                        card:
                            card,

                        item:
                            item,

                        date:
                            values.testUntil,

                        status:
                            testStatus

                    });


                    if (
                        testStatus.id ===
                        'soon'
                    ) {

                        item.problems.push({

                            kind:
                                'test-soon',

                            text:
                                'Testzeit läuft bald ab',

                            severity:
                                'warning',

                            priority:
                                60

                        });

                    }


                    if (
                        testStatus.id ===
                        'expired'
                    ) {

                        item.problems.push({

                            kind:
                                'test-expired',

                            text:
                                'Testzeit abgelaufen',

                            severity:
                                'error',

                            priority:
                                90

                        });

                    }

                }

            }


            // ==================================================
            // ID SAMMELN
            // ==================================================

            if (ctId) {

                var normalizedId =
                    ctId.toLowerCase();


                if (
                    !ids[
                        normalizedId
                    ]
                ) {

                    ids[
                        normalizedId
                    ] = {

                        display:
                            ctId,

                        items:
                            []

                    };

                }


                ids[
                    normalizedId
                ].items.push(
                    item
                );

            }


            // ==================================================
            // BEFÖRDERUNG
            // ==================================================

            item.promotion =
                state.promo

                    ? ctEvaluatePromotion({

                        schema:
                            schema,

                        promo:
                            state.promo,

                        abbrIndex:
                            state.abbrIndex,

                        rankId:
                            rankId,

                        promotionDate:
                            values.promotion || '',

                        testUntil:
                            values.testUntil || '',

                        labels:
                            card.labels || [],

                        checklists:
                            card.checklists || [],

                        plausibilityCount:
                            plausibilityIssues.length,

                        missingCount:
                            missing.length,

                        today:
                            getToday()

                    })

                    : null;


            result.items.push(
                item
            );

        }
    );


    // ==================================================
    // DOPPELTE IDS
    // ==================================================

    Object.keys(
        ids
    ).forEach(
        function (key) {

            var group =
                ids[
                    key
                ];


            if (
                group.items.length <=
                1
            ) {

                return;

            }


            result.duplicateIds.push({

                id:
                    group.display,

                items:
                    group.items

            });


            group.items.forEach(
                function (item) {

                    item.duplicateId =
                        true;


                    item.problems.push({

                        kind:
                            'duplicate-id',

                        text:
                            'ID doppelt vergeben',

                        severity:
                            'error',

                        priority:
                            100

                    });

                }
            );

        }
    );


    // ==================================================
    // AUFFÄLLIGKEITEN
    // ==================================================

    result.issues =
        result.items.filter(
            function (item) {

                return (
                    item.problems.length >
                    0
                );

            }
        );


    result.issues.sort(
        function (
            a,
            b
        ) {

            var aPriority =
                getItemPriority(
                    a
                );


            var bPriority =
                getItemPriority(
                    b
                );


            if (
                aPriority !==
                bPriority
            ) {

                return (
                    bPriority -
                    aPriority
                );

            }


            return a.card.name.localeCompare(
                b.card.name,
                'de'
            );

        }
    );


    // ==================================================
    // TESTZEITEN SORTIEREN
    // ==================================================

    result.tests.sort(
        function (
            a,
            b
        ) {

            var weights = {

                expired:
                    0,

                soon:
                    1,

                running:
                    2

            };


            if (
                weights[
                    a.status.id
                ]
                !==
                weights[
                    b.status.id
                ]
            ) {

                return (

                    weights[
                        a.status.id
                    ]

                    -

                    weights[
                        b.status.id
                    ]

                );

            }


            return (

                parseDate(
                    a.date
                )

                -

                parseDate(
                    b.date
                )

            );

        }
    );


    // ==================================================
    // VERTEILUNGEN
    // ==================================================

    result.ranks =
        Object.keys(
            rankMap
        ).map(
            function (key) {

                return rankMap[
                    key
                ];

            }
        );


    result.units =
        Object.keys(
            unitMap
        ).map(
            function (key) {

                return unitMap[
                    key
                ];

            }
        );


    result.items.sort(
        function (
            a,
            b
        ) {

            return a.card.name.localeCompare(
                b.card.name,
                'de'
            );

        }
    );


    return result;
}


// ======================================================
// PRIORITÄT
// ======================================================

function getItemPriority(item) {

    if (
        !item.problems

        ||

        item.problems.length ===
        0
    ) {

        return 0;

    }


    return Math.max.apply(

        null,

        item.problems.map(
            function (problem) {

                return (
                    problem.priority ||
                    0
                );

            }
        )

    );
}


// ======================================================
// SUCHE
// ======================================================


function copyText(text) {

    if (
        navigator.clipboard

        &&

        navigator.clipboard.writeText
    ) {

        return navigator.clipboard.writeText(
            text
        );

    }


    return new Promise(
        function (
            resolve,
            reject
        ) {

            try {

                var textarea =
                    document.createElement(
                        'textarea'
                    );


                textarea.value =
                    text;


                textarea.style.position =
                    'fixed';


                textarea.style.opacity =
                    '0';


                document.body.appendChild(
                    textarea
                );


                textarea.focus();


                textarea.select();


                var ok =
                    document.execCommand(
                        'copy'
                    );


                document.body.removeChild(
                    textarea
                );


                if (!ok) {

                    throw new Error(
                        'copy-failed'
                    );

                }


                resolve();

            } catch (error) {

                reject(
                    error
                );

            }

        }
    );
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



function buildDiscordIssueText(issues) {

    var lines =
        [];


    lines.push(
        '**CT Auffälligkeiten**'
    );


    lines.push(

        'Stand: ' +

        new Date()
            .toLocaleString(
                'de-AT'
            )

    );


    lines.push(
        ''
    );


    issues.forEach(
        function (item) {

            var idText =
                item.ctId

                    ? (
                        ' | ID ' +
                        item.ctId
                    )

                    : '';


            lines.push(

                '**' +
                item.card.name +
                '**' +
                idText

            );


            item.problems

            .slice()

            .sort(
                function (
                    a,
                    b
                ) {

                    return (

                        (
                            b.priority ||
                            0
                        )

                        -

                        (
                            a.priority ||
                            0
                        )

                    );

                }
            )

            .forEach(
                function (problem) {

                    var symbol =
                        problem.severity ===
                        'error'

                            ? '🔴'

                            : (
                                problem.severity ===
                                'warning'

                                    ? '⚠️'

                                    : '•'
                            );


                    lines.push(

                        symbol +
                        ' ' +
                        problem.text

                    );

                }
            );


            lines.push(
                ''
            );

        }
    );


    return lines
        .join('\n')
        .trim();
}


// ======================================================
// COPY
// ======================================================



// ======================================================
// ======================================================
//
//   OBERFLÄCHE
//
//   Rangleiter (links), Zu erledigen (rechts),
//   Personalliste (unten). Alles wird aus state.result
//   neu gezeichnet – keine versteckten Zwischenstände.
//
// ======================================================
// ======================================================


var els = {
    summary: document.getElementById('summary'),
    search: document.getElementById('search'),
    refresh: document.getElementById('refresh'),
    updated: document.getElementById('updated'),
    notices: document.getElementById('notices'),
    loading: document.getElementById('loading'),
    error: document.getElementById('error'),
    content: document.getElementById('content'),
    facts: document.getElementById('facts'),
    ladder: document.getElementById('ladder'),
    units: document.getElementById('units'),
    queue: document.getElementById('queue'),
    queueSummary: document.getElementById('queueSummary'),
    rosterFilters: document.getElementById('rosterFilters'),
    roster: document.getElementById('roster')
};


// ======================================================
// THEME VON TRELLO ÜBERNEHMEN
// ======================================================

(function () {

    try {

        var context =
            t.getContext() || {};

        if (
            context.theme === 'dark' ||
            context.theme === 'light'
        ) {
            document.documentElement.setAttribute(
                'data-theme',
                context.theme
            );
        }

    } catch (error) {
        // Ohne Kontext gilt die Systemeinstellung
    }
})();


// ======================================================
// KLEINE HELFER
// ======================================================

function h(text) {

    return escapeHtml(
        text == null ? '' : String(text)
    );
}


function tag(text, kind, title) {

    return (
        '<span class="tag ' + (kind || '') + '"' +
        (title ? ' title="' + h(title) + '"' : '') +
        '>' + h(text) + '</span>'
    );
}


function shortDate(value) {

    var date =
        parseDate(value);

    if (!date) {
        return '';
    }

    return (
        String(date.getDate()).padStart(2, '0') + '.' +
        String(date.getMonth() + 1).padStart(2, '0') + '.'
    );
}


function daysSince(value) {

    var date =
        parseDate(value);

    if (!date) {
        return null;
    }

    return Math.round(
        (getToday().getTime() - date.getTime()) / 86400000
    );
}


function plural(count, one, many) {

    return count + ' ' + (count === 1 ? one : many);
}


function rankColor(rankId) {

    var field =
        state.schema
            ? getField(state.schema, 'rank')
            : null;

    var option =
        field && (field.options || []).find(function (item) {
            return item.id === rankId;
        });

    return option
        ? getCtColorHex(option.color)
        : '';
}


function rankLabel(rankId) {

    var field =
        state.schema
            ? getField(state.schema, 'rank')
            : null;

    var option =
        field && (field.options || []).find(function (item) {
            return item.id === rankId;
        });

    if (!option) {
        return '';
    }

    return option.id === 'private-first-class'
        ? 'Interessent'
        : option.label;
}


function optionLabel(fieldId, value) {

    var field =
        state.schema
            ? getField(state.schema, fieldId)
            : null;

    if (!field || !value) {
        return '';
    }

    var id =
        ctNormalizeValue(field, value);

    var option =
        (field.options || []).find(function (item) {
            return item.id === id;
        });

    return option
        ? option.label
        : String(value);
}


function abbr(rankId) {

    var rank =
        state.promo &&
        state.promo.ranks.find(function (item) {
            return item.id === rankId;
        });

    return (
        rank &&
        ctSplitAbbr(rank.abbr)[0]
    ) || rankLabel(rankId);
}


function isTestProblem(problem) {

    return /^test-/.test(problem.kind || '');
}


function dataProblems(item) {

    return item.problems.filter(function (problem) {
        return !isTestProblem(problem);
    });
}


// ======================================================
// TRELLO-REST: CHECKLISTEN + LISTENLIMITS
// ======================================================

/*
 * state.rest:
 *   'ok'            Daten über REST geladen
 *   'unauthorized'  Nutzer hat noch nicht erlaubt
 *   'no-key'        kein API-Key in config.js
 *   'error'         Abruf fehlgeschlagen
 */

function loadRestData(cards) {

    state.rest =
        'ok';

    state.restError =
        '';

    state.limits =
        null;


    var needsChecklists =
        promoNeedsChecklists();


    if (!window.CT_TRELLO_APP_KEY) {

        state.rest =
            'no-key';

        if (needsChecklists) {
            markUnverifiedChecklists(cards);
        }

        return Promise.resolve();
    }


    return ctRestGetToken(t)

    .then(function (token) {

        if (!token) {

            state.rest =
                'unauthorized';

            if (needsChecklists) {
                markUnverifiedChecklists(cards);
            }

            return;
        }


        return Promise.all([

            needsChecklists
                ? ctRestFetchBoardChecklists(t, token)
                : null,

            ctRestFetchBoardLists(t, token)

        ])

        .then(function (values) {

            if (values[0]) {

                var byCard =
                    {};

                values[0].forEach(function (list) {

                    if (!byCard[list.idCard]) {
                        byCard[list.idCard] = [];
                    }

                    byCard[list.idCard].push({
                        id: list.id,
                        name: list.name,
                        checkItems: Array.isArray(list.checkItems)
                            ? list.checkItems
                            : []
                    });
                });

                cards.forEach(function (card) {
                    card.checklists = byCard[card.id] || [];
                });
            }


            state.limits =
                {};

            (values[1] || []).forEach(function (list) {

                state.limits[list.id] =
                    typeof list.softLimit === 'number' && list.softLimit > 0
                        ? list.softLimit
                        : null;
            });

        }, function (error) {

            if (
                error.status === 401 ||
                error.status === 403
            ) {

                return ctRestClearToken(t).then(function () {

                    state.rest =
                        'unauthorized';

                    if (needsChecklists) {
                        markUnverifiedChecklists(cards);
                    }
                });
            }

            throw error;
        });
    })

    .catch(function (error) {

        console.error(
            'CT Dashboard REST Error:',
            error
        );

        state.rest =
            'error';

        state.restError =
            error.message || String(error);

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
 * Spalte (wie Trello sie im Spaltenkopf zählt),
 * Limit = Listenlimit der Spalte.
 *
 * Danach: Wer bereit ist, aber in einen vollen Rang
 * befördert würde, bekommt den Status "full".
 */

function buildLadder(result, cards, lists) {

    var rankField =
        getField(state.schema, 'rank');

    var options =
        rankField
            ? (rankField.options || []).filter(function (option) {
                return option.id !== 'high-general';
            })
            : [];


    var counts =
        {};

    cards.forEach(function (card) {
        counts[card.idList] = (counts[card.idList] || 0) + 1;
    });


    var rungs =
        options.map(function (option) {

            var wanted =
                option.id === 'private-first-class'
                    ? 'interessenten'
                    : String(option.label || '').trim().toLowerCase();


            var list =
                lists.find(function (item) {
                    return normalizeListName(item.name) === wanted;
                });


            return {
                rankId: option.id,
                label: option.id === 'private-first-class'
                    ? 'Interessenten'
                    : option.label,
                color: getCtColorHex(option.color),
                listId: list ? list.id : null,
                listNormalized: wanted,
                count: list ? (counts[list.id] || 0) : 0,
                limit: list && state.limits
                    ? state.limits[list.id]
                    : null,
                ready: [],
                full: [],
                waiting: []
            };
        });


    var byRank =
        {};

    rungs.forEach(function (rung) {
        byRank[rung.rankId] = rung;
    });


    // ---------- Kapazität anwenden ----------

    result.items.forEach(function (item) {

        var promotion =
            item.promotion;

        if (!promotion) {
            return;
        }


        var target =
            byRank[promotion.toId];

        if (!target) {
            return;
        }


        var isFull =
            target.limit != null &&
            target.count >= target.limit;


        if (
            isFull &&
            (promotion.status === 'ready' || promotion.status === 'waiting')
        ) {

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
// FILTER
// ======================================================

var FILTERS = [
    { id: 'all', label: 'Alle' },
    { id: 'ready', label: 'Beförderung möglich' },
    { id: 'full', label: 'Rang voll' },
    { id: 'waiting', label: 'Bald möglich' },
    { id: 'blocked', label: 'Blockiert' },
    { id: 'test', label: 'Testzeit' },
    { id: 'issues', label: 'Datenfehler' }
];


function matchesSearch(item) {

    var query =
        state.search.trim().toLowerCase();

    if (!query) {
        return true;
    }

    return (
        String(item.card.name || '').toLowerCase().indexOf(query) !== -1 ||
        String(item.ctId || '').toLowerCase().indexOf(query) !== -1
    );
}


function matchesFilter(item, filter) {

    var status =
        item.promotion
            ? item.promotion.status
            : null;

    switch (filter) {
        case 'ready': return status === 'ready';
        case 'full': return status === 'full';
        case 'waiting': return status === 'waiting';
        case 'blocked': return status === 'blocked';
        case 'test': return !!item.testStatus;
        case 'issues': return dataProblems(item).length > 0;
        default: return true;
    }
}


function setFilter(filter, scroll) {

    state.filter =
        filter;

    render();

    if (scroll) {

        document.getElementById('rosterTitle').scrollIntoView({
            block: 'start'
        });
    }
}


// ======================================================
// RENDER: GESAMT
// ======================================================

function render() {

    if (!state.result) {
        return;
    }

    renderSummary();
    renderNotices();
    renderFacts();
    renderLadder();
    renderUnits();
    renderQueue();
    renderRosterFilters();
    renderRoster();
}


function renderSummary() {

    var interessenten =
        state.ladder.find(function (rung) {
            return rung.rankId === 'private-first-class';
        });

    var count =
        interessenten
            ? interessenten.count
            : 0;

    els.summary.textContent =
        plural(state.result.memberCount, 'Mitglied', 'Mitglieder') +
        ' und ' +
        plural(count, 'Interessent', 'Interessenten');
}


// ======================================================
// RENDER: HINWEISE
// ======================================================

function renderNotices() {

    var notices =
        [];

    var needsChecklists =
        promoNeedsChecklists();


    if (state.rest === 'unauthorized') {

        notices.push({
            kind: 'warn',
            text:
                '<strong>Fortbildungen und Listenlimits fehlen noch.</strong> ' +
                'Trello gibt abgehakte Checklisten-Punkte und die Belegung der Spalten nur mit deiner Erlaubnis heraus (einmalig, nur lesen).' +
                (needsChecklists ? ' Bis dahin gilt jede Fortbildung als nicht geprüft.' : ''),
            action: 'Trello-Zugriff erlauben'
        });
    }


    if (state.rest === 'no-key') {

        notices.push({
            kind: 'warn',
            text:
                '<strong>Kein Trello API-Key eingetragen.</strong> ' +
                'Ohne <code>CT_TRELLO_APP_KEY</code> in config.js können Fortbildungen und Listenlimits nicht gelesen werden.'
        });
    }


    if (state.rest === 'error') {

        notices.push({
            kind: 'error',
            text:
                '<strong>Trello-Daten konnten nicht geladen werden:</strong> ' +
                h(state.restError || 'Unbekannter Fehler'),
            action: 'Zugriff neu erlauben'
        });
    }


    if (state.promo && state.promo.isDefault) {

        notices.push({
            kind: 'info',
            text:
                'Es gelten die Standard-Kriterien (7 Tage Wartezeit, kein Strike, Fortbildungen). ' +
                'Anpassen unter CT Fields im Tab Beförderungskriterien.'
        });
    }


    var unknown = {};
    var unconfigured = {};
    var unreadable = 0;

    state.result.items.forEach(function (item) {

        if (!item.promotion) {
            return;
        }

        item.promotion.unknownTags.forEach(function (name) {
            unknown[name] = true;
        });

        item.promotion.unconfiguredItems.forEach(function (name) {
            unconfigured[name] = true;
        });

        if (item.promotion.checklistUnreadable) {
            unreadable++;
        }
    });


    if (Object.keys(unconfigured).length) {

        notices.push({
            kind: 'warn',
            text:
                'Neue Fortbildungen ohne Zuordnung: ' +
                Object.keys(unconfigured).map(function (name) {
                    return '<strong>' + h(name) + '</strong>';
                }).join(', ') +
                '. Sie zählen vorerst nach der „(ab …)“-Regel. Zuordnen unter CT Fields im Tab Beförderungskriterien.'
        });
    }


    if (Object.keys(unknown).length) {

        notices.push({
            kind: 'warn',
            text:
                'Unbekannte Rang-Kürzel in Checklisten: ' +
                Object.keys(unknown).map(function (name) {
                    return '<strong>(ab ' + h(name) + ')</strong>';
                }).join(', ') +
                '. Diese Punkte zählen vorerst als Pflicht.'
        });
    }


    if (unreadable && state.rest === 'ok') {

        notices.push({
            kind: 'warn',
            text:
                'Bei ' + plural(unreadable, 'Karte', 'Karten') +
                ' konnten die Checklisten-Punkte nicht gelesen werden. Sie gelten als blockiert.'
        });
    }


    els.notices.innerHTML =
        notices.map(function (notice) {

            return (
                '<div class="notice ' + notice.kind + '">' +
                    '<p>' + notice.text + '</p>' +
                    (
                        notice.action
                            ? '<button class="btn btn-small" type="button" data-action="authorize">' +
                                h(notice.action) + '</button>'
                            : ''
                    ) +
                '</div>'
            );

        }).join('');
}


els.notices.addEventListener('click', function (event) {

    var button =
        event.target.closest('[data-action="authorize"]');

    if (!button || !window.CT_TRELLO_APP_KEY) {
        return;
    }


    button.disabled = true;
    button.textContent = 'Warte auf Trello…';


    // Muss direkt aus dem Klick kommen, sonst blockiert der Browser das Popup
    ctRestAuthorize(t)

    .then(function () {
        return load({ silent: true });
    })

    .catch(function (error) {

        console.error(
            'CT Dashboard Authorize Error:',
            error
        );

        button.disabled = false;
        button.textContent = 'Abgebrochen. Erneut versuchen';
    });
});


// ======================================================
// RENDER: KENNZAHLEN
// ======================================================

function renderFacts() {

    var items =
        state.result.items;


    function count(filter) {

        return items.filter(function (item) {
            return matchesFilter(item, filter);
        }).length;
    }


    var expired =
        items.filter(function (item) {
            return item.testStatus && item.testStatus.id === 'expired';
        }).length;


    var facts = [
        { filter: 'all', kind: 'info', value: state.result.memberCount, label: 'Mitglieder', always: true },
        { filter: 'ready', kind: 'ready', value: count('ready'), label: 'Beförderung möglich' },
        { filter: 'full', kind: 'full', value: count('full'), label: 'bereit, Rang voll' },
        { filter: 'waiting', kind: 'wait', value: count('waiting'), label: 'bald möglich' },
        { filter: 'test', kind: expired ? 'block' : 'wait', value: count('test'),
            label: expired ? 'Testzeiten, ' + expired + ' abgelaufen' : (count('test') === 1 ? 'Testzeit läuft' : 'Testzeiten laufen') },
        { filter: 'issues', kind: 'block', value: count('issues'), label: 'mit Datenfehlern' }
    ];


    els.facts.innerHTML =
        facts
            .filter(function (fact) {
                return fact.always || fact.value > 0;
            })
            .map(function (fact) {

                return (
                    '<button type="button" class="fact ' + fact.kind + '" data-filter="' + fact.filter + '"' +
                    ' aria-pressed="' + (state.filter === fact.filter && !state.rankFilter ? 'true' : 'false') + '">' +
                        '<strong>' + fact.value + '</strong>' +
                        '<span>' + h(fact.label) + '</span>' +
                    '</button>'
                );

            }).join('');
}


els.facts.addEventListener('click', function (event) {

    var button =
        event.target.closest('[data-filter]');

    if (!button) {
        return;
    }

    state.rankFilter = null;

    setFilter(button.getAttribute('data-filter'), true);
});


// ======================================================
// RENDER: RANGLEITER
// ======================================================

var PIP_LIMIT = 12;


function renderLadder() {

    els.ladder.innerHTML =
        state.ladder.map(function (rung) {

            var limit = rung.limit;
            var count = rung.count;

            var over = limit != null && count > limit;
            var full = limit != null && count >= limit;


            // ---------- Belegung ----------

            var capacity = '';

            if (limit != null && limit <= PIP_LIMIT) {

                var pips = [];

                for (var i = 0; i < Math.max(limit, count); i++) {

                    pips.push(
                        '<span class="pip' +
                        (i >= count ? ' empty' : '') +
                        (i >= limit ? ' over' : '') +
                        '"></span>'
                    );
                }

                capacity = '<span class="pips" aria-hidden="true">' + pips.join('') + '</span>';

            } else if (limit != null) {

                capacity =
                    '<span class="meter" aria-hidden="true"><span style="width:' +
                    Math.min(100, Math.round(count / limit * 100)) +
                    '%"></span></span>';
            }


            var countText =
                limit != null
                    ? count + '/' + limit
                    : String(count);


            // ---------- Anwärter auf diese Stufe ----------

            var tags = [];

            if (rung.ready.length) {
                tags.push(tag(plural(rung.ready.length, 'Anwärter', 'Anwärter') + ' bereit', 'ready'));
            }

            if (rung.full.length) {
                tags.push(tag(plural(rung.full.length, 'Anwärter', 'Anwärter') + ' ohne Platz', 'full'));
            }

            if (rung.waiting.length) {
                tags.push(tag(rung.waiting.length + ' bald', 'wait'));
            }

            if (over) {
                tags.push(tag((count - limit) + ' über Limit', 'block'));
            } else if (full && limit != null && rung.rankId !== 'private-first-class') {
                tags.push(tag('voll', 'full'));
            } else if (limit != null && rung.ready.length > limit - count) {
                tags.push(tag(plural(limit - count, 'Platz', 'Plätze') + ' frei', 'info'));
            }


            var label =
                rung.label + ': ' + countText +
                (limit != null ? ' belegt' : ' Karten');


            return (
                '<li class="rung">' +
                    '<button type="button" class="rung-btn" data-rank="' + h(rung.rankId) + '"' +
                    ' style="--rank-color:' + h(rung.color) + '"' +
                    ' aria-pressed="' + (state.rankFilter === rung.rankId ? 'true' : 'false') + '"' +
                    ' aria-label="' + h(label) + '">' +
                        '<span class="rung-dot"></span>' +
                        '<span class="rung-name">' + h(rung.label) + '</span>' +
                        '<span class="rung-count' + (over ? ' is-over' : full ? ' is-full' : '') + '">' + countText + '</span>' +
                        capacity +
                        '<span class="rung-tags">' + tags.join('') + '</span>' +
                    '</button>' +
                '</li>'
            );

        }).join('');
}


els.ladder.addEventListener('click', function (event) {

    var button =
        event.target.closest('[data-rank]');

    if (!button) {
        return;
    }

    var rank =
        button.getAttribute('data-rank');

    state.rankFilter =
        state.rankFilter === rank
            ? null
            : rank;

    state.filter = 'all';

    render();
});


// ======================================================
// RENDER: UNTEREINHEITEN
// ======================================================

function renderUnits() {

    var units =
        (state.result.units || []).filter(function (unit) {
            return unit.count > 0;
        });

    if (!units.length) {

        els.units.hidden = true;

        return;
    }


    els.units.hidden = false;


    var max =
        Math.max.apply(null, units.map(function (unit) {
            return unit.count;
        }));


    els.units.innerHTML =
        '<h3>Untereinheiten</h3>' +
        units.map(function (unit) {

            return (
                '<div class="unit-row" style="--rank-color:' + h(getCtColorHex(unit.color)) + '">' +
                    '<span>' + h(unit.label) + '</span>' +
                    '<span class="meter"><span style="width:' + Math.round(unit.count / max * 100) + '%"></span></span>' +
                    '<b>' + unit.count + '</b>' +
                '</div>'
            );

        }).join('');
}


// ======================================================
// RENDER: ZU ERLEDIGEN
// ======================================================

var GROUP_LIMIT = 6;


function promotionStep(promotion) {

    return (
        '<span class="step">' + h(promotion.fromLabel) +
        '<span class="arrow" aria-label="zu">→</span>' + h(promotion.toLabel) + '</span>'
    );
}


function entry(item, what, tags, detail) {

    return (
        '<div class="entry" role="button" tabindex="0" data-card="' + h(item.card.id) + '">' +
            '<span class="entry-name">' + h(item.card.name) +
                (item.ctId ? '<span class="entry-id">' + h(item.ctId) + '</span>' : '') +
            '</span>' +
            '<span class="entry-what">' + what +
                (detail ? '<span class="entry-detail">' + detail + '</span>' : '') +
            '</span>' +
            '<span class="entry-tags">' + tags.join('') + '</span>' +
        '</div>'
    );
}


function testText(item) {

    var status = item.testStatus;
    var days = Math.abs(status.days);

    if (status.id === 'expired') {
        return 'seit ' + plural(days, 'Tag', 'Tagen') + ' abgelaufen';
    }

    if (days === 0) {
        return 'endet heute';
    }

    return 'endet in ' + plural(days, 'Tag', 'Tagen');
}


function renderQueue() {

    var items =
        state.result.items.filter(matchesSearch);


    function byStatus(status) {

        return items.filter(function (item) {
            return item.promotion && item.promotion.status === status;
        });
    }


    var groups = [];


    // ---------- Beförderung möglich ----------

    groups.push({
        id: 'ready',
        kind: 'ready',
        title: 'Beförderung möglich',
        copy: true,
        items: byStatus('ready').sort(sortByRankDesc),
        row: function (item) {

            var promotion = item.promotion;

            return entry(
                item,
                promotionStep(promotion),
                [tag(promotion.earliest ? 'seit ' + shortDate(promotion.earliest) : 'jetzt', 'ready')]
            );
        }
    });


    // ---------- Bereit, Rang voll ----------

    groups.push({
        id: 'full',
        kind: 'full',
        title: 'Bereit, aber Zielrang voll',
        items: byStatus('full').sort(sortByRankDesc),
        row: function (item) {

            var promotion = item.promotion;

            var full = promotion.reasons.find(function (reason) {
                return reason.type === 'full';
            });

            return entry(
                item,
                promotionStep(promotion),
                [tag(full ? full.text : 'Rang voll', 'full')]
            );
        }
    });


    // ---------- Testzeit abgelaufen / endet bald ----------

    var tests =
        items.filter(function (item) {
            return item.testStatus && item.testStatus.id !== 'running';
        }).sort(function (a, b) {
            return a.testStatus.days - b.testStatus.days;
        });

    groups.push({
        id: 'test',
        kind: 'block',
        title: 'Testzeit abgelaufen oder endet bald',
        items: tests,
        row: function (item) {

            return entry(
                item,
                h(rankLabel(item.rankId) || item.list.name) + ', Testzeit bis ' + h(formatDate(item.values.testUntil)),
                [tag(testText(item), item.testStatus.id === 'expired' ? 'block' : 'wait')]
            );
        }
    });


    // ---------- Bald möglich ----------

    groups.push({
        id: 'waiting',
        kind: 'wait',
        title: 'Bald beförderbar',
        copy: false,
        items: byStatus('waiting').sort(function (a, b) {
            return a.promotion.earliest.localeCompare(b.promotion.earliest);
        }),
        row: function (item) {

            var promotion = item.promotion;

            var tags = [tag('ab ' + shortDate(promotion.earliest), 'wait')];

            promotion.reasons.forEach(function (reason) {

                if (reason.type === 'test') tags.push(tag(reason.text, 'info'));
                if (reason.type === 'full') tags.push(tag(reason.text, 'full'));
            });

            return entry(item, promotionStep(promotion), tags);
        }
    });


    // ---------- Datenfehler ----------

    groups.push({
        id: 'issues',
        kind: 'info',
        title: 'Daten prüfen',
        copyIssues: true,
        items: items.filter(function (item) {
            return dataProblems(item).length > 0;
        }).sort(function (a, b) {
            return getItemPriority(b) - getItemPriority(a);
        }),
        row: function (item) {

            var problems = dataProblems(item);

            return entry(
                item,
                h(rankLabel(item.rankId) || item.list.name),
                problems.slice(0, 3).map(function (problem) {
                    return tag(problem.text, problem.severity === 'error' ? 'block' : problem.severity === 'warning' ? 'wait' : '');
                }).concat(problems.length > 3 ? [tag('+' + (problems.length - 3))] : [])
            );
        }
    });


    var visible =
        groups.filter(function (group) {
            return group.items.length > 0;
        });


    var blocked =
        byStatus('blocked').length;


    var open =
        visible.reduce(function (sum, group) {
            return sum + group.items.length;
        }, 0);


    els.queueSummary.textContent =
        open
            ? plural(open, 'Eintrag', 'Einträge') + (state.search ? ' passend zur Suche' : '')
            : '';


    if (!visible.length) {

        els.queue.innerHTML =
            '<div class="queue-empty">' +
            (state.search
                ? 'Keine offenen Punkte zu „' + h(state.search) + '“.'
                : 'Nichts offen. Keine Beförderung fällig, keine Testzeit läuft ab, alle Daten sind vollständig.') +
            '</div>';

    } else {

        els.queue.innerHTML =
            visible.map(function (group) {

                var expanded = !!state.expanded[group.id];

                var shown =
                    expanded
                        ? group.items
                        : group.items.slice(0, GROUP_LIMIT);

                var rest =
                    group.items.length - shown.length;

                return (
                    '<div class="queue-group ' + group.kind + '">' +
                        '<div class="group-head">' +
                            '<h3>' + h(group.title) + ' <span class="count">' + group.items.length + '</span></h3>' +
                            (group.copy ? '<button type="button" class="btn btn-small" data-copy="promotions">Für Discord kopieren</button>' : '') +
                            (group.copyIssues ? '<button type="button" class="btn btn-small" data-copy="issues">Für Discord kopieren</button>' : '') +
                        '</div>' +
                        shown.map(group.row).join('') +
                        (rest > 0
                            ? '<button type="button" class="more" data-expand="' + group.id + '">Alle ' + group.items.length + ' anzeigen</button>'
                            : expanded && group.items.length > GROUP_LIMIT
                                ? '<button type="button" class="more" data-expand="' + group.id + '">Weniger anzeigen</button>'
                                : '') +
                    '</div>'
                );

            }).join('');
    }


    if (blocked) {

        els.queue.innerHTML +=
            '<div class="queue-foot">' +
                plural(blocked, 'Anwärter ist', 'Anwärter sind') + ' blockiert, etwa durch Strike oder offene Fortbildungen. ' +
                '<button type="button" class="more" data-filter="blocked">Gründe in der Personalliste ansehen</button>' +
            '</div>';
    }
}


els.queue.addEventListener('click', function (event) {

    var expand =
        event.target.closest('[data-expand]');

    if (expand) {

        var id = expand.getAttribute('data-expand');

        state.expanded[id] = !state.expanded[id];

        renderQueue();

        return;
    }


    var filter =
        event.target.closest('[data-filter]');

    if (filter) {

        state.rankFilter = null;

        setFilter(filter.getAttribute('data-filter'), true);

        return;
    }


    var copy =
        event.target.closest('[data-copy]');

    if (copy) {

        var text =
            copy.getAttribute('data-copy') === 'issues'
                ? buildDiscordIssueText(
                    state.result.issues.filter(function (item) {
                        return dataProblems(item).length > 0 && matchesSearch(item);
                    })
                )
                : buildPromotionText();

        copyText(text)
            .then(function () { flash(copy, 'Kopiert'); })
            .catch(function () { flash(copy, 'Kopieren fehlgeschlagen'); });

        return;
    }


    var card =
        event.target.closest('[data-card]');

    if (card) {
        openCardById(card.getAttribute('data-card'));
    }
});


els.queue.addEventListener('keydown', function (event) {

    if (event.key !== 'Enter' && event.key !== ' ') {
        return;
    }

    var card =
        event.target.closest('.entry[data-card]');

    if (card) {

        event.preventDefault();

        openCardById(card.getAttribute('data-card'));
    }
});


function flash(button, text) {

    var original =
        button.textContent;

    button.textContent = text;

    setTimeout(function () {
        button.textContent = original;
    }, 1600);
}


function openCardById(cardId) {

    var item =
        state.result.items.find(function (entry) {
            return entry.card.id === cardId;
        });

    if (item) {
        openCard(item.card);
    }
}


function rankIndexOf(item) {

    var field =
        getField(state.schema, 'rank');

    return field
        ? (field.options || []).findIndex(function (option) {
            return option.id === item.rankId;
        })
        : -1;
}


function sortByRankDesc(a, b) {

    return (
        rankIndexOf(b) - rankIndexOf(a) ||
        String(a.card.name).localeCompare(String(b.card.name), 'de')
    );
}


// ======================================================
// DISCORD-TEXT: BEFÖRDERUNGEN
// ======================================================

function buildPromotionText() {

    var items =
        state.result.items.filter(function (item) {
            return item.promotion && matchesSearch(item);
        });


    function group(status) {

        return items.filter(function (item) {
            return item.promotion.status === status;
        }).sort(sortByRankDesc);
    }


    function step(item) {
        return abbr(item.promotion.fromId) + ' → ' + abbr(item.promotion.toId);
    }


    var lines = [];

    var ready = group('ready');
    var full = group('full');
    var waiting = group('waiting').sort(function (a, b) {
        return a.promotion.earliest.localeCompare(b.promotion.earliest);
    });


    if (ready.length) {

        lines.push('**Beförderung möglich (' + ready.length + ')**');

        ready.forEach(function (item) {
            lines.push('• ' + item.card.name + ' – ' + step(item));
        });
    }


    if (full.length) {

        if (lines.length) lines.push('');

        lines.push('**Bereit, aber Zielrang voll (' + full.length + ')**');

        full.forEach(function (item) {

            var reason = item.promotion.reasons.find(function (r) {
                return r.type === 'full';
            });

            lines.push('• ' + item.card.name + ' – ' + step(item) + (reason ? ' (' + reason.text + ')' : ''));
        });
    }


    if (waiting.length) {

        if (lines.length) lines.push('');

        lines.push('**Demnächst möglich (' + waiting.length + ')**');

        waiting.forEach(function (item) {
            lines.push('• ' + item.card.name + ' – ' + step(item) + ' (ab ' + shortDate(item.promotion.earliest) + ')');
        });
    }


    return lines.join('\n') || 'Aktuell ist keine Beförderung möglich.';
}


// ======================================================
// RENDER: PERSONALLISTE
// ======================================================

function renderRosterFilters() {

    var chips =
        FILTERS.map(function (filter) {

            return (
                '<button type="button" class="chip" data-filter="' + filter.id + '"' +
                ' aria-pressed="' + (state.filter === filter.id && !state.rankFilter ? 'true' : 'false') + '">' +
                h(filter.label) +
                '</button>'
            );
        });


    if (state.rankFilter) {

        var rung =
            state.ladder.find(function (item) {
                return item.rankId === state.rankFilter;
            });

        chips.push(
            '<button type="button" class="chip" data-clear-rank aria-pressed="true" title="Rangfilter entfernen">' +
            h(rung ? rung.label : state.rankFilter) + ' ✕</button>'
        );
    }


    els.rosterFilters.innerHTML =
        chips.join('');
}


els.rosterFilters.addEventListener('click', function (event) {

    if (event.target.closest('[data-clear-rank]')) {

        state.rankFilter = null;

        render();

        return;
    }


    var chip =
        event.target.closest('[data-filter]');

    if (chip) {

        state.rankFilter = null;

        setFilter(chip.getAttribute('data-filter'), false);
    }
});


function promotionCell(item) {

    var promotion =
        item.promotion;

    if (!promotion) {
        return '<span class="faint">–</span>';
    }


    var head = '';
    var sub = '';


    if (promotion.status === 'ready') {
        head = tag('möglich', 'ready');
    }

    if (promotion.status === 'full') {

        var full = promotion.reasons.find(function (r) {
            return r.type === 'full';
        });

        head = tag('Rang voll', 'full', full ? full.text : '');
        sub = full ? full.text : '';
    }

    if (promotion.status === 'waiting') {

        head = tag('ab ' + shortDate(promotion.earliest), 'wait');

        sub = promotion.reasons
            .filter(function (r) { return r.type === 'test' || r.type === 'full'; })
            .map(function (r) { return r.text; })
            .join(', ');
    }

    if (promotion.status === 'blocked') {

        var blocking =
            promotion.reasons.filter(function (r) {
                return r.type !== 'wait' && r.type !== 'full';
            });

        head = blocking.map(function (r) {
            return tag(r.type === 'strike' ? 'Strike: ' + r.text : r.text, r.type === 'test' ? 'info' : 'block');
        }).join(' ');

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

    var status =
        item.testStatus;

    if (!status) {
        return '<span class="faint">–</span>';
    }

    if (status.id === 'running') {
        return tag('bis ' + shortDate(item.values.testUntil), 'info');
    }

    return tag(testText(item), status.id === 'expired' ? 'block' : 'wait', 'Testzeit bis ' + formatDate(item.values.testUntil));
}


function renderRoster() {

    var items =
        state.result.items.filter(function (item) {

            return (
                matchesSearch(item) &&
                matchesFilter(item, state.filter) &&
                (!state.rankFilter || item.list.normalized === rungList(state.rankFilter))
            );
        });


    if (!items.length) {

        els.roster.innerHTML =
            '<tr><td colspan="7" class="roster-empty">' +
            (state.search
                ? 'Niemand passt zu „' + h(state.search) + '“ und dem gewählten Filter.'
                : 'Niemand passt zum gewählten Filter.') +
            ' <button type="button" class="more" data-reset>Filter zurücksetzen</button>' +
            '</td></tr>';

        return;
    }


    var rows = [];


    state.ladder.forEach(function (rung) {

        var members =
            items.filter(function (item) {
                return item.list.normalized === rung.listNormalized;
            }).sort(function (a, b) {
                return String(a.card.name).localeCompare(String(b.card.name), 'de');
            });

        if (!members.length) {
            return;
        }


        rows.push(
            '<tr class="rank-row"><td colspan="7">' +
                '<h3 style="--rank-color:' + h(rung.color) + '"><span class="swatch"></span>' + h(rung.label) +
                ' <span class="count">' + (rung.limit != null ? rung.count + '/' + rung.limit : rung.count) + '</span></h3>' +
            '</td></tr>'
        );


        members.forEach(function (item) {

            var since =
                daysSince(item.values.promotion);

            var unit =
                optionLabel('unit', item.values.unit);

            var problems =
                dataProblems(item);


            rows.push(
                '<tr class="person" tabindex="0" data-card="' + h(item.card.id) + '">' +
                    '<td><span class="cell-name">' + h(item.card.name) + '</span>' +
                        (item.ctId ? '<span class="cell-sub">' + h(item.ctId) + '</span>' : '') + '</td>' +
                    '<td><span class="swatch" style="--rank-color:' + h(rankColor(item.rankId)) + '"></span> ' +
                        (h(rankLabel(item.rankId)) || '<span class="faint">fehlt</span>') + '</td>' +
                    '<td class="col-optional">' + (h(unit) || '<span class="faint">–</span>') + '</td>' +
                    '<td class="col-optional">' +
                        (item.values.promotion
                            ? h(formatDate(item.values.promotion)) +
                                (since != null ? '<span class="cell-sub">' + (since === 0 ? 'heute' : 'vor ' + plural(since, 'Tag', 'Tagen')) + '</span>' : '')
                            : '<span class="faint">–</span>') +
                    '</td>' +
                    '<td>' + testCell(item) + '</td>' +
                    '<td>' + promotionCell(item) + '</td>' +
                    '<td><div class="cell-tags">' +
                        (problems.length
                            ? problems.map(function (problem) {
                                return tag(problem.text, problem.severity === 'error' ? 'block' : problem.severity === 'warning' ? 'wait' : '');
                            }).join('')
                            : '<span class="faint">–</span>') +
                    '</div></td>' +
                '</tr>'
            );
        });
    });


    els.roster.innerHTML =
        rows.join('');
}


function rungList(rankId) {

    var rung =
        state.ladder.find(function (item) {
            return item.rankId === rankId;
        });

    return rung
        ? rung.listNormalized
        : null;
}


els.roster.addEventListener('click', function (event) {

    if (event.target.closest('[data-reset]')) {

        state.filter = 'all';
        state.rankFilter = null;
        state.search = '';
        els.search.value = '';

        render();

        return;
    }


    var row =
        event.target.closest('[data-card]');

    if (row) {
        openCardById(row.getAttribute('data-card'));
    }
});


els.roster.addEventListener('keydown', function (event) {

    if (event.key !== 'Enter') {
        return;
    }

    var row =
        event.target.closest('[data-card]');

    if (row) {
        openCardById(row.getAttribute('data-card'));
    }
});


// ======================================================
// SUCHE
// ======================================================

var searchTimer = null;

els.search.addEventListener('input', function () {

    clearTimeout(searchTimer);

    searchTimer = setTimeout(function () {

        state.search = els.search.value;

        render();

    }, 120);
});


// ======================================================
// LADEN
// ======================================================

function load(options) {

    options = options || {};


    if (state.loading) {
        return Promise.resolve();
    }


    state.loading = true;

    els.refresh.disabled = true;


    if (!state.result) {

        els.loading.hidden = false;
        els.content.hidden = true;
    }


    var cards = [];
    var lists = [];


    return Promise.all([

        t.get('board', 'shared', 'ctSchema', null),

        t.cards('id', 'name', 'idList', 'url', 'shortLink', 'labels', 'checklists', 'badges'),

        t.lists('id', 'name'),

        t.get('board', 'shared', 'ctPromo', null),

        t.board('labels').catch(function () {
            return { labels: [] };
        })

    ])

    .then(function (values) {

        state.schema =
            ctDecodeSchema(values[0]);

        state.promo =
            ctDecodePromo(
                values[3],
                state.schema,
                (values[4] && values[4].labels) || []
            );

        state.abbrIndex =
            ctBuildAbbrIndex(state.promo);


        cards = values[1] || [];
        lists = values[2] || [];


        return loadRestData(cards).then(function () {
            return analyze(state.schema, cards, lists);
        });
    })

    .then(function (result) {

        state.ladder =
            buildLadder(result, cards, lists);

        state.result =
            result;

        state.lastUpdated =
            new Date();


        els.error.hidden = true;
        els.loading.hidden = true;
        els.content.hidden = false;

        els.updated.textContent =
            'Stand ' + formatTime(state.lastUpdated);


        render();
    })

    .catch(function (error) {

        console.error(
            'CT Dashboard Error:',
            error
        );

        els.loading.hidden = true;

        els.error.hidden = false;

        els.error.textContent =
            'Das CT Overview konnte nicht geladen werden: ' +
            (error.message || 'unbekannter Fehler') +
            '. Mit „Aktualisieren“ erneut versuchen.';

        if (state.result) {
            els.content.hidden = false;
        }
    })

    .then(function () {

        state.loading = false;

        els.refresh.disabled = false;
    });
}


els.refresh.addEventListener('click', function () {
    load({ silent: true });
});


// Automatisch aktualisieren, solange das Fenster sichtbar ist
setInterval(function () {

    if (!document.hidden) {
        load({ silent: true });
    }

}, AUTO_REFRESH_MS);


load();
