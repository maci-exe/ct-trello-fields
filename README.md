# CT Fields – Trello Power-Up

Power-Up für das Clone-Trooper-Board: Felder auf der Kartenrückseite, Badges,
**CT Overview** (Beförderungen, Testzeiten, Strikes, Datenprüfung, Personal,
Forumstext) und **CT Fields – Einstellungen** (Felder, Beförderungskriterien,
Fortbildungsmatrix, Sicherung). Hintergrund-Automatik für Mitgliederzahlen,
Besetzungslisten, Adjutanten und abgelaufene Strikes.

## Installation (unverändert)

1. Dateien auf GitHub Pages hochladen (z. B. `https://maci-exe.github.io/ct-trello-fields/`).
2. Im Power-Up-Admin-Portal als Connector-URL `…/index.html` eintragen.
3. Fähigkeiten aktivieren: *Board buttons*, *Card back section*, *Card badges*.
4. API-Key steht in `config.js` → `trello.appKey`. Unter „Allowed origins“ muss die Pages-Adresse stehen.

Bestehende Boards laufen **ohne Migration** weiter: Speicherorte und Formate
(`ctSchema`, `ctPromo`, `ctForum`, `ctForumLog`, `characterData`,
Beschreibungs-Abschnitte, Kartentitel) sind identisch.

## Ausprobieren ohne Trello (Demo-Modus)

```bash
python3 -m http.server 8765
```

Dann im Browser:

- `http://localhost:8765/dashboard.html?ctdemo` – CT Overview mit Demo-Board
- `http://localhost:8765/settings.html?ctdemo` – Einstellungen
- `http://localhost:8765/fields.html?ctdemo` – Kartenrückseite (`&theme=dark` für Dunkel)
- `?ctdemo=reset` setzt das Demo-Board zurück

Der Demo-Modus (`dev/mock-trello.js`) simuliert Board, Karten, Checklisten und die
Trello-REST-API im `localStorage`. Er wird nur mit `?ctdemo` geladen.

Automatischer Funktionstest (Playwright): `node dev/e2e.js` (bei laufendem Server).

## Aufbau

| Datei | Inhalt |
|---|---|
| `config.js` | **Alles Anpassbare an einer Stelle**: Farben, Standardfelder, Rangleiter, Position je Rang, Pflichtfelder, Beförderungs-Standards, Strike-Hinweise, Forumsvorlage |
| `js/core.js` | Reine Logik: Datum, Schema, Rangleiter, Pflichtfelder/Plausibilität, Beförderungskriterien |
| `js/analysis.js` | Auswertung fürs Overview (Personen, Rangleiter, Strikes, Datenfehler) |
| `js/text.js` | Kartenbeschreibung: Beförderungs-Zeilen, Strike-Verlauf, Besetzungslisten |
| `js/sync.js` | Hintergrund-Automatik (Mitglieder, Untereinheiten, Adjutanten, Strikes, neue Karten) |
| `js/rest.js` | Trello-REST mit Wiederholung bei Ratenlimit/Netzfehlern |
| `js/ui.js` | XSS-sichere HTML-Vorlagen, Dialoge, Toasts, Icons, Theme |
| `js/powerup.js` | Connector (Buttons, Kartenbereich, Badges) |
| `js/fields.js`, `js/dashboard.js`, `js/settings.js`, `js/backup.js` | Die drei Oberflächen |
| `assets/ct.css` | Gemeinsames Design-System (Hell/Dunkel nach Trello) |
| `assets/fonts/` | Barlow Condensed (OFL), lokal – kein Google-Fonts-Aufruf |

Kein Build-Schritt nötig; alle Skripte werden mit Cache-Busting (`?v=…`) geladen.
