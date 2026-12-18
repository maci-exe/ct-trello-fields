var t =
    window.TrelloPowerUp.iframe();


// ======================================================
// ELEMENTE
// ======================================================

var fieldsGrid =
    document.getElementById(
        'fieldsGrid'
    );


var plausibilityWarning =
    document.getElementById(
        'plausibilityWarning'
    );


// Nicht "status" nennen: kollidiert global mit window.status
var statusEl =
    document.getElementById(
        'status'
    );


// ======================================================
// STATE
// ======================================================

var schema =
    null;


var storedValues =
    {};


var currentListName =
    '';


var canWrite =
    false;


var loaded =
    false;


var statusTimer =
    null;


// ======================================================
// KARTENDATEN
// ======================================================

function extractValues(data) {

    if (
        data &&
        data.v === 2 &&
        data.values
    ) {

        return Object.assign(
            {},
            data.values
        );

    }


    return Object.assign(
        {},
        data || {}
    );
}


// ======================================================
// FIELD FINDEN
// ======================================================

function getField(fieldId) {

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
                fieldId
            );

        }
    ) || null;
}


// ======================================================
// LISTENNAME NORMALISIEREN
// ======================================================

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

        .toLowerCase();
}


// ======================================================
// PLAUSIBILITÄTSCHECK
// ======================================================

function checkPlausibility() {

    var normalizedList =
        normalizeListName(
            currentListName
        );


    // ==================================================
    // LISTE -> ERWARTETER RANG
    // ==================================================

    /*
     * Prüfung nur von Interessenten
     * bis Commander.
     */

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
     * Außerhalb der relevanten Spalten
     * keine Plausibilitätswarnung.
     */

    if (
        !listRules[
            normalizedList
        ]
    ) {

        plausibilityWarning.style.display =
            'none';


        return;

    }


    // ==================================================
    // RANG -> POSITION
    // ==================================================

    /*
     * Private First Class hat
     * keine Positionsebene.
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


    var rankField =
        getField(
            'rank'
        );


    var positionField =
        getField(
            'position'
        );


    if (!rankField) {

        plausibilityWarning.style.display =
            'none';


        return;

    }


    var rank =
        ctNormalizeValue(
            rankField,
            storedValues.rank || ''
        );


    /*
     * Fehlender Rang:
     * keine Plausibilitätswarnung.
     */

    if (!rank) {

        plausibilityWarning.style.display =
            'none';


        return;

    }


    /*
     * Custom-Ränge / High General
     * werden ignoriert.
     */

    var isKnownRank =
        rank ===
        'private-first-class'

        ||

        !!positionRules[
            rank
        ];


    if (!isKnownRank) {

        plausibilityWarning.style.display =
            'none';


        return;

    }


    // ==================================================
    // 1. LISTE <-> RANG
    // ==================================================

    if (
        rank !==
        listRules[
            normalizedList
        ]
    ) {

        plausibilityWarning.style.display =
            'block';


        return;

    }


    // ==================================================
    // 2. RANG <-> POSITION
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
                storedValues.position || ''
            );


        if (
            position !==
            positionRules[
                rank
            ]
        ) {

            plausibilityWarning.style.display =
                'block';


            return;

        }

    }


    plausibilityWarning.style.display =
        'none';
}


// ======================================================
// FARBE SETZEN
// ======================================================

function setControlColor(
    control,
    color
) {

    var colors = [

        'light-gray',
        'red',
        'blue',
        'green',
        'purple',
        'orange',
        'yellow',
        'sky',
        'lime'

    ];


    colors.forEach(
        function (item) {

            control.classList.remove(
                'color-' +
                item
            );

        }
    );


    control.classList.add(
        'color-' +
        (
            color ||
            'light-gray'
        )
    );
}


// ======================================================
// STATUS
// ======================================================

function setStatus(
    text,
    resetAfter
) {

    clearTimeout(
        statusTimer
    );


    statusEl.textContent =
        text;


    if (resetAfter) {

        statusTimer =
            setTimeout(
                function () {

                    statusEl.textContent =
                        canWrite

                            ? 'Änderungen werden automatisch gespeichert.'

                            : 'Nur-Lese-Ansicht';

                },
                resetAfter
            );

    }
}


// ======================================================
// SPEICHERN
// ======================================================

function saveData() {

    if (
        !loaded ||
        !canWrite
    ) {

        return;

    }


    checkPlausibility();


    setStatus(
        'Speichere...'
    );


    return t.set(

        'card',

        'shared',

        'characterData',

        {
            v: 2,

            values:
                storedValues
        }

    ).then(
        function () {

            setStatus(
                'Gespeichert ✓',
                1200
            );

        }
    ).catch(
        function (error) {

            console.error(
                'CT Fields Save Error:',
                error
            );


            setStatus(
                'Fehler beim Speichern',
                2500
            );

        }
    );
}


// ======================================================
// SELECT
// ======================================================

function createSelect(
    field,
    currentValue
) {

    var select =
        document.createElement(
            'select'
        );


    var empty =
        document.createElement(
            'option'
        );


    empty.value =
        '';


    empty.textContent =
        '-- Keine Auswahl --';


    select.appendChild(
        empty
    );


    (
        field.options ||
        []
    ).forEach(
        function (option) {

            var element =
                document.createElement(
                    'option'
                );


            element.value =
                option.id;


            element.textContent =
                option.label;


            select.appendChild(
                element
            );

        }
    );


    var normalized =
        ctNormalizeValue(
            field,
            currentValue
        );


    /*
     * Alte gespeicherte Werte
     * weiterhin anzeigen.
     */

    if (
        normalized

        &&

        !(
            field.options ||
            []
        ).some(
            function (option) {

                return (
                    option.id ===
                    normalized
                );

            }
        )
    ) {

        var legacy =
            document.createElement(
                'option'
            );


        legacy.value =
            normalized;


        legacy.textContent =
            normalized +
            ' (Altwert)';


        select.appendChild(
            legacy
        );

    }


    select.value =
        normalized ||
        '';


    setControlColor(

        select,

        select.value

            ? ctGetValueColor(
                field,
                select.value
            )

            : 'light-gray'

    );


    select.addEventListener(
        'change',
        function () {

            var previous =
                storedValues[field.id] || '';

            var next =
                select.value;


            // Adjutant: erst prüfen, ob noch ein Platz frei ist
            if (
                field.id === 'adjutant' &&
                next &&
                next !== previous &&
                typeof window.ctHeadcountPlan === 'function'
            ) {

                select.disabled = true;
                hideSlotWarning();
                setStatus('Prüfe freie Adjutanten-Plätze...');

                checkAdjutantSlot(next).then(
                    function (full) {

                        select.disabled = false;

                        if (full) {

                            select.value = previous;

                            setControlColor(
                                select,
                                previous ? ctGetValueColor(field, previous) : 'light-gray'
                            );

                            showSlotWarning(
                                '⚠ ' + full.label + ' ist schon voll (' + (full.count - 1) + '/' + full.max + '). ' +
                                'Nicht gespeichert.'
                            );

                            setStatus('Nicht gespeichert', 4000);
                            return;
                        }

                        applySelect(field, select);
                    }
                ).catch(
                    function (error) {
                        // Prüfung fehlgeschlagen: nicht blockieren
                        console.warn('CT Fields Adjutanten-Prüfung:', error);
                        select.disabled = false;
                        applySelect(field, select);
                    }
                );

                return;
            }


            applySelect(field, select);
        }
    );


    return select;
}


function applySelect(field, select) {

    hideSlotWarning();

    (function () {

            storedValues[
                field.id
            ] =
                select.value;


            setControlColor(

                select,

                select.value

                    ? ctGetValueColor(
                        field,
                        select.value
                    )

                    : 'light-gray'

            );


            checkPlausibility();


            saveData();

    })();
}


// ======================================================
// ADJUTANTEN-PLÄTZE
// ======================================================

/*
 * Rechnet mit derselben Logik wie die Karten in "Adjutanten"
 * (headcount.js), ob die gewählte Gruppe danach überbelegt wäre.
 * Rückgabe: Eintrag { label, count, max } wenn voll, sonst null.
 */
function checkAdjutantSlot(optionId) {

    return Promise.all([
        t.cards('id', 'name', 'idList'),
        t.lists('id', 'name'),
        t.card('id')
    ]).then(function (data) {

        var cards = data[0] || [];
        var lists = data[1] || [];
        var me = data[2] || {};

        return Promise.all(cards.map(function (card) {
            return t.get(card.id, 'shared', 'characterData', {}).then(function (stored) {
                return [card.id, extractValues(stored)];
            });
        })).then(function (pairs) {

            var values = {};

            pairs.forEach(function (pair) {
                values[pair[0]] = pair[1] || {};
            });

            var mine = {};
            Object.keys(values[me.id] || {}).forEach(function (key) { mine[key] = values[me.id][key]; });
            Object.keys(storedValues).forEach(function (key) { mine[key] = storedValues[key]; });
            mine.adjutant = optionId;
            values[me.id] = mine;

            var entry = window.ctHeadcountPlan(cards, lists, values, schema).find(function (item) {
                return item.kind === 'adjutant:' + optionId;
            });

            return entry && entry.max && entry.count > entry.max ? entry : null;
        });
    });
}


function showSlotWarning(text) {

    var box = document.getElementById('slotWarning');

    if (box) {
        box.textContent = text;
        box.style.display = 'block';
    }
}


function hideSlotWarning() {

    var box = document.getElementById('slotWarning');

    if (box) {
        box.style.display = 'none';
    }
}


// ======================================================
// TEXT / DATUM
// ======================================================

function createInput(
    field,
    currentValue
) {

    var input =
        document.createElement(
            'input'
        );


    input.type =
        field.type ===
        'date'

            ? 'date'

            : 'text';


    input.value =
        currentValue ||
        '';


    setControlColor(

        input,

        input.value
            ? field.color
            : 'light-gray'

    );


    input.addEventListener(
        'input',
        function () {

            setControlColor(

                input,

                input.value
                    ? field.color
                    : 'light-gray'

            );

        }
    );


    input.addEventListener(
        'change',
        function () {

            storedValues[
                field.id
            ] =
                input.value.trim();


            saveData();

        }
    );


    if (
        field.type ===
        'text'
    ) {

        input.addEventListener(
            'keydown',
            function (event) {

                if (
                    event.key ===
                    'Enter'
                ) {

                    event.preventDefault();

                    input.blur();

                }

            }
        );

    }


    return input;
}


// ======================================================
// FIELD RENDERN
// ======================================================

function renderField(field) {

    var wrapper =
        document.createElement(
            'div'
        );


    wrapper.className =
        'field';


    var label =
        document.createElement(
            'label'
        );


    label.textContent =
        field.label;


    label.title =
        field.label;


    var currentValue =
        storedValues[
            field.id
        ] || '';


    var control;


    if (
        field.type ===
        'select'
    ) {

        control =
            createSelect(
                field,
                currentValue
            );

    } else {

        control =
            createInput(
                field,
                currentValue
            );

    }


    control.disabled =
        !canWrite;


    wrapper.appendChild(
        label
    );


    wrapper.appendChild(
        control
    );


    fieldsGrid.appendChild(
        wrapper
    );
}


// ======================================================
// LADEN
// ======================================================

t.render(
    function () {

        loaded =
            false;


        canWrite =
            t.memberCanWriteToModel(
                'card'
            );


        return Promise.all([

            t.get(
                'board',
                'shared',
                'ctSchema',
                null
            ),

            t.get(
                'card',
                'shared',
                'characterData',
                {}
            ),

            t.list(
                'name'
            )

        ]).then(
            function (values) {

                schema =
                    ctDecodeSchema(
                        values[0]
                    );


                storedValues =
                    extractValues(
                        values[1]
                    );


                currentListName =
                    values[2] &&
                    values[2].name

                        ? values[2].name

                        : '';


                fieldsGrid.innerHTML =
                    '';


                (
                    schema.fields ||
                    []
                ).forEach(
                    renderField
                );


                checkPlausibility();


                statusEl.textContent =
                    canWrite

                        ? 'Änderungen werden automatisch gespeichert.'

                        : 'Nur-Lese-Ansicht';


                loaded =
                    true;


                return t.sizeTo(
                    '#ctFields'
                );

            }
        ).catch(
            function (error) {

                console.error(
                    'CT Fields Load Error:',
                    error
                );


                statusEl.textContent =
                    'CT Fields konnten nicht geladen werden.';

            }
        );

    }
);
