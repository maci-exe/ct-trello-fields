/*
 * CT Fields – Oberflächen-Helfer (alle Seiten)
 *
 *   html`…`     Vorlage, die Werte automatisch escaped (XSS-sicher).
 *               raw(…) markiert bereits sicheres HTML.
 *   icon(name)  SVG-Icon
 *   theme(t)    Hell/Dunkel wie in Trello
 *   dialog()    Modaler Dialog mit Fokusfalle, confirm() als Kurzform
 *   toast()     Kurzmeldung unten, optional mit Aktion ("Rückgängig")
 *   store       localStorage ohne Fehler, wenn gesperrt
 */
(function (root) {
    'use strict';

    const CT = root.CT = root.CT || {};
    const util = CT.util;


    // ==================================================================
    // HTML-VORLAGEN
    // ==================================================================

    class Raw {
        constructor(value) { this.value = String(value); }
        toString() { return this.value; }
    }

    const raw = (value) => (value instanceof Raw ? value : new Raw(value == null ? '' : value));

    function render(value) {
        if (value == null || value === false || value === true) return '';
        if (value instanceof Raw) return value.value;
        if (Array.isArray(value)) return value.map(render).join('');
        return util.escape(value);
    }

    function html(strings, ...values) {
        let out = strings[0];
        for (let i = 0; i < values.length; i++) out += render(values[i]) + strings[i + 1];
        return new Raw(out);
    }


    // ==================================================================
    // ICONS (24er Raster, Strich)
    // ==================================================================

    const ICONS = {
        overview: '<rect x="3" y="3" width="7" height="9" rx="1.6"/><rect x="14" y="3" width="7" height="5" rx="1.6"/><rect x="14" y="12" width="7" height="9" rx="1.6"/><rect x="3" y="16" width="7" height="5" rx="1.6"/>',
        promo: '<path d="M7 11l5-5 5 5"/><path d="M7 18l5-5 5 5"/>',
        test: '<path d="M6 3h12M6 21h12"/><path d="M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9"/>',
        strike: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
        data: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.4v.1"/>',
        people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 010 6.8M18.5 14.8c1.6.8 2.6 2.5 3 5.2"/>',
        forum: '<path d="M5 4h14a1 1 0 011 1v11a1 1 0 01-1 1H10l-5 4V5a1 1 0 011-1z"/><path d="M8.5 9h7M8.5 12.5h4.5"/>',
        refresh: '<path d="M20 11a8 8 0 00-14.5-4.5L4 8"/><path d="M4 3.5V8h4.5"/><path d="M4 13a8 8 0 0014.5 4.5L20 16"/><path d="M20 20.5V16h-4.5"/>',
        search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
        x: '<path d="M6 6l12 12M18 6L6 18"/>',
        check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
        checkCircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12.3l2.8 2.8L16.2 9.6"/>',
        xCircle: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
        alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.4v.1"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>',
        external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>',
        chevronDown: '<path d="M6 9l6 6 6-6"/>',
        chevronRight: '<path d="M9 6l6 6-6 6"/>',
        arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
        arrowUp: '<path d="M12 19V5M6 11l6-6 6 6"/>',
        arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
        undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 010 11H11"/>',
        trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>',
        copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
        download: '<path d="M12 4v11M7 10l5 5 5-5"/><path d="M4 19h16"/>',
        upload: '<path d="M12 20V9M7 14l5-5 5 5"/><path d="M4 5h16"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
        fields: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><rect x="3" y="12" width="8" height="8" rx="1.5"/><rect x="14" y="12" width="7" height="8" rx="1.5"/>',
        ranks: '<path d="M6 20l6-4 6 4"/><path d="M6 14l6-4 6 4"/><path d="M6 8l6-4 6 4"/>',
        list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6l.01 0M4.5 12l.01 0M4.5 18l.01 0"/>',
        sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
        shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
        key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
        calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
        star: '<path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z"/>',
        file: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5"/>',
        csv: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
        keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
        user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4.2 4-6.5 8-6.5s7 2.3 8 6.5"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        dot: '<circle cx="12" cy="12" r="3" fill="currentColor" stroke="none"/>'
    };

    function icon(name, cls) {
        return new Raw('<svg class="icon' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>');
    }


    // ==================================================================
    // THEME + SPEICHER
    // ==================================================================

    function theme(t) {
        let value = null;
        try { value = t && t.getContext ? (t.getContext() || {}).theme : null; } catch (error) { /* ohne Kontext */ }
        if (value !== 'dark' && value !== 'light') {
            value = root.matchMedia && root.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        }
        document.documentElement.setAttribute('data-theme', value);
        return value;
    }

    const store = {
        get(key, fallback) {
            try {
                const value = root.localStorage.getItem(key);
                return value === null ? fallback : value;
            } catch (error) {
                return fallback;
            }
        },
        set(key, value) {
            try { root.localStorage.setItem(key, value); } catch (error) { /* gesperrt */ }
        }
    };

    function ready() {
        document.documentElement.classList.remove('ct-loading');
    }


    // ==================================================================
    // KLEINKRAM
    // ==================================================================

    function debounce(fn, ms) {
        let timer = null;
        return function (...args) {
            clearTimeout(timer);
            timer = setTimeout(() => fn.apply(this, args), ms);
        };
    }

    const formatTime = (date) => util.pad(date.getHours()) + ':' + util.pad(date.getMinutes());

    async function copyText(text) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            try {
                await navigator.clipboard.writeText(text);
                return;
            } catch (error) { /* iframe ohne Clipboard-Recht -> Fallback */ }
        }
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:-1000px;opacity:0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) throw new Error('Kopieren nicht möglich');
    }

    function download(filename, content, type) {
        const blob = new Blob([content], { type: type || 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    /* Button während einer Aktion sperren + Text tauschen */
    async function busy(button, text, task) {
        if (!button) return task();
        const original = button.innerHTML;
        button.disabled = true;
        button.setAttribute('aria-busy', 'true');
        button.innerHTML = '<span class="spinner" aria-hidden="true"></span>' + util.escape(text);
        try {
            return await task();
        } finally {
            if (button.isConnected) {
                button.disabled = false;
                button.removeAttribute('aria-busy');
                button.innerHTML = original;
            }
        }
    }

    function flash(button, text, ms) {
        if (!button) return;
        const original = button.innerHTML;
        button.innerHTML = util.escape(text);
        setTimeout(() => { if (button.isConnected) button.innerHTML = original; }, ms || 1600);
    }


    // ==================================================================
    // TOASTS
    // ==================================================================

    let toastBox = null;

    function toast(text, options) {
        const opts = options || {};
        const kind = opts.kind || 'ok';

        if (!toastBox || !toastBox.isConnected) {
            toastBox = document.createElement('div');
            toastBox.className = 'toasts';
            toastBox.setAttribute('role', 'status');
            toastBox.setAttribute('aria-live', 'polite');
            document.body.appendChild(toastBox);
        }

        const el = document.createElement('div');
        el.className = 'toast ' + kind;
        el.innerHTML = html`${icon(kind === 'error' ? 'alert' : kind === 'info' ? 'info' : 'checkCircle')}<span>${text}</span>${
            opts.action ? html`<button type="button" class="toast-action">${opts.action.label}</button>` : ''}
            <button type="button" class="icon-btn sm" data-close aria-label="Schließen">${icon('x')}</button>`;

        let timer = null;
        const close = () => {
            clearTimeout(timer);
            el.classList.add('leaving');
            setTimeout(() => el.remove(), 180);
        };

        el.addEventListener('click', (event) => {
            if (event.target.closest('.toast-action')) {
                close();
                opts.action.run();
            } else if (event.target.closest('[data-close]')) {
                close();
            }
        });

        // Bei Hover nicht verschwinden
        const arm = () => { timer = setTimeout(close, opts.duration || (opts.action ? 8000 : 3800)); };
        el.addEventListener('mouseenter', () => clearTimeout(timer));
        el.addEventListener('mouseleave', arm);

        toastBox.appendChild(el);
        while (toastBox.children.length > 3) toastBox.firstChild.remove();
        arm();

        return close;
    }


    // ==================================================================
    // DIALOGE
    // ==================================================================

    const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

    /*
     * dialog({ kicker, kickerKind, title, body, wide, buttons, onSubmit, init, form })
     *   buttons: [{ label, kind, value, submit }]  (Reihenfolge = Anzeige)
     *   onSubmit(dialogEl, close) – false zurückgeben hält den Dialog offen
     * Rückgabe: Promise mit value des Buttons bzw. close(value); Esc/Abbruch = null
     */
    function dialog(options) {
        return new Promise((resolve) => {
            const previous = document.activeElement;
            const overlay = document.createElement('div');
            overlay.className = 'ct-overlay';

            const buttons = options.buttons || [{ label: 'OK', kind: 'primary', value: true }];
            const tagName = options.form ? 'form' : 'div';

            overlay.innerHTML = html`<${raw(tagName)} class="ct-dialog${options.wide ? ' wide' : ''}" role="${options.alert ? 'alertdialog' : 'dialog'}" aria-modal="true" aria-labelledby="ctDialogTitle"${options.form ? raw(' novalidate') : ''}>
                <div class="ct-dialog-head">
                    ${options.kicker ? html`<span class="kicker ${options.kickerKind || ''}">${options.kicker}</span>` : ''}
                    <h2 id="ctDialogTitle">${options.title}</h2>
                </div>
                <div class="ct-dialog-body">${raw(options.body || '')}</div>
                <div class="ct-dialog-foot">
                    ${buttons.map((button, index) => html`<button type="${button.submit ? 'submit' : 'button'}" class="btn ${button.kind ? 'btn-' + button.kind : ''}" data-index="${index}">${button.label}</button>`)}
                </div>
            </${raw(tagName)}>`;

            const box = overlay.firstElementChild;
            let closed = false;

            function close(value) {
                if (closed) return;
                closed = true;
                document.removeEventListener('keydown', onKey, true);
                overlay.remove();
                if (previous && previous.focus && previous.isConnected) previous.focus();
                resolve(value === undefined ? null : value);
            }

            function onKey(event) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    close(null);
                } else if (event.key === 'Tab') {
                    const items = Array.from(box.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null);
                    if (!items.length) return;
                    const first = items[0];
                    const last = items[items.length - 1];
                    if (event.shiftKey && document.activeElement === first) {
                        event.preventDefault();
                        last.focus();
                    } else if (!event.shiftKey && document.activeElement === last) {
                        event.preventDefault();
                        first.focus();
                    }
                }
            }

            overlay.addEventListener('mousedown', (event) => {
                if (event.target === overlay) close(null);
            });

            box.addEventListener('click', (event) => {
                const button = event.target.closest('[data-index]');
                if (!button || button.type === 'submit') return;
                const spec = buttons[+button.getAttribute('data-index')];
                close(spec.value === undefined ? null : spec.value);
            });

            box.addEventListener('submit', (event) => {
                event.preventDefault();
                if (options.onSubmit) {
                    const result = options.onSubmit(box, close);
                    if (result === false) return;
                    if (result !== undefined) close(result);
                } else {
                    close(true);
                }
            });

            document.addEventListener('keydown', onKey, true);
            document.body.appendChild(overlay);

            if (options.init) options.init(box, close);

            const focus = box.querySelector('[autofocus]') ||
                box.querySelector('[data-index="0"]');
            if (focus) focus.focus();
        });
    }

    /*
     * Sicherheitsabfrage. "Nein" hat den Fokus (sicherer Standard).
     * confirm({ title, kicker, kickerKind, text, warnings[], yes, no, kind })
     */
    function confirm(options) {
        const body = html`${options.text ? html`<p class="muted">${options.text}</p>` : ''}
            ${options.warnings && options.warnings.length ? html`<ul class="warn-list">${options.warnings.map((text) => html`<li>${text}</li>`)}</ul>` : ''}`;

        return dialog({
            alert: true,
            kicker: options.kicker || 'Bitte bestätigen',
            kickerKind: options.kickerKind || (options.kind === 'danger' ? 'danger' : options.warnings ? 'warn' : ''),
            title: options.title,
            body,
            buttons: [
                { label: options.no || 'Abbrechen', value: false },
                { label: options.yes || 'OK', kind: options.kind || 'primary', value: true }
            ]
        }).then((value) => value === true);
    }


    CT.ui = {
        Raw, raw, html, icon, ICONS,
        theme, store, ready,
        debounce, formatTime, copyText, download, busy, flash,
        toast, dialog, confirm
    };

})(window);
