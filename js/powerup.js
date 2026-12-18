/*
 * CT Fields – Verbindung zu Trello (Connector)
 *
 *   Board-Buttons:  CT Overview (Schreibrecht) · CT Fields (Admins)
 *   Kartenrückseite: Felder (fields.html)
 *   Karten-Badges:  ein Badge pro Feld + Plausibilitätswarnung
 *   Automatik:      Mitgliederzahlen, Besetzung, Strikes (js/sync.js)
 */
(function () {
    'use strict';

    const CT = window.CT;
    const util = CT.util;

    const base = new URL('.', location.href).href;
    const fresh = (page) => './' + page + '?v=' + Date.now();
    const icon = (name) => ({ dark: base + 'assets/icon-' + name + '-white.svg', light: base + 'assets/icon-' + name + '-black.svg' });

    window.TrelloPowerUp.initialize({

        'board-buttons': () => [
            {
                text: 'CT Overview',
                icon: icon('overview'),
                condition: 'edit',
                callback: (t) => t.modal({ title: 'CT Overview', url: t.signUrl(fresh('dashboard.html')), fullscreen: true })
            },
            {
                text: 'CT Fields',
                icon: icon('settings'),
                condition: 'admin',
                callback: (t) => t.modal({ title: 'CT Fields – Einstellungen', url: t.signUrl(fresh('settings.html')), fullscreen: true })
            }
        ],

        'card-back-section': (t) => ({
            title: 'CT Fields',
            icon: base + 'icon.svg',
            content: { type: 'iframe', url: t.signUrl(fresh('fields.html')), height: 350 }
        }),

        'card-badges': (t) => {
            // Mitgliederzahlen usw. gebündelt nachziehen
            CT.sync.schedule(t);

            return Promise.all([
                t.get('board', 'shared', 'ctSchema', null),
                t.get('card', 'shared', 'characterData', {}),
                t.list('name')
            ]).then(([rawSchema, data, list]) => {
                const schema = CT.schema.decode(rawSchema);
                const values = CT.schema.extractValues(data);
                const listKey = util.normalize(list && list.name);
                const badges = [];

                schema.fields.forEach((field) => {
                    const value = values[field.id];
                    if (!value || field.hideBadge) return;
                    let text = CT.schema.displayValue(field, value);
                    if (field.type === 'date') text = util.formatDate(text);
                    badges.push({ text: field.label + ': ' + text, color: CT.schema.valueColor(field, value) });
                });

                if (CT.rules.plausibility(schema, values, listKey).length) {
                    badges.push({ text: '⚠ Plausibilitätsfehler', color: 'yellow' });
                }

                return badges;
            }).catch((error) => {
                console.error('CT Fields Badges:', error);
                return [];
            });
        }

    }, {
        appKey: CT.config.trello.appKey,
        appName: CT.config.trello.appName
    });
})();
