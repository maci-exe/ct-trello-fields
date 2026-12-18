# Überarbeitung – was sich geändert hat

Alle bisherigen Funktionen sind erhalten. Gespeicherte Daten und Kartenformate
sind unverändert, ein Board läuft nach dem Hochladen sofort weiter.

## Technisch

- **Eine Quelle für Regeln.** Plausibilität, Pflichtfelder, Rangleiter und Beförderungslogik
  stehen einmal in `js/core.js` statt dreifach in `fields.js`, `powerup.js` und `dashboard.js`.
  Rangleiter und Spalten werden aus dem Rang-Feld abgeleitet statt fest eingetragen.
- **Konfiguration an einer Stelle** (`config.js`): Position je Rang, Pflichtfelder,
  Sonderregeln (Commander zählt einmal, Major/Commander ohne Untereinheiten-Platz),
  Strike-Stufen und -Hinweise, Zeiträume, Forumsvorlage.
- **Gegen das Original geprüft:** Die neue Logik wurde mit über 38.000 zufälligen Fällen
  gegen den alten Code verglichen (Schema, Kriterien, Auswertung, Beschreibungstexte,
  Headcount, Strikes) – 0 Abweichungen.
- **XSS-sicher:** Alle Oberflächen bauen HTML über eine Vorlage, die Werte automatisch escaped.
- **Robustere Trello-Aufrufe:** Wiederholung bei Ratenlimit (429) und Netzfehlern;
  sehr lange Beschreibungen gehen im Body statt in der URL.
- **Kein Datenverlust auf der Kartenrückseite:** Speichern liest die Kartendaten vorher neu
  und ändert nur das geänderte Feld; Trello-Aktualisierungen bauen die Felder nicht mehr neu
  auf, während jemand tippt.
- **Automatik-Teile laufen unabhängig:** Strikes und „Aufgenommen am“ brauchten bisher eine
  Spalte „Allgemeines“ – jetzt nicht mehr.
- **Demo-Modus + automatischer Browser-Test** (`?ctdemo`, `dev/e2e.js`, 26 Prüfungen).
- Modernes JavaScript, keine Abhängigkeit von `power-up.min.css`, Schrift lokal (DSGVO).

## Visuell

- Gemeinsames Design-System für alle Seiten, Hell/Dunkel passend zum Trello-Theme.
- Overview: Kacheln mit Statusfarben, Rangleiter mit Belegung und „x bereit“,
  klare Einträge, Aktionsfelder mit Vorher/Nachher, Skeleton beim Laden.
- Kartenrückseite: farbige Felder, leere Felder klar als leer erkennbar, Speicher-Rückmeldung am Feld.
- Einstellungen: Farbauswahl per Farbpunkt, Speicher-Anzeige des Boards (x / 4096 Zeichen),
  feste Speicherleiste mit Status.

## Funktionell (neu)

- **Statuszeile auf der Kartenrückseite:** Plausibilität mit Begründung, fehlende Pflichtfelder,
  Beförderungsstatus (mit Kriterien als Tooltip), Testzeit, Strike.
- **„Rückgängig“ direkt nach jeder Aktion** (Befördern, Degradieren, Testzeit, Strike) als Meldung unten.
- **Kriterien ansehen** pro Person bei „Rang voll“, „Bald möglich“, „Blockiert“.
- **CSV-Export** im Personal (Excel-tauglich).
- **Tastatur:** `/` Suche, `1`–`7` Ansichten, `R` neu laden, `Esc` schließt; `Strg+S` speichert Einstellungen.
- **Forumsvorlage:** Live-Vorschau mit Beispielen für alle Eintragsarten, Platzhalter per Klick einfügen.
- **Feld-Option „Kein Badge auf der Karte“** (abwärtskompatibel gespeichert).
- Einstellungen: Systemfelder markiert, Warnung beim Löschen, Prüfung mit Sprung zum fehlerhaften Feld,
  Warnung beim Verlassen mit ungespeicherten Änderungen.
- Board-Buttons mit Icons.

## Behobene Fehler

1. **Doppelte IDs fehlten in „Als Nächstes“** – es wurde auf den falschen Problem-Typ geprüft.
2. **Kartenrückseite/Badges kannten „Interesenten“ nicht** (das Overview schon) – jetzt überall gleich.
3. **Plausibilität wich ab,** wenn Ränge umbenannt wurden (Kartenrückseite/Badges hatten feste Listen).
4. **„Protokoll leeren“ ohne Rückfrage** – jetzt mit Bestätigung.
5. **Import-Größenprüfung** rechnete auch nicht gewählte Teile mit – jetzt nur die gewählten.
6. **Speicher-Anzeige in den Einstellungen** hatte keine Warnfarben (fehlendes CSS).
7. **Automatik brach ohne Spalte „Allgemeines“ komplett ab** (auch Strikes und neue Karten).
8. **Adjutanten-Überbelegung** hatte keine Priorität und landete in „Daten prüfen“ ganz unten.
9. **Veralteter Hinweistext** („Tab Beförderungskriterien“) korrigiert.
10. **Degradieren zeigte im Formular das alte Beförderungsdatum,** obwohl es auf heute gesetzt wird.
11. Connector übergibt jetzt den API-Key an Trello (`getRestApi` im Hintergrund).

## Entfernt

- `edit.html` / `edit.js` – wurden nirgends mehr verwendet.
