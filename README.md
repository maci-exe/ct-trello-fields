# CT Fields 3.0

Deutsches Trello Power-Up für das Clone-Trooper-Board. Die Laufzeitdateien sind statisch. Zum Bereitstellen brauchst du weder Node.js noch einen Build. Auf dem Board lädt der Connector die Trello-Bibliothek von Trello. Beide Schriften, das Wappen und die Illustration liegen lokal im Projekt.

## Zuerst ausprobieren

Öffne die separat mitgelieferte Datei **CT-Fields-Demo.html** in einem aktuellen Desktop-Browser. Internet und Trello-Anmeldung sind dafür nicht erforderlich. Alle Personen sind erfunden. Änderungen bleiben im Arbeitsspeicher, bis du die ganze Seite neu lädst. Auf schmalen Bildschirmen öffnet der Menüknopf die Navigation.

1. Unter **Übersicht** findest du 23 Mitglieder, 3 Interessenten und 6 mögliche Beförderungen. Mit einem Klick auf den Rang siehst du die zugehörigen Karten.
2. Unter **Aufgaben & Termine** führt die abgelaufene Testzeit von Fynn direkt zur Entscheidung. Verlängere die Testzeit und prüfe das Ergebnis unter **Forumstext**. Dort kannst du die Aktion zurücknehmen.
3. Suche auf der Startseite mit `/` nach `Dash LCPL`. Befördere Dash zum Corporal, aktiviere die Testzeit und prüfe die Änderungen im Protokoll. Öffnest du die Person selbst, erscheinen die Kartenfelder.
4. Unter **Besetzung → Adjutanten** ist RMC mit zwei von zwei Plätzen voll. Versuche bei Nova auf der Karte, RMC auszuwählen. Der bisherige Wert muss erhalten bleiben.
5. Unter **Personal** kannst du die gefilterten Karten als CSV exportieren. In der Demo führt **Einstellungen** im Seitenmenü zur Konfiguration. Dort kannst du Kategorien suchen, die Fortbildungsmatrix ändern oder einen Export unter **Sicherung** prüfen.

Die Demo simuliert die Trello-Schnittstelle. Sie zeigt die Kartenfelder in einem eigenen Dialog. Das Trello-Board selbst, seine Berechtigungsdialoge und die Kartenvorderseite werden dabei nicht nachgebildet. Für die Anbindung an Trello dient `index.html` als Connector.

## Bestehendes Power-Up aktualisieren

1. Sichere die bisherige Webversion. Exportiere im bisherigen Power-Up über **CT Fields → Sicherung** die Einstellungen. Sichere zusätzlich die wichtigen Karteninhalte. Der Einstellungs-Export umfasst Felder, Beförderungsregeln und Forumsvorlage. Er enthält keine Kartendaten, Listen, Checklisten, personenbezogenen Protokolle oder Tokens.
2. Prüfe die Version zuerst auf einem Testboard mit passenden Listen und Beispielkarten. Für eine getrennte Testinstallation nutze eine eigene Test-Power-Up-ID und den dafür eingerichteten App-Key. Kontrolliere beim Import auf einem anderen Board besonders die Zuordnung der Strike-Labels.
3. Für das Update im bisherigen Hosting entpackst du das ZIP und kopierst alle HTML-, JS- und CSS-Dateien aus der obersten Ebene, `icon.svg` und den vollständigen Ordner `assets/` zusammen an die bisherige Stelle. `tests/` und diese Anleitung brauchst du auf dem Webserver nicht. Vermeide einen zusätzlichen Ordner vor `index.html`.
4. Behalte für das bestehende Board **Power-Up-ID, Connector-URL und bisherigen HTTPS-Ursprung** bei. Der öffentliche App-Key aus dem Ausgangsprojekt steht bereits in `config.js`. Bei geändertem Hosting muss der neue Ursprung für diesen Key erlaubt sein. Keine persönlichen Tokens oder Secrets ins Repository schreiben. Aktive Fähigkeiten sind `board-buttons`, `card-badges` und `card-back-section`.
5. Lade das Board neu. **CT Overview** ist für Bearbeiter vorgesehen, **CT Fields** für Board-Admins. Wenn Trello einen Zugriff anfordert, prüfe die angezeigte App. Der übernommene Autorisierungsablauf fordert Lese- und Schreibzugriff ohne festes Ablaufdatum an. Trenne die Verbindung in Trello, wenn der Zugriff nicht mehr benötigt wird.
6. Prüfe eine bestehende Karte samt eigenen Feldern, die Gesamtzahl, einen Rangwechsel mit Rückgängig und einen Probeexport. Prüfe die Darstellung auf einem breiten und einem schmalen Bildschirm. Für ein Zurücksetzen des Codes spielst du die gesicherte Webversion wieder ein. Bereits erfolgte Board-Änderungen bleiben dabei bestehen.

**Automatik auf einem echten Board.** Schon beim Öffnen können mit Schreibzugriff die bekannten Zählkarten und Namenslisten aktualisiert, neue Karten ergänzt und abgelaufene Strikes verarbeitet werden. Die Automatik läuft im geöffneten Power-Up. Es gibt keinen externen, rund um die Uhr aktiven Dienst. Titel wie `[23/30] Mitglieder` in **Allgemeines** und `RMC [2/2]` in **Adjutanten** steuern die Zählung. Bestehende Listenblöcke in diesen Karten werden dabei aktualisiert.

## Regeln und Daten

- Die Rangfolge und die Kriterien kommen aus der Konfiguration. **Interessenten** und **Interesenten** werden erkannt, auch mit Pfeil. PFC braucht keine Position. Commander zählt für die Gesamtstärke höchstens einmal. Major und Commander belegen keinen Platz in Untereinheiten.
- Die Wartezeit beginnt am späteren Datum aus letzter Beförderung und Testzeitende. Bei null Tagen Wartezeit und gleichem Datum wird der Tag nach dem Testzeitende verwendet. Das Ende selbst zählt noch zur Testzeit.
- Ein ausdrücklich in der Matrix vorgeschriebener Punkt zählt auch dann als offen, wenn er auf der Karte ganz fehlt. Für neue Einträge gilt die bestehende Auswertung der Rangangaben wie `(ab SGT)`. Die Ausnahmemöglichkeit für manuelle Rangentscheidungen mit Warnung bleibt erhalten.
- Kann eine gewählte Adjutantenzuweisung wegen eines Datenfehlers nicht geprüft werden, bleibt der vorherige Wert erhalten. Ohne passende Limitkarte gibt es wie bisher keine erfundene Obergrenze.
- Der Karteneditor schreibt geänderte Felder gesammelt und übernimmt sonstige Werte aus dem aktuellen Kartenstand. `characterData` wird im Format `{v:2,values:{…}}` gespeichert. Flache Altwerte bleiben lesbar. Das Board verwendet weiter `ctSchema`, `ctPromo` und `ctForum`. `ctForumLog` liegt im privaten Board-Speicher des jeweiligen Nutzers.
- Die Übersicht speichert die letzte Ansicht und das Farbschema lokal. Die Suche kombiniert Namen, CT-ID, Kürzel, Rang, Liste, Untereinheit und Adjutant. `Esc` schließt die offene Aktion oder löscht die Suche. CSV-Dateien enthalten auch eigene Felder und können sensible Personaldaten enthalten.
- Mehrere Trello-Schreibvorgänge sind keine atomare Transaktion. Bei einem fehlgeschlagenen Feldwechsel versucht das Power-Up, die Karte zurückzuschieben. Fehler am Beschreibungstext oder Protokoll können nach einem erfolgreichen Rangwechsel auftreten. Prüfe dann vor einem weiteren Klick Liste, Felder, Beschreibung und Protokoll. Gleichzeitige Bearbeitungen zwischen letzter Prüfung und Speichern bleiben möglich.
- Forumstexte werden erstellt und können kopiert werden. Es wird nichts automatisch im Forum veröffentlicht. Leere dein Protokoll erst nach der Prüfung. Damit entfallen die zugehörigen Rückgängig-Aktionen.

## Technik und Tests

| Dateien | Aufgabe |
| --- | --- |
| `index.html`, `powerup.js` | Trello-Connector, Buttons, Badges und Kartensektion |
| `config.js`, `rules.js`, `analysis.js` | Schema und Kriterien, gemeinsame Regeln, Auswertung |
| `trello.js`, `headcount.js` | REST-Zugriffe, Zählkarten, Aufnahme und Strike-Verlauf |
| `dashboard.*`, `overview.js` | Navigation, Suche, Aufgaben, Besetzung, CSV und Personalaktionen |
| `fields.*`, `edit.*` | Kartenrückseite und kompatibler Speicherdialog |
| `settings.*`, `settings-ui.js`, `backup.js` | Felder, Regeln, Matrix und Sicherung |
| `ui.*`, `icon.svg`, `assets/` | Design, Symbole, lokale Schriften und Lizenzen |

Die Tests benötigen nur Node.js. Geprüft wurde mit Node.js 24. Im entpackten Projektordner ausführbar.

```sh
node --test --test-reporter=spec tests/ct-fields.test.cjs
node tests/build-demo.cjs CT-Fields-Demo.html
```

Für den Vergleich mit dem ursprünglichen ZIP gib zusätzlich den Pfad zum entpackten Original an. Der Ordner muss die ursprünglichen Dateien `dashboard.js`, `headcount.js` und `config.js` direkt enthalten. In PowerShell geht das so.

```powershell
$env:CT_BASELINE = '..\ct-trello-fields-main'
node --test --test-reporter=spec tests/ct-fields.test.cjs
Remove-Item Env:CT_BASELINE
```

**Testergebnis vom 18.12.2026** · 38 Prüfungen im Projekt plus eine zusätzliche Vergleichsprüfung mit dem Upload. Die Tests laufen mit simulierten Trello-Antworten und vereinfachtem DOM in Node.js. Sie prüfen auch die Skripte der erzeugten Demo. Browserdarstellung, echte OAuth-Freigabe, Trello-Iframes und Schreibvorgänge auf einem Live-Board sind hier nicht verifiziert.

| Messung im selben Test mit 26 Personenkarten | Ausgangsprojekt | 3.0 |
| --- | ---: | ---: |
| Mitglieder / Interessenten | 23 / 3 | 23 / 3 |
| Möglich / Rang voll / bald / blockiert | 6 / 1 / 10 / 8 | 6 / 1 / 10 / 8 |
| Testzeiten / Strikes / Karten mit Datenfehlern | 5 / 2 / 4 | 5 / 2 / 4 |
| Aufrufe für `characterData` bei unveränderter Aktualisierung | 52 | 26 |
| REST-Leseaufrufe unter `/boards/` bei derselben Aktualisierung | 3 | 2 |

Die Aufrufzahlen gelten nur für diesen unveränderten Teststand. Sie messen keine Ladezeit. Vor echten Änderungen fallen weitere Prüfungen an. Der Vergleich bezieht sich ausschließlich auf das gelieferte Ausgangsprojekt.

## Zwei Versionen fair vergleichen

Verwende jeweils denselben frischen Teststand. Prüfe, wie schnell du eine fällige Testzeit findest, eine Beförderung mit Testzeit protokollierst und eine überfüllte Zuteilung erkennst. Vergleiche anschließend Liste, Rang, Position, Testdatum, Beschreibung, Label und Forumstext nach **Rückgängig**. Prüfe beide Varianten auch mit fehlenden Rechten, gleichzeitig bearbeiteten Karten, einem schmalen Fenster und Tastaturbedienung. Werte ausgelassene Daten oder unbeabsichtigte Änderungen als Funktionsfehler und beurteile das Design getrennt davon.
