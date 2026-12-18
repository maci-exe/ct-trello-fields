/* Bedienelemente für alle drei Trello-Oberflächen. */
window.CTUI = (() => {
    const paths = {
        menu:'M3 6h18M3 12h18M3 18h18', close:'M6 6l12 12M6 18 18 6',
        refresh:'M20 5v5h-5M4 19v-5h5M20 10A8.3 8.3 0 0 0 5 7M4 14a8.3 8.3 0 0 0 15 3',
        search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
        sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
        moon:'M20.5 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11 11Z',
        calendar:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2ZM7 3v4m10-4v4M3 10h18M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1',
        units:'M12 2l10 5-10 5L2 7zM2 12l10 5 10-5M2 17l10 5 10-5',
        arrow:'M4 12h16m-6-6 6 6-6 6', right:'m9 6 6 6-6 6',
        ranks:'M3 8l9-5 9 5M3 14l9-5 9 5M3 20l9-5 9 5',
        tasks:'M4 5l2 2 3-4m3 2h8M4 12l2 2 3-4m3 2h8M4 19l2 2 3-4m3 2h8',
        export:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
        copy:'M9 8h11v13H9zM5 16H3V3h12v2', check:'m4 12 5 5L20 6',
        gear:'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM9 3h6l1 3 3 1 2 4-2 2v4l-4 3-3-1-3 1-4-3v-4l-2-2 2-4 3-1z'
    };
    const icon = key => '<svg class="symbol" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[key]+'"/></svg>';
    const root = document.documentElement;
    const menu = document.querySelector('.menu');
    const toggle = document.querySelector('[data-theme-button]');
    const side = document.querySelector('.side');
    let timer;
    function toast(message) {
        const node = document.querySelector('#toast');
        if (!node) return;
        clearTimeout(timer);
        node.textContent = message;
        node.hidden = false;
        timer = setTimeout(() => { node.hidden = true; }, 3500);
    }
    function apply(theme) {
        root.dataset.theme = theme;
        if (toggle) toggle.innerHTML = theme === 'dark' ? icon('sun')+'Heller Modus' : icon('moon')+'Dunkler Modus';
    }
    function init(t) {
        let choice;
        try { choice = localStorage.getItem('ct.theme'); } catch {}
        const theme = choice || t.getContext()?.theme;
        apply(['light','dark'].includes(theme) ? theme : matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    }
    function collapse() {
        side?.classList.remove('expanded');
        if (menu) {
            menu.setAttribute('aria-expanded','false');
            menu.setAttribute('aria-label','Menü öffnen');
            menu.innerHTML = icon('menu');
        }
    }
    document.querySelectorAll('[data-icon]').forEach(n => n.innerHTML = icon(n.dataset.icon));
    toggle?.addEventListener('click', () => {
        apply(root.dataset.theme === 'dark' ? 'light' : 'dark');
        try { localStorage.setItem('ct.theme',root.dataset.theme); } catch {}
        collapse();
    });
    menu?.addEventListener('click', () => {
        if (side.classList.contains('expanded')) return collapse();
        side.classList.add('expanded');
        menu.setAttribute('aria-expanded','true');
        menu.setAttribute('aria-label','Menü schließen');
        menu.innerHTML = icon('close');
    });
    document.querySelector('#nav')?.addEventListener('click', e => {
        if (e.target.closest('[data-go],[data-tab],[data-toggle]')) collapse();
    });
    window.addEventListener('keydown', e => {
        if (e.key === 'Escape' && side?.classList.contains('expanded')) collapse();
        const dialog = document.querySelector('.confirm-overlay');
        if (!dialog || e.key !== 'Tab') return;
        const nodes = [...dialog.querySelectorAll('button:enabled,input:enabled,select:enabled')];
        if (nodes.length && document.activeElement === nodes[e.shiftKey ? 0 : nodes.length-1]) {
            e.preventDefault();
            nodes[e.shiftKey ? nodes.length-1 : 0].focus();
        }
    });
    return {init, icon, toast, collapse};
})();
