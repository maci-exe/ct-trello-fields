// appKey für t.getRestApi() (Fortbildungen aus den Checklisten lesen)
var t = window.TrelloPowerUp.iframe(

    window.CT_TRELLO_APP_KEY

        ? {
            appKey: window.CT_TRELLO_APP_KEY,
            appName: window.CT_TRELLO_APP_NAME || 'CT Fields'
        }

        : undefined
);


// ======================================================
// DOM
// ======================================================

var fieldsContainer =
    document.getElementById('fieldsContainer');

var addFieldButton =
    document.getElementById('addFieldButton');

var defaultsButton =
    document.getElementById('defaultsButton');

var saveButton =
    document.getElementById('saveButton');

/*
 * Nicht "status" nennen: kollidiert global mit window.status
 * (Browser-Eigenschaft, nimmt nur Strings) -> Anzeige blieb immer "Bereit".
 */
var statusEl =
    document.getElementById('status');

var sizeInfo =
    document.getElementById('sizeInfo');

var promoChecklistInput =
    document.getElementById('promoChecklist');

var promoLabelsContainer =
    document.getElementById('promoLabels');

var promoRanksContainer =
    document.getElementById('promoRanks');

var promoMatrixContainer =
    document.getElementById('promoMatrix');

var promoMatrixStatus =
    document.getElementById('promoMatrixStatus');


// ======================================================
// STATE
// ======================================================

var schema =
    ctGetDefaultSchema();

var boardSharedData = {};

var counter = 0;

var isDirty = false;

var openState = {};

var saveButtonTimer = null;

// Beförderungskriterien
var promo = null;

var boardLabels = [];

var activeTab = 'fields';

/*
 * Fortbildungen (Checklisten-Punkte) vom Board.
 * boardItems: null = noch nicht geladen
 * boardItemsState: 'loading' | 'ok' | 'unauthorized' | 'no-key' | 'error'
 */
var boardItems = null;

var boardItemsState = 'loading';

var boardItemsError = '';


// ======================================================
// HILFSFUNKTIONEN
// ======================================================

function createId(prefix) {

    counter++;

    return (
        prefix +
        '-' +
        Date.now().toString(36) +
        '-' +
        counter
    );
}


function getTypeLabel(type) {

    if (type === 'select') {
        return 'Auswahl';
    }

    if (type === 'date') {
        return 'Datum';
    }

    return 'Text';
}


function getColorLabel(value) {

    var match =
        CT_COLOR_OPTIONS.find(function (item) {
            return item.value === value;
        });

    return match
        ? match.label
        : value;
}


function getCssColor(value) {

    var colors = {

        'light-gray': '#555960',
        'red': '#8f2924',
        'blue': '#1f4f91',
        'green': '#236c4b',
        'purple': '#65479a',
        'orange': '#a95412',
        'yellow': '#856400',
        'sky': '#238297',
        'lime': '#596b2c'

    };

    return colors[value] || colors['light-gray'];
}


// ======================================================
// STATUS
// ======================================================

function setStatus(message, type) {

    statusEl.textContent = message;

    statusEl.className =
        'status-pill status-' +
        (type || 'neutral');
}


function setSaveButtonState(state) {

    clearTimeout(saveButtonTimer);

    saveButton.disabled = false;
    saveButton.classList.add('mod-primary');


    if (state === 'saving') {

        saveButton.textContent =
            'Speichere...';

        saveButton.disabled = true;

        return;
    }


    if (state === 'saved') {

        saveButton.textContent =
            'Gespeichert ✓';

        saveButtonTimer =
            setTimeout(function () {

                setSaveButtonState(
                    isDirty
                        ? 'dirty'
                        : 'default'
                );

            }, 1800);

        return;
    }


    if (state === 'dirty') {

        saveButton.textContent =
            'Änderungen speichern';

        return;
    }


    saveButton.textContent =
        'Einstellungen speichern';
}


function markDirty(message) {

    isDirty = true;

    setSaveButtonState('dirty');

    setStatus(
        message || 'Ungespeicherte Änderungen',
        'warning'
    );

    updateSizeInfo();
}


// ======================================================
// SCHEMA RECOVERY
// ======================================================

function rawSchemaHasFields(raw) {

    if (!raw) {
        return false;
    }


    // Kompaktes Schema
    if (
        raw.v === 2 &&
        Array.isArray(raw.f) &&
        raw.f.length > 0
    ) {
        return true;
    }


    // Unkomprimiertes Schema
    if (
        raw.version === 2 &&
        Array.isArray(raw.fields) &&
        raw.fields.length > 0
    ) {
        return true;
    }


    return false;
}


// Alte ctConfig-Struktur aus unserer früheren Version
// in das neue dynamische Schema umwandeln.

function migrateLegacyConfig(legacy) {

    if (
        !legacy ||
        typeof legacy !== 'object'
    ) {
        return null;
    }


    var hasSomething =
        Array.isArray(legacy.units) ||
        Array.isArray(legacy.ranks) ||
        Array.isArray(legacy.positions) ||
        Array.isArray(legacy.adjutants);


    if (!hasSomething) {
        return null;
    }


    function cloneOptions(items) {

        if (!Array.isArray(items)) {
            return [];
        }

        return items.map(function (item) {

            return {

                id:
                    item.id ||
                    createId('legacy-option'),

                label:
                    item.label ||
                    item.name ||
                    item.id ||
                    'Unbekannt',

                color:
                    item.color ||
                    'light-gray'

            };

        });
    }


    var fixed =
        legacy.fixedColors || {};


    return {

        version: 2,

        fields: [

            {
                id: 'unit',
                label: 'Untereinheit',
                type: 'select',
                color: 'light-gray',
                options:
                    cloneOptions(
                        legacy.units
                    )
            },

            {
                id: 'rank',
                label: 'Rang',
                type: 'select',
                color: 'light-gray',
                options:
                    cloneOptions(
                        legacy.ranks
                    )
            },

            {
                id: 'position',
                label: 'Position',
                type: 'select',
                color: 'light-gray',
                options:
                    cloneOptions(
                        legacy.positions
                    )
            },

            {
                id: 'adjutant',
                label: 'Adjutant',
                type: 'select',
                color: 'light-gray',
                options:
                    cloneOptions(
                        legacy.adjutants
                    )
            },

            {
                id: 'promotion',
                label: 'Letzte Beförderung',
                type: 'date',
                color:
                    fixed.promotion ||
                    'red',
                options: []
            },

            {
                id: 'testUntil',
                label: 'Testzeit',
                type: 'date',
                color:
                    fixed.testUntil ||
                    'yellow',
                options: []
            },

            {
                id: 'ctId',
                label: 'ID',
                type: 'text',
                color:
                    fixed.ctId ||
                    'light-gray',
                options: []
            }

        ]

    };
}


// ======================================================
// COLOR SELECT
// ======================================================

function createColorSelect(
    currentColor,
    callback
) {

    var select =
        document.createElement('select');

    select.className =
        'color-select';


    // Farbbalken links zeigt die gewählte Farbe
    function paint() {

        select.style.boxShadow =
            'inset 6px 0 0 ' + getCssColor(select.value);
    }


    CT_COLOR_OPTIONS.forEach(
        function (color) {

            var option =
                document.createElement('option');

            option.value =
                color.value;

            option.textContent =
                color.label;


            if (
                color.value ===
                currentColor
            ) {

                option.selected =
                    true;
            }


            select.appendChild(option);

        }
    );


    select.addEventListener(
        'change',
        function () {

            callback(select.value);

            paint();

            markDirty();

        }
    );


    paint();


    return select;
}


// ======================================================
// MOVE
// ======================================================

function moveItem(
    array,
    index,
    direction
) {

    var newIndex =
        index + direction;


    if (
        newIndex < 0 ||
        newIndex >= array.length
    ) {

        return false;
    }


    var old =
        array[index];


    array[index] =
        array[newIndex];


    array[newIndex] =
        old;


    return true;
}


// ======================================================
// GROUP
// ======================================================

function createGroup(labelText) {

    var wrapper =
        document.createElement('div');

    wrapper.className =
        'group';


    var label =
        document.createElement('label');

    label.textContent =
        labelText;


    wrapper.appendChild(label);


    return wrapper;
}


// ======================================================
// AUSWAHLOPTIONEN
// ======================================================

function renderOptions(
    field,
    container
) {

    var panel =
        document.createElement('div');

    panel.className =
        'options-panel';


    var head =
        document.createElement('div');

    head.className =
        'options-head';


    var text =
        document.createElement('div');


    var headline =
        document.createElement('h3');

    headline.textContent =
        'Auswahloptionen';


    var description =
        document.createElement('p');

    description.textContent =
        'Diese Optionen gehören zu "' +
        field.label +
        '".';


    text.appendChild(headline);
    text.appendChild(description);


    var add =
        document.createElement('button');

    add.type =
        'button';

    add.textContent =
        '+ Auswahloption';


    add.addEventListener(
        'click',
        function () {

            field.options.push({

                id:
                    createId('option'),

                label:
                    'Neue Option',

                color:
                    'light-gray'

            });


            openState[field.id] =
                true;


            render();


            markDirty(
                'Auswahloption hinzugefügt'
            );

        }
    );


    head.appendChild(text);
    head.appendChild(add);

    panel.appendChild(head);


    var list =
        document.createElement('div');

    list.className =
        'option-list';


    field.options.forEach(
        function (
            option,
            index
        ) {

            var row =
                document.createElement('div');

            row.className =
                'option-row';


            var name =
                document.createElement('input');

            name.type =
                'text';

            name.value =
                option.label;


            name.addEventListener(
                'input',
                function () {

                    option.label =
                        name.value;

                    markDirty();

                }
            );


            var color =
                createColorSelect(

                    option.color,

                    function (value) {

                        option.color =
                            value;

                    }

                );


            var actions =
                document.createElement('div');

            actions.className =
                'actions';


            var up =
                document.createElement('button');

            up.type =
                'button';

            up.textContent =
                '↑';


            up.addEventListener(
                'click',
                function () {

                    if (
                        moveItem(
                            field.options,
                            index,
                            -1
                        )
                    ) {

                        openState[field.id] =
                            true;

                        render();

                        markDirty(
                            'Auswahloption verschoben'
                        );
                    }

                }
            );


            var down =
                document.createElement('button');

            down.type =
                'button';

            down.textContent =
                '↓';


            down.addEventListener(
                'click',
                function () {

                    if (
                        moveItem(
                            field.options,
                            index,
                            1
                        )
                    ) {

                        openState[field.id] =
                            true;

                        render();

                        markDirty(
                            'Auswahloption verschoben'
                        );
                    }

                }
            );


            var remove =
                document.createElement('button');

            remove.type =
                'button';

            remove.textContent =
                '✕';


            remove.addEventListener(
                'click',
                function () {

                    field.options.splice(
                        index,
                        1
                    );


                    openState[field.id] =
                        true;


                    render();


                    markDirty(
                        'Auswahloption entfernt'
                    );

                }
            );


            actions.appendChild(up);
            actions.appendChild(down);
            actions.appendChild(remove);


            row.appendChild(name);
            row.appendChild(color);
            row.appendChild(actions);


            list.appendChild(row);

        }
    );


    panel.appendChild(list);

    container.appendChild(panel);
}


// ======================================================
// KATEGORIE
// ======================================================

function renderField(
    field,
    index
) {

    var details =
        document.createElement('details');

    details.className =
        'field-card';


    details.open =
        openState[field.id] !== undefined
            ? openState[field.id]
            : false;


    details.addEventListener(
        'toggle',
        function () {

            openState[field.id] =
                details.open;

        }
    );


    // SUMMARY

    var summary =
        document.createElement('summary');

    summary.className =
        'field-summary';


    var left =
        document.createElement('div');

    left.className =
        'summary-left';


    var title =
        document.createElement('div');

    title.className =
        'summary-title';

    title.textContent =
        field.label;


    var meta =
        document.createElement('div');

    meta.className =
        'summary-meta';


    var typeBadge =
        document.createElement('span');

    typeBadge.className =
        'meta-pill';

    typeBadge.textContent =
        getTypeLabel(
            field.type
        );


    meta.appendChild(typeBadge);


    if (
        field.type ===
        'select'
    ) {

        var count =
            document.createElement('span');

        count.className =
            'meta-pill';

        count.textContent =
            field.options.length +
            ' Optionen';

        meta.appendChild(count);
    }


    left.appendChild(title);
    left.appendChild(meta);


    var right =
        document.createElement('div');

    right.className =
        'summary-right';


    var colorDot =
        document.createElement('span');

    colorDot.className =
        'summary-color';

    colorDot.style.backgroundColor =
        getCssColor(
            field.color
        );


    var arrow =
        document.createElement('span');

    arrow.className =
        'summary-chevron';

    arrow.textContent =
        '›';


    right.appendChild(colorDot);
    right.appendChild(arrow);


    summary.appendChild(left);
    summary.appendChild(right);


    details.appendChild(summary);


    // BODY

    var body =
        document.createElement('div');

    body.className =
        'field-body';


    var grid =
        document.createElement('div');

    grid.className =
        'field-grid';


    // NAME

    var nameGroup =
        createGroup('Bezeichnung');


    var name =
        document.createElement('input');

    name.type =
        'text';

    name.value =
        field.label;


    name.addEventListener(
        'input',
        function () {

            field.label =
                name.value;

            title.textContent =
                name.value ||
                'Neue Kategorie';

            markDirty();

        }
    );


    nameGroup.appendChild(name);

    grid.appendChild(nameGroup);


    // TYP

    var typeGroup =
        createGroup('Feldtyp');


    var type =
        document.createElement('select');


    [
        ['select', 'Auswahl'],
        ['text', 'Text'],
        ['date', 'Datum']

    ].forEach(
        function (entry) {

            var option =
                document.createElement(
                    'option'
                );

            option.value =
                entry[0];

            option.textContent =
                entry[1];


            if (
                entry[0] ===
                field.type
            ) {

                option.selected =
                    true;
            }


            type.appendChild(option);

        }
    );


    type.addEventListener(
        'change',
        function () {

            field.type =
                type.value;


            if (
                !Array.isArray(
                    field.options
                )
            ) {

                field.options =
                    [];
            }


            openState[field.id] =
                true;


            render();


            markDirty(
                'Feldtyp geändert'
            );

        }
    );


    typeGroup.appendChild(type);

    grid.appendChild(typeGroup);


    // FARBE

    var colorGroup =
        createGroup(
            field.type === 'select'
                ? 'Fallbackfarbe'
                : 'Feldfarbe'
        );


    var color =
        createColorSelect(

            field.color,

            function (value) {

                field.color =
                    value;

                colorDot.style.backgroundColor =
                    getCssColor(value);

            }

        );


    colorGroup.appendChild(color);

    grid.appendChild(colorGroup);


    body.appendChild(grid);


    // ACTIONS

    var fieldActions =
        document.createElement('div');

    fieldActions.className =
        'field-actions';


    var up =
        document.createElement('button');

    up.type =
        'button';

    up.textContent =
        '↑ Nach oben';


    up.addEventListener(
        'click',
        function () {

            if (
                moveItem(
                    schema.fields,
                    index,
                    -1
                )
            ) {

                openState[field.id] =
                    true;

                render();

                markDirty(
                    'Kategorie verschoben'
                );
            }

        }
    );


    var down =
        document.createElement('button');

    down.type =
        'button';

    down.textContent =
        '↓ Nach unten';


    down.addEventListener(
        'click',
        function () {

            if (
                moveItem(
                    schema.fields,
                    index,
                    1
                )
            ) {

                openState[field.id] =
                    true;

                render();

                markDirty(
                    'Kategorie verschoben'
                );
            }

        }
    );


    var remove =
        document.createElement('button');

    remove.type =
        'button';

    remove.textContent =
        'Kategorie entfernen';


    remove.addEventListener(
        'click',
        function () {

            var confirmed =
                window.confirm(
                    'Kategorie "' +
                    field.label +
                    '" wirklich entfernen?\n\n' +
                    'Die Werte auf den Karten werden nicht sofort gelöscht.'
                );


            if (!confirmed) {
                return;
            }


            schema.fields.splice(
                index,
                1
            );


            delete openState[
                field.id
            ];


            render();


            markDirty(
                'Kategorie entfernt'
            );

        }
    );


    fieldActions.appendChild(up);
    fieldActions.appendChild(down);
    fieldActions.appendChild(remove);


    body.appendChild(
        fieldActions
    );


    if (
        field.type ===
        'select'
    ) {

        renderOptions(
            field,
            body
        );
    }


    details.appendChild(body);

    fieldsContainer.appendChild(
        details
    );
}


// ======================================================
// RENDER
// ======================================================

function render() {

    if (!promo) {

        var savedTab = null;

        try {
            savedTab = window.localStorage.getItem('ctSettingsTab');
        } catch (error) {
            savedTab = null;
        }

        if (savedTab && savedTab !== activeTab) {
            setTimeout(function () {
                switchTab(savedTab);
            }, 0);
        }
    }


    if (!promo) {

        promo =
            ctDecodePromo(
                boardSharedData.ctPromo,
                schema,
                boardLabels
            );


        loadBoardItems();
    }


    fieldsContainer.innerHTML =
        '';


    schema.fields.forEach(
        renderField
    );


    updateSizeInfo();

    updateNavCounts();
}


// ======================================================
// VALIDIERUNG
// ======================================================

function validateSchema() {

    if (
        !schema.fields ||
        schema.fields.length === 0
    ) {

        return {
            valid: false,
            message:
                'Es muss mindestens eine Kategorie vorhanden sein.'
        };
    }


    var fields = {};


    for (
        var i = 0;
        i < schema.fields.length;
        i++
    ) {

        var field =
            schema.fields[i];


        field.label =
            field.label.trim();


        if (!field.label) {

            return {
                valid: false,
                message:
                    'Eine Kategorie hat keinen Namen.'
            };
        }


        var fieldKey =
            field.label.toLowerCase();


        if (fields[fieldKey]) {

            return {
                valid: false,
                message:
                    'Doppelte Kategorie: ' +
                    field.label
            };
        }


        fields[fieldKey] =
            true;


        if (
            field.type ===
            'select'
        ) {

            var options = {};


            for (
                var x = 0;
                x < field.options.length;
                x++
            ) {

                var option =
                    field.options[x];


                option.label =
                    option.label.trim();


                if (!option.label) {

                    return {
                        valid: false,
                        message:
                            'Leere Auswahloption in "' +
                            field.label +
                            '".'
                    };
                }


                var optionKey =
                    option.label.toLowerCase();


                if (
                    options[
                        optionKey
                    ]
                ) {

                    return {
                        valid: false,
                        message:
                            'Doppelte Option "' +
                            option.label +
                            '" in "' +
                            field.label +
                            '".'
                    };
                }


                options[optionKey] =
                    true;
            }
        }
    }


    return {
        valid: true
    };
}


// ======================================================
// STORAGE SIZE
// ======================================================

function calculateProjectedSize() {

    var encoded =
        ctEncodeSchema(schema);


    var projected =
        Object.assign(
            {},
            boardSharedData || {}
        );


    /*
     * Legacy-Konfiguration wird beim
     * Speichern entfernt.
     */
    delete projected.ctConfig;


    projected.ctSchema =
        encoded;


    if (promo) {

        projected.ctPromo =
            ctEncodePromo(
                getSyncedPromo()
            );
    }


    return JSON.stringify(
        projected
    ).length;
}


function updateSizeInfo() {

    var size =
        calculateProjectedSize();


    sizeInfo.textContent =
        'Konfigurationsgröße: ' +
        size +
        ' / 4096 Zeichen';


    sizeInfo.className =
        'size-info';


    if (size > 3500) {

        sizeInfo.classList.add(
            'warning-size'
        );
    }


    if (size > 3900) {

        sizeInfo.classList.remove(
            'warning-size'
        );

        sizeInfo.classList.add(
            'error-size'
        );
    }
}


// ======================================================
// NEUE KATEGORIE
// ======================================================

addFieldButton.addEventListener(
    'click',
    function () {

        var field = {

            id:
                createId('field'),

            label:
                'Neue Kategorie',

            type:
                'text',

            color:
                'light-gray',

            options:
                []

        };


        schema.fields.push(
            field
        );


        openState[field.id] =
            true;


        render();


        markDirty(
            'Kategorie hinzugefügt'
        );

    }
);


// ======================================================
// DEFAULTS
// ======================================================

defaultsButton.addEventListener(
    'click',
    function () {

        if (isPromoTab(activeTab)) {

            var confirmedPromo =
                window.confirm(
                    'Standard-Beförderungskriterien laden?\n\n' +
                    'Die Felder bleiben unverändert. ' +
                    'Gespeichert wird erst nach Klick auf "Einstellungen speichern".'
                );


            if (!confirmedPromo) {
                return;
            }


            promo =
                ctGetDefaultPromo(
                    schema,
                    boardLabels
                );


            renderPromo();


            markDirty(
                'Standard-Kriterien geladen – noch nicht gespeichert'
            );


            return;
        }


        var confirmed =
            window.confirm(
                'Standardwerte laden?\n\n' +
                'Deine aktuellen Änderungen werden ersetzt. ' +
                'Gespeichert wird erst nach Klick auf "Einstellungen speichern".'
            );


        if (!confirmed) {
            return;
        }


        schema =
            ctGetDefaultSchema();


        openState =
            {};


        render();


        markDirty(
            'Standardwerte geladen – noch nicht gespeichert'
        );

    }
);


// ======================================================
// TIMEOUT
// ======================================================

function withTimeout(
    promise,
    milliseconds
) {

    return Promise.race([

        promise,

        new Promise(
            function (
                resolve,
                reject
            ) {

                setTimeout(
                    function () {

                        reject(
                            new Error(
                                'timeout'
                            )
                        );

                    },
                    milliseconds
                );

            }
        )

    ]);
}


// ======================================================
// SPEICHERN
// ======================================================

saveButton.addEventListener(
    'click',
    function () {

        var context =
            t.getContext();


        if (
            !context.permissions ||
            context.permissions.board !== 'write'
        ) {

            setStatus(
                'Keine Schreibberechtigung.',
                'error'
            );

            return;
        }


        var validation =
            validateSchema();


        if (!validation.valid) {

            setStatus(
                validation.message,
                'error'
            );

            return;
        }


        promo =
            getSyncedPromo();


        var promoValidation =
            validatePromo();


        if (!promoValidation.valid) {

            setStatus(
                promoValidation.message,
                'error'
            );

            switchTab('promo');

            return;
        }


        var encoded =
            ctEncodeSchema(schema);


        var encodedPromo =
            ctEncodePromo(promo);


        var projectedSize =
            calculateProjectedSize();


        if (
            projectedSize > 4096
        ) {

            setStatus(
                'Konfiguration zu groß (' +
                projectedSize +
                ' / 4096 Zeichen).',
                'error'
            );

            return;
        }


        setSaveButtonState(
            'saving'
        );


        setStatus(
            'Speichere Einstellungen...',
            'info'
        );


        var removeLegacy;


        if (
            Object.prototype.hasOwnProperty.call(
                boardSharedData,
                'ctConfig'
            )
        ) {

            removeLegacy =
                t.remove(
                    'board',
                    'shared',
                    'ctConfig'
                );

        } else {

            removeLegacy =
                Promise.resolve();
        }


        var operation =
            removeLegacy

            .then(function () {

                return t.set(
                    'board',
                    'shared',
                    {
                        ctSchema: encoded,
                        ctPromo: encodedPromo
                    }
                );

            })

            .then(function () {

                return t.get(
                    'board',
                    'shared'
                );

            })

            .then(function (
                saved
            ) {

                saved =
                    saved || {};


                if (
                    JSON.stringify(
                        saved.ctSchema
                    ) !==
                    JSON.stringify(
                        encoded
                    )

                    ||

                    JSON.stringify(
                        saved.ctPromo
                    ) !==
                    JSON.stringify(
                        encodedPromo
                    )
                ) {

                    throw new Error(
                        'verify-failed'
                    );
                }


                boardSharedData.ctSchema =
                    encoded;


                boardSharedData.ctPromo =
                    encodedPromo;


                promo.isDefault =
                    false;


                renderPromo();


                delete boardSharedData.ctConfig;


                isDirty =
                    false;


                setStatus(
                    'Einstellungen gespeichert ✓',
                    'success'
                );


                setSaveButtonState(
                    'saved'
                );


                updateSizeInfo();

            });


        withTimeout(
            operation,
            8000
        )

        .catch(function (error) {

            console.error(
                'CT Fields Save Error:',
                error
            );


            if (
                error.message ===
                'timeout'
            ) {

                setStatus(
                    'Speichern dauert zu lange. Bitte erneut versuchen.',
                    'error'
                );

            } else {

                setStatus(
                    'Fehler beim Speichern: ' +
                    (
                        error.message ||
                        'Unbekannter Fehler'
                    ),
                    'error'
                );

            }


            setSaveButtonState(
                'dirty'
            );

        });

    }
);


// ======================================================
// INITIAL LADEN + RECOVERY
// ======================================================

setStatus(
    'Lade Einstellungen...',
    'info'
);


Promise.all([

    t.get(
        'board',
        'shared'
    ),

    t.board(
        'labels'
    ).catch(function (error) {

        console.error(
            'CT Fields Label Load Error:',
            error
        );

        return { labels: [] };

    })

]).then(function (
    values
) {

    var shared =
        values[0];


    boardLabels =
        (
            values[1] &&
            values[1].labels
        ) || [];


    boardSharedData =
        shared || {};


    // 1. Neues Schema vorhanden und nicht leer

    if (
        rawSchemaHasFields(
            boardSharedData.ctSchema
        )
    ) {

        schema =
            ctDecodeSchema(
                boardSharedData.ctSchema
            );


        render();


        setStatus(
            'Bereit',
            'neutral'
        );


        setSaveButtonState(
            'default'
        );


        return;
    }


    // 2. Neues Schema leer/kaputt:
    //    Versuch, alte ctConfig wiederherzustellen.

    var migrated =
        migrateLegacyConfig(
            boardSharedData.ctConfig
        );


    if (migrated) {

        schema =
            migrated;


        render();


        isDirty =
            true;


        setStatus(
            'Alte Konfiguration wiederhergestellt – bitte einmal speichern.',
            'warning'
        );


        setSaveButtonState(
            'dirty'
        );


        return;
    }


    // 3. Nichts Wiederherstellbares vorhanden:
    //    Defaults nur lokal laden.

    schema =
        ctGetDefaultSchema();


    render();


    isDirty =
        true;


    setStatus(
        'Leere Konfiguration erkannt – Standardwerte wurden geladen. Bitte prüfen und speichern.',
        'warning'
    );


    setSaveButtonState(
        'dirty'
    );

})

.catch(function (
    error
) {

    console.error(
        'CT Fields Load Error:',
        error
    );


    schema =
        ctGetDefaultSchema();


    render();


    setStatus(
        'Konfiguration konnte nicht geladen werden. Standardwerte werden angezeigt.',
        'error'
    );


    setSaveButtonState(
        'dirty'
    );

});



// ======================================================
// TABS
// ======================================================

function isPromoTab(tab) {
    return String(tab || '').indexOf('promo') === 0;
}


function switchTab(tab) {

    // Alte Aufrufe mit 'promo' landen bei den Rängen
    if (tab === 'promo') {
        tab = 'promo-ranks';
    }

    if (!document.querySelector('[data-view="' + tab + '"]')) {
        tab = 'fields';
    }


    activeTab =
        tab;


    document.querySelectorAll('.nav[data-tab]').forEach(function (button) {

        if (button.getAttribute('data-tab') === tab) {
            button.setAttribute('aria-current', 'page');
        } else {
            button.removeAttribute('aria-current');
        }
    });


    document.querySelectorAll('[data-view]').forEach(function (panel) {
        panel.hidden = panel.getAttribute('data-view') !== tab;
    });


    defaultsButton.textContent =
        isPromoTab(tab)
            ? 'Standard-Kriterien laden'
            : 'Standardwerte laden';


    if (isPromoTab(tab) && promo) {

        /*
         * Ränge können im Bereich "Felder" geändert worden sein
         * (auch ungespeichert) – daher neu abgleichen.
         */

        promo =
            getSyncedPromo();


        renderPromo();
    }


    try {
        window.localStorage.setItem('ctSettingsTab', tab);
    } catch (error) {
        // ohne Speicher: kein Merken
    }


    window.scrollTo(0, 0);
}


document.querySelectorAll('.nav[data-tab]').forEach(
    function (button) {

        button.addEventListener(
            'click',
            function () {

                switchTab(
                    button.getAttribute('data-tab')
                );
            }
        );
    }
);


// Zähler im Seitenmenü
function updateNavCounts() {

    var fieldsCount =
        document.getElementById('navFieldsCount');

    var trainingsCount =
        document.getElementById('navTrainingsCount');


    if (fieldsCount && schema && schema.fields) {
        fieldsCount.textContent = schema.fields.length;
    }

    if (trainingsCount) {
        trainingsCount.textContent =
            promo && promo.items && promo.items.length
                ? promo.items.length
                : '';
        trainingsCount.hidden = !trainingsCount.textContent;
    }
}


// Trello-Theme übernehmen (hell / dunkel)
(function () {

    try {

        var context =
            t.getContext() || {};

        if (context.theme === 'dark' || context.theme === 'light') {
            document.documentElement.setAttribute('data-theme', context.theme);
        }

    } catch (error) {
        // Systemeinstellung gilt
    }
})();


// ======================================================
// BEFÖRDERUNGSKRITERIEN: SCHEMA-ABGLEICH
// ======================================================

/*
 * Legt die aktuellen Kriterien über das aktuelle Schema:
 * neue Ränge -> Standardwerte, gelöschte Ränge -> weg,
 * Reihenfolge wie im Rang-Feld.
 */

function getSyncedPromo() {

    if (!promo) {

        return ctGetDefaultPromo(
            schema,
            boardLabels
        );
    }


    var synced =
        ctDecodePromo(
            ctEncodePromo(promo),
            schema,
            boardLabels
        );


    synced.isDefault =
        !!promo.isDefault;


    return synced;
}


function getRankOptions() {

    var rankField =
        schema.fields.find(function (field) {
            return field.id === 'rank' && field.type === 'select';
        });


    return rankField
        ? rankField.options || []
        : null;
}


// ======================================================
// BEFÖRDERUNGSKRITERIEN: VALIDIERUNG
// ======================================================

function validatePromo() {

    var rankOptions =
        getRankOptions() || [];


    var labelById =
        {};

    rankOptions.forEach(function (option) {
        labelById[option.id] = option.label;
    });


    var usedTraining =
        promo.ranks.some(function (rank) {
            return rank.on && rank.training;
        });


    if (
        usedTraining &&
        !String(promo.checklist || '').trim()
    ) {

        return {
            valid: false,
            message: 'Beförderung: Name der Checkliste fehlt.'
        };
    }


    var seen =
        {};


    for (var i = 0; i < promo.ranks.length; i++) {

        var rank =
            promo.ranks[i];


        if (
            rank.days < 0 ||
            rank.days > 3650
        ) {

            return {
                valid: false,
                message: 'Beförderung: Ungültige Wartezeit bei ' + labelById[rank.id] + '.'
            };
        }


        var abbrs =
            ctSplitAbbr(rank.abbr);


        for (var j = 0; j < abbrs.length; j++) {

            if (seen[abbrs[j]]) {

                return {
                    valid: false,
                    message:
                        'Beförderung: Kürzel "' + abbrs[j] + '" ist bei ' +
                        seen[abbrs[j]] + ' und ' + labelById[rank.id] + ' vergeben.'
                };
            }


            seen[abbrs[j]] =
                labelById[rank.id];
        }
    }


    return {
        valid: true
    };
}


// ======================================================
// BEFÖRDERUNGSKRITERIEN: RENDER
// ======================================================

var LABEL_COLORS = {
    green: '#4bce97', yellow: '#f5cd47', orange: '#fea362',
    red: '#f87168', purple: '#9f8fef', blue: '#579dff',
    sky: '#6cc3e0', lime: '#94c748', pink: '#e774bb', black: '#8c9bab'
};


function getLabelColor(color) {

    if (!color) {
        return 'transparent';
    }

    var base =
        String(color).replace(/_(light|dark)$/, '');

    return LABEL_COLORS[base] || '#8c9bab';
}


function renderPromo() {

    if (!promo) {
        return;
    }


    // ---------- Allgemein ----------

    promoChecklistInput.value =
        promo.checklist || '';


    promoLabelsContainer.innerHTML =
        '';


    if (!boardLabels.length) {

        promoLabelsContainer.innerHTML =
            '<span class="promo-hint">Auf diesem Board gibt es keine Labels.</span>';
    }


    boardLabels.forEach(function (label) {

        var pick =
            document.createElement('label');

        pick.className =
            'label-pick';


        var checkbox =
            document.createElement('input');

        checkbox.type =
            'checkbox';

        checkbox.checked =
            promo.strikeLabels.indexOf(label.id) !== -1;


        checkbox.addEventListener('change', function () {

            promo.strikeLabels =
                promo.strikeLabels.filter(function (id) {
                    return id !== label.id;
                });


            if (checkbox.checked) {
                promo.strikeLabels.push(label.id);
            }


            markDirty();
        });


        var dot =
            document.createElement('span');

        dot.className =
            'label-dot';

        dot.style.background =
            getLabelColor(label.color);


        var text =
            document.createElement('span');

        text.textContent =
            label.name || '(ohne Namen)';


        pick.appendChild(checkbox);
        pick.appendChild(dot);
        pick.appendChild(text);

        promoLabelsContainer.appendChild(pick);
    });


    // ---------- Ränge ----------

    promoRanksContainer.innerHTML =
        '';


    var rankOptions =
        getRankOptions();


    if (!rankOptions || !rankOptions.length) {

        promoRanksContainer.innerHTML =
            '<div class="promo-empty">Kein Auswahlfeld mit der ID „rank“ gefunden. ' +
            'Ohne Rang-Feld können keine Kriterien hinterlegt werden.</div>';

        return;
    }


    if (promo.isDefault) {

        var note =
            document.createElement('div');

        note.className =
            'promo-hint';

        note.textContent =
            'Noch nicht gespeichert – aktuell gelten diese Standardwerte.';

        promoRanksContainer.appendChild(note);
    }


    var table =
        document.createElement('table');

    table.className =
        'promo-table';


    table.innerHTML =
        '<thead><tr>' +
            '<th>Schritt</th>' +
            '<th class="center">Aktiv</th>' +
            '<th>Kürzel</th>' +
            '<th>Wartezeit (Tage)</th>' +
            '<th class="center">Kein Strike</th>' +
            '<th class="center">Fortbildungen</th>' +
            '<th class="center">Keine Plausi-Fehler</th>' +
            '<th class="center">Pflichtfelder</th>' +
        '</tr></thead>';


    var tbody =
        document.createElement('tbody');


    promo.ranks.forEach(function (rank, index) {

        var option =
            rankOptions[index];

        var next =
            rankOptions[index + 1];


        var row =
            document.createElement('tr');


        // Schritt
        var stepCell =
            document.createElement('td');

        stepCell.className =
            'promo-step';

        stepCell.textContent =
            option.label;


        var arrow =
            document.createElement('span');

        arrow.textContent =
            next
                ? ' → ' + next.label
                : ' (höchster Rang)';

        stepCell.appendChild(arrow);

        row.appendChild(stepCell);


        // Aktiv
        row.appendChild(
            createCheckCell(rank, 'on', !next, function () {
                row.classList.toggle('off', !rank.on);
                renderMatrix();
            })
        );


        // Kürzel (auch für höchsten Rang nötig, wegen "(ab XYZ)")
        var abbrCell =
            document.createElement('td');

        abbrCell.className =
            'keep';


        var abbrInput =
            document.createElement('input');

        abbrInput.type =
            'text';

        abbrInput.value =
            rank.abbr || '';

        abbrInput.placeholder =
            'z. B. CPL';


        abbrInput.addEventListener('input', function () {

            rank.abbr =
                abbrInput.value;

            markDirty();
        });


        abbrCell.appendChild(abbrInput);

        row.appendChild(abbrCell);


        // Wartezeit
        var daysCell =
            document.createElement('td');


        var daysInput =
            document.createElement('input');

        daysInput.type =
            'number';

        daysInput.min =
            '0';

        daysInput.step =
            '1';

        daysInput.value =
            String(rank.days);

        daysInput.disabled =
            !next;


        daysInput.addEventListener('input', function () {

            var value =
                parseInt(daysInput.value, 10);

            rank.days =
                isNaN(value) || value < 0
                    ? 0
                    : value;

            markDirty();
        });


        daysCell.appendChild(daysInput);

        row.appendChild(daysCell);


        // Flags
        row.appendChild(createCheckCell(rank, 'strike', !next));
        row.appendChild(createCheckCell(rank, 'training', !next, renderMatrix));
        row.appendChild(createCheckCell(rank, 'plaus', !next));
        row.appendChild(createCheckCell(rank, 'complete', !next));


        row.classList.toggle('off', !rank.on);


        tbody.appendChild(row);
    });


    table.appendChild(tbody);

    promoRanksContainer.appendChild(table);


    renderMatrix();
}


function createCheckCell(rank, key, disabled, onChange) {

    var cell =
        document.createElement('td');

    cell.className =
        'center' + (key === 'on' ? ' keep' : '');


    var checkbox =
        document.createElement('input');

    checkbox.type =
        'checkbox';

    checkbox.checked =
        !!rank[key];

    checkbox.disabled =
        !!disabled;


    checkbox.addEventListener('change', function () {

        rank[key] =
            checkbox.checked;


        if (onChange) {
            onChange();
        }


        markDirty();
    });


    cell.appendChild(checkbox);


    return cell;
}


promoChecklistInput.addEventListener('input', function () {

    if (!promo) {
        return;
    }

    promo.checklist =
        promoChecklistInput.value;

    markDirty();


    // Fortbildungen der neu benannten Checkliste laden
    clearTimeout(checklistReloadTimer);

    checklistReloadTimer =
        setTimeout(loadBoardItems, 600);
});


var checklistReloadTimer = null;



// ======================================================
// FORTBILDUNGEN VOM BOARD LADEN
// ======================================================

var boardChecklistsCache = null;


function loadBoardItems() {

    if (!window.CT_TRELLO_APP_KEY) {

        boardItemsState =
            'no-key';

        renderMatrix();

        return Promise.resolve();
    }


    boardItemsState =
        'loading';

    renderMatrix();


    return ctRestGetToken(t)

    .then(function (token) {

        if (!token) {

            boardItemsState =
                'unauthorized';

            return;
        }


        return ctRestFetchBoardChecklists(t, token)

        .then(function (checklists) {

            boardChecklistsCache =
                checklists;


            boardItems =
                ctCollectChecklistItems(
                    checklists,
                    promo ? promo.checklist : 'Fortbildungen'
                );


            boardItemsState =
                'ok';

        }, function (error) {

            if (
                error.status === 401 ||
                error.status === 403
            ) {

                return ctRestClearToken(t).then(function () {

                    boardItemsState =
                        'unauthorized';
                });
            }


            throw error;
        });
    })

    .catch(function (error) {

        console.error(
            'CT Fields Checklist Load Error:',
            error
        );


        boardItemsState =
            'error';

        boardItemsError =
            error.message || String(error);
    })

    .then(function () {

        renderMatrix();
    });
}


// ======================================================
// MATRIX: FORTBILDUNG × BEFÖRDERUNGSSCHRITT
// ======================================================

/*
 * Gleicht promo.items mit den Fortbildungen vom Board ab.
 *
 * - Es bleiben nur Punkte, die aktuell in einer Checkliste
 *   "Fortbildungen" auf dem Board stehen.
 * - Neue Punkte kommen ans Ende und werden pro Schritt nach
 *   der "(ab …)"-Automatik vorbelegt.
 * - Die Reihenfolge bestimmst du (Ziehen / Pfeile); beim
 *   allerersten Abgleich gilt die Reihenfolge vom Board.
 *
 * Läuft nur, wenn die Punkte vom Board wirklich geladen
 * wurden – sonst bleibt alles unverändert.
 *
 * Rückgabe: true, wenn sich etwas geändert hat.
 */

function syncMatrixItems() {

    if (boardItemsState !== 'ok' || !boardItems) {
        return false;
    }


    var current =
        (promo.items || []).slice();

    var onBoard =
        {};

    boardItems.forEach(function (name) {
        onBoard[ctNormalizeItemName(name)] = name;
    });


    var kept =
        current.filter(function (name) {
            return onBoard[ctNormalizeItemName(name)];
        });

    var keptKeys =
        {};

    kept.forEach(function (name) {
        keptKeys[ctNormalizeItemName(name)] = true;
    });


    var added =
        boardItems.filter(function (name) {
            return !keptKeys[ctNormalizeItemName(name)];
        });

    var removed =
        current.filter(function (name) {
            return !onBoard[ctNormalizeItemName(name)];
        });


    var items =
        kept.concat(added);

    var abbrIndex =
        ctBuildAbbrIndex(promo);

    var changed =
        added.length > 0 ||
        removed.length > 0;


    promo.ranks.forEach(function (rank, rankIndex) {

        if (!Array.isArray(rank.req)) {

            if (!items.length) {
                return;
            }

            rank.req =
                items.filter(function (name) {
                    return ctAutoRequired(name, rankIndex, abbrIndex);
                });

            changed = true;

            return;
        }


        removed.forEach(function (name) {
            setRequired(rank, name, false);
        });


        added.forEach(function (name) {

            if (ctAutoRequired(name, rankIndex, abbrIndex)) {
                rank.req.push(name);
            }
        });
    });


    promo.items =
        items;


    return changed;
}


function moveTraining(from, to) {

    var items =
        promo.items.slice();

    if (
        from < 0 || from >= items.length ||
        to < 0 || to >= items.length ||
        from === to
    ) {
        return;
    }

    var moved =
        items.splice(from, 1)[0];

    items.splice(to, 0, moved);

    promo.items =
        items;

    renderMatrix();

    markDirty('Reihenfolge geändert – noch nicht gespeichert');
}


function resetMatrixToAuto() {

    var abbrIndex =
        ctBuildAbbrIndex(promo);


    promo.ranks.forEach(function (rank, rankIndex) {

        rank.req =
            (promo.items || []).filter(function (name) {
                return ctAutoRequired(name, rankIndex, abbrIndex);
            });
    });


    renderMatrix();

    markDirty('Fortbildungen nach „(ab …)“ neu vorbelegt – noch nicht gespeichert');
}


function getEffectiveReq(rank) {

    if (Array.isArray(rank.req)) {
        return rank.req;
    }


    // Noch nicht festgelegt -> Automatik anzeigen
    var rankIndex =
        promo.ranks.indexOf(rank);

    var abbrIndex =
        ctBuildAbbrIndex(promo);


    return (promo.items || []).filter(function (name) {
        return ctAutoRequired(name, rankIndex, abbrIndex);
    });
}


function isRequired(rank, name) {

    var key =
        ctNormalizeItemName(name);


    if (!Array.isArray(rank.req)) {

        return getEffectiveReq(rank).some(function (item) {
            return ctNormalizeItemName(item) === key;
        });
    }


    return (rank.req || []).some(function (item) {
        return ctNormalizeItemName(item) === key;
    });
}


function setRequired(rank, name, required) {

    var key =
        ctNormalizeItemName(name);


    rank.req =
        (rank.req || []).filter(function (item) {
            return ctNormalizeItemName(item) !== key;
        });


    if (required) {
        rank.req.push(name);
    }
}


function renderMatrixStatus() {

    var html =
        '';


    if (boardItemsState === 'loading') {

        html =
            'Lade Fortbildungen vom Board…';
    }


    if (boardItemsState === 'unauthorized') {

        html =
            'Um die Fortbildungen aus den Checklisten zu lesen, braucht CT Fields einmalig deine Erlaubnis (nur Lesezugriff). ' +
            '<button type="button" class="inline-button" data-action="authorize">Trello-Zugriff erlauben</button>';
    }


    if (boardItemsState === 'no-key') {

        html =
            'In <code>config.js</code> ist kein Trello API-Key eingetragen – die Fortbildungen können nicht vom Board gelesen werden.';
    }


    if (boardItemsState === 'error') {

        html =
            'Fortbildungen konnten nicht geladen werden: ' +
            escapeText(boardItemsError) +
            ' <button type="button" class="inline-button" data-action="reload">Erneut versuchen</button>';
    }


    if (
        boardItemsState === 'ok' &&
        boardItems &&
        !boardItems.length
    ) {

        html =
            'Auf diesem Board gibt es keine Checkliste „' +
            escapeText(promo.checklist) +
            '“ mit Punkten.';
    }


    promoMatrixStatus.innerHTML =
        html;

    promoMatrixStatus.hidden =
        !html;
}


function escapeText(value) {

    var div =
        document.createElement('div');

    div.textContent =
        String(value == null ? '' : value);

    return div.innerHTML;
}


function renderMatrix() {

    if (
        !promo ||
        !promoMatrixContainer
    ) {
        return;
    }


    var synced =
        syncMatrixItems();


    if (synced) {
        markDirty('Fortbildungen vom Board übernommen – bitte prüfen und speichern');
    }


    renderMatrixStatus();

    updateNavCounts();


    promoMatrixContainer.innerHTML =
        '';


    var rankOptions =
        getRankOptions() || [];


    var columns =
        promo.ranks
            .map(function (rank, index) {

                return {
                    rank: rank,
                    from: rankOptions[index],
                    to: rankOptions[index + 1]
                };
            })
            .filter(function (column) {

                return (
                    column.to &&
                    column.rank.on &&
                    column.rank.training
                );
            });


    /*
     * Solange die Punkte vom Board nicht geladen sind, nichts
     * anzeigen – sonst sähe man evtl. veraltete Einträge.
     */

    var items =
        boardItemsState === 'ok'
            ? (promo.items || [])
            : [];


    if (!items.length) {
        return;
    }


    if (!columns.length) {

        promoMatrixContainer.innerHTML =
            '<div class="promo-empty">Kein aktiver Schritt prüft Fortbildungen. ' +
            'Unter „Ränge“ bei mindestens einem Rang „Fortbildungen“ anhaken.</div>';

        return;
    }


    var table =
        document.createElement('table');

    table.className =
        'promo-table matrix-table';


    // ---------- Kopf ----------

    var thead =
        document.createElement('thead');

    var headRow =
        document.createElement('tr');


    var handleHead =
        document.createElement('th');

    handleHead.setAttribute('aria-label', 'Verschieben');

    headRow.appendChild(handleHead);


    var nameHead =
        document.createElement('th');

    nameHead.textContent =
        'Fortbildung';

    headRow.appendChild(nameHead);


    var moveHead =
        document.createElement('th');

    moveHead.setAttribute('aria-label', 'Reihenfolge');

    headRow.appendChild(moveHead);


    columns.forEach(function (column) {

        var th =
            document.createElement('th');

        th.className =
            'center matrix-head';


        var fromAbbr =
            ctSplitAbbr(column.rank.abbr)[0] || column.from.label;

        var toRank =
            promo.ranks[promo.ranks.indexOf(column.rank) + 1];

        var toAbbr =
            (toRank && ctSplitAbbr(toRank.abbr)[0]) || column.to.label;


        th.title =
            column.from.label + ' → ' + column.to.label;


        var label =
            document.createElement('div');

        label.textContent =
            fromAbbr + ' → ' + toAbbr;

        th.appendChild(label);


        var tools =
            document.createElement('div');

        tools.className =
            'matrix-tools';


        [['alle', true], ['keine', false]].forEach(function (pair) {

            var button =
                document.createElement('button');

            button.type =
                'button';

            button.className =
                'link-button';

            button.textContent =
                pair[0];

            button.setAttribute(
                'aria-label',
                (pair[1] ? 'Alle' : 'Keine') + ' Fortbildungen für ' + column.from.label + ' → ' + column.to.label
            );


            button.addEventListener('click', function () {

                column.rank.req =
                    pair[1]
                        ? items.slice()
                        : [];

                renderMatrix();

                markDirty();
            });


            tools.appendChild(button);
        });


        th.appendChild(tools);

        headRow.appendChild(th);
    });


    thead.appendChild(headRow);

    table.appendChild(thead);


    // ---------- Zeilen ----------

    var tbody =
        document.createElement('tbody');

    var dragFrom =
        null;


    function clearDropMarks() {

        tbody.querySelectorAll('.drop-before, .drop-after').forEach(function (row) {
            row.classList.remove('drop-before', 'drop-after');
        });
    }


    items.forEach(function (name, index) {

        var row =
            document.createElement('tr');

        row.draggable =
            true;


        // ---------- Ziehen ----------

        row.addEventListener('dragstart', function (event) {

            dragFrom = index;

            row.classList.add('dragging');

            event.dataTransfer.effectAllowed = 'move';

            try {
                event.dataTransfer.setData('text/plain', String(index));
            } catch (error) {
                // manche Browser brauchen das nicht
            }
        });


        row.addEventListener('dragend', function () {

            dragFrom = null;

            row.classList.remove('dragging');

            clearDropMarks();
        });


        row.addEventListener('dragover', function (event) {

            if (dragFrom === null) {
                return;
            }

            event.preventDefault();

            var rect = row.getBoundingClientRect();
            var after = event.clientY > rect.top + rect.height / 2;

            clearDropMarks();

            row.classList.add(after ? 'drop-after' : 'drop-before');
        });


        row.addEventListener('drop', function (event) {

            event.preventDefault();

            if (dragFrom === null) {
                return;
            }

            var rect = row.getBoundingClientRect();
            var after = event.clientY > rect.top + rect.height / 2;

            var target = index + (after ? 1 : 0);

            if (dragFrom < target) {
                target -= 1;
            }

            var from = dragFrom;

            dragFrom = null;

            clearDropMarks();

            moveTraining(from, target);
        });


        // ---------- Griff ----------

        var handleCell =
            document.createElement('td');

        handleCell.className =
            'handle-cell';

        handleCell.textContent =
            '⋮⋮';

        handleCell.title =
            'Ziehen zum Verschieben';

        row.appendChild(handleCell);


        // ---------- Name ----------

        var nameCell =
            document.createElement('td');

        nameCell.className =
            'matrix-name';

        nameCell.textContent =
            name;

        row.appendChild(nameCell);


        // ---------- Pfeile ----------

        var moveCell =
            document.createElement('td');

        moveCell.className =
            'move-cell';


        [['↑', -1, 'nach oben'], ['↓', 1, 'nach unten']].forEach(function (pair) {

            var button =
                document.createElement('button');

            button.type =
                'button';

            button.className =
                'mini';

            button.textContent =
                pair[0];

            button.setAttribute('aria-label', name + ' ' + pair[2]);

            button.disabled =
                (pair[1] < 0 && index === 0) ||
                (pair[1] > 0 && index === items.length - 1);


            button.addEventListener('click', function () {

                moveTraining(index, index + pair[1]);

                // Fokus auf dem verschobenen Eintrag halten
                var rows = promoMatrixContainer.querySelectorAll('tbody tr');
                var moved = rows[index + pair[1]];

                if (moved) {
                    var same = moved.querySelectorAll('.mini')[pair[1] < 0 ? 0 : 1];
                    if (same && !same.disabled) same.focus();
                }
            });


            moveCell.appendChild(button);

            moveCell.appendChild(document.createTextNode(' '));
        });


        row.appendChild(moveCell);


        // ---------- Haken pro Schritt ----------

        columns.forEach(function (column) {

            var cell =
                document.createElement('td');

            cell.className =
                'center';


            var checkbox =
                document.createElement('input');

            checkbox.type =
                'checkbox';

            checkbox.checked =
                isRequired(column.rank, name);

            checkbox.title =
                name + ' – ' + column.from.label + ' → ' + column.to.label;

            checkbox.setAttribute('aria-label', checkbox.title);


            checkbox.addEventListener('change', function () {

                if (!Array.isArray(column.rank.req)) {
                    column.rank.req = getEffectiveReq(column.rank).slice();
                }

                setRequired(column.rank, name, checkbox.checked);

                markDirty();
            });


            cell.appendChild(checkbox);

            row.appendChild(cell);
        });


        tbody.appendChild(row);
    });


    table.appendChild(tbody);

    promoMatrixContainer.appendChild(table);
}


// ---------- Buttons im Status / Reset ----------

promoMatrixStatus.addEventListener('click', function (event) {

    var button =
        event.target.closest('[data-action]');


    if (!button) {
        return;
    }


    if (button.getAttribute('data-action') === 'reload') {

        loadBoardItems();

        return;
    }


    if (button.getAttribute('data-action') === 'authorize') {

        button.disabled =
            true;

        button.textContent =
            'Warte auf Trello…';


        ctRestAuthorize(t)

        .then(function () {

            return loadBoardItems();
        })

        .catch(function (error) {

            console.error(
                'CT Fields Authorize Error:',
                error
            );


            button.disabled =
                false;

            button.textContent =
                'Abgebrochen – erneut versuchen';
        });
    }
});


document.getElementById('matrixResetButton').addEventListener('click', function () {

    var confirmed =
        window.confirm(
            'Alle Häkchen nach den „(ab …)“-Angaben neu setzen?\n\n' +
            'Deine manuellen Änderungen in der Fortbildungs-Tabelle gehen verloren.'
        );


    if (confirmed) {
        resetMatrixToAuto();
    }
});
