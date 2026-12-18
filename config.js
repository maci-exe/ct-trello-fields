/*
 * ======================================================================
 *  CT Fields – Konfiguration
 * ======================================================================
 *
 *  Alles, was sich ohne Programmierung anpassen lässt, steht hier an
 *  EINER Stelle. Die Logik in /js liest nur noch aus diesem Objekt.
 *
 *  Trello API-Key:
 *    Power-Up-Admin-Portal → dein Power-Up → Tab "Trello Auth"
 *    → "Generate a new API Key". Unter "Allowed origins" muss die
 *    Adresse stehen, von der das Power-Up geladen wird, z. B.
 *    https://maci-exe.github.io
 *
 *    Der Key ist nicht geheim (er identifiziert nur die App). Geheim ist
 *    der Token, den jede Person mit "Zugriff erlauben" erhält – der liegt
 *    nur in ihren privaten Power-Up-Daten.
 * ======================================================================
 */

window.CT_CONFIG = {

    trello: {
        appKey: 'b9a87639c85dd19f34f0d0508d17ed85',
        appName: 'CT Fields'
    },


    // ------------------------------------------------------------------
    // Farben (Trello-Farbnamen). css = Hintergrund der Kartenfelder.
    // ------------------------------------------------------------------
    colors: [
        { value: 'light-gray', label: 'Grau',           hex: '#6b778c' },
        { value: 'red',        label: 'Rot',            hex: '#c9372c' },
        { value: 'blue',       label: 'Blau',           hex: '#0c66e4' },
        { value: 'green',      label: 'Grün',           hex: '#1f845a' },
        { value: 'purple',     label: 'Violett / Lila', hex: '#6e5dc6' },
        { value: 'orange',     label: 'Orange',         hex: '#e56910' },
        { value: 'yellow',     label: 'Gelb',           hex: '#b38600' },
        { value: 'sky',        label: 'Türkis',         hex: '#0e7c86' },
        { value: 'lime',       label: 'Kaki / Grün',    hex: '#5b7f24' }
    ],


    // ------------------------------------------------------------------
    // Standard-Felder (gelten, solange in den Einstellungen nichts
    // gespeichert wurde). Die IDs rank, unit, position, adjutant,
    // promotion, testUntil und ctId haben eine feste Bedeutung.
    // ------------------------------------------------------------------
    defaultSchema: {
        version: 2,
        fields: [
            {
                id: 'unit', label: 'Untereinheit', type: 'select', color: 'light-gray',
                options: [
                    { id: 'muunilinst-10', label: 'Muunilinst 10', color: 'blue' },
                    { id: 'rancor-battalion', label: 'Rancor Battalion', color: 'red' },
                    { id: 'tactical-combat-instructor', label: 'Tactical Combat Instructor', color: 'green' }
                ]
            },
            {
                id: 'rank', label: 'Rang', type: 'select', color: 'light-gray',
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
                id: 'position', label: 'Position', type: 'select', color: 'light-gray',
                options: [
                    { id: 'mannschaft', label: 'Mannschaft', color: 'purple' },
                    { id: 'unteroffizierebene', label: 'Unteroffizierebene', color: 'green' },
                    { id: 'fuehrungsebene', label: 'Führungsebene', color: 'blue' },
                    { id: 'hohe-fuehrungsebene', label: 'Hohe Führungsebene', color: 'red' }
                ]
            },
            {
                id: 'adjutant', label: 'Adjutant', type: 'select', color: 'light-gray',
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
            { id: 'promotion', label: 'Letzte Beförderung', type: 'date', color: 'red', options: [] },
            { id: 'testUntil', label: 'Testzeit', type: 'date', color: 'yellow', options: [] },
            { id: 'ctId', label: 'ID', type: 'text', color: 'light-gray', options: [] }
        ]
    },


    // ------------------------------------------------------------------
    // Rangleiter: Jeder Rang gehört zur Spalte mit seinem Namen.
    // Ausnahme: der erste Rang liegt in der Spalte "Interessenten".
    // ------------------------------------------------------------------
    ladder: {
        firstRank: 'private-first-class',
        firstRankLabel: 'Interessent',      // Anzeige im Overview / Forumstext
        firstList: 'interessenten',
        firstListLabel: 'Interessenten',
        hiddenRanks: ['high-general'],      // erscheinen nirgends im Overview
        countOnce: ['commander'],           // zählen bei den Mitgliedern höchstens einmal
        noUnitSlot: ['major', 'commander'], // belegen keinen Untereinheiten-Platz
        noTemplateLine: ['commander']       // keine leere Zeile in der Beschreibungsvorlage
    },

    // Abweichende Schreibweisen von Spaltennamen
    listAliases: {
        'interesenten': 'interessenten'
    },

    // Position, die zu einem Rang gehört (Plausibilität + Befördern)
    positionByRank: {
        'lance-corporal': 'mannschaft',
        'corporal': 'mannschaft',
        'sergeant': 'unteroffizierebene',
        'staff-sergeant': 'unteroffizierebene',
        'sergeant-major': 'unteroffizierebene',
        'lieutenant': 'fuehrungsebene',
        'first-lieutenant': 'fuehrungsebene',
        'captain': 'hohe-fuehrungsebene',
        'major': 'hohe-fuehrungsebene',
        'commander': 'hohe-fuehrungsebene'
    },

    // Pflichtfelder (Reihenfolge = Anzeige). Position entfällt beim ersten Rang.
    requiredFields: [
        { id: 'rank', fallback: 'Rang' },
        { id: 'position', fallback: 'Position', exceptFirstRank: true },
        { id: 'promotion', fallback: 'Letzte Beförderung' },
        { id: 'ctId', fallback: 'ID' }
    ],


    // ------------------------------------------------------------------
    // Beförderung (Standardwerte, bis in den Einstellungen gespeichert)
    // ------------------------------------------------------------------
    promotion: {
        checklist: 'Fortbildungen',
        days: 7,
        abbr: {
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
        },
        // Ab diesen Rängen standardmäßig keine Beförderungsprüfung
        offFrom: ['commander', 'high-general']
    },


    // ------------------------------------------------------------------
    // Automatik im Hintergrund (Mitgliederzahlen, Besetzung, Strikes)
    // ------------------------------------------------------------------
    sync: {
        infoList: 'allgemeines',            // Karten "[29/30] Mitglieder", "[4/12] Rancor Battalion"
        adjutantList: 'adjutanten',         // Karten "RMC [1/3]"
        newcomerDays: 7,                    // so alt dürfen "neue" Karten höchstens sein
        debounceMs: 4000,
        intervalMs: 90000
    },


    // ------------------------------------------------------------------
    // Strikes
    // ------------------------------------------------------------------
    strikes: {
        levels: [1, 2, 3],
        defaultDays: 14,
        hints: {
            1: 'Verwarnung. In begründeten Einzelfällen optional mit Degradierung (§8.1).',
            2: 'Hat grundsätzlich eine Degradierung zur Folge (§8.2).',
            3: 'Hat zwingend den Ausschluss aus der Einheit zur Folge (§8.3).'
        }
    },


    // ------------------------------------------------------------------
    // Forumstext – Standardvorlage (in CT Overview → Forumstext änderbar)
    // ------------------------------------------------------------------
    forumTemplate: {
        h: '[list]',
        p: '[*] {rangAlt} {name} wurde zum {rangNeu} befördert',
        pt: '[*] {rangAlt} {name} wurde zum {rangNeu} befördert und erhält eine Testzeit bis zum {testzeit}',
        tb: '[*] {rang} {name} hat die Testzeit bestanden',
        tv: '[*] {rang} {name} erhält eine Verlängerung der Testzeit bis zum {testzeit}',
        tn: '[*] {rangAlt} {name} hat die Testzeit nicht bestanden und wurde zum {rangNeu} degradiert',
        d: '[*] {rangAlt} {name} wurde zum {rangNeu} degradiert',
        s: '[~] {rangKurz} {name} erhält seinen {strike} wegen {grund}',
        f: '[/list]'
    },


    // ------------------------------------------------------------------
    // Overview
    // ------------------------------------------------------------------
    overview: {
        autoRefreshMs: 60000,
        testSoonDays: 3,
        strikeSoonDays: 3,
        testQuickDays: [7, 14, 30]
    }
};
