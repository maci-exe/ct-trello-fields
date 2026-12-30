/* Ein Codepfad für Kartenrückseite (Autosave) und alten Dialog (Speichern).
   Pro Änderung nur geänderte Felder mit dem letzten Trello-Stand zusammenführen. */
(() => {
    const t = window.TrelloPowerUp.iframe();
    CTUI.init(t);
    // Auf der Kartenrückseite zählt das umgebende Trello-Design, auch wenn
    // für die separate Übersicht ein anderes Farbschema ausgewählt wurde.
    const hostTheme = t.getContext()?.theme;
    if (hostTheme === 'light' || hostTheme === 'dark') document.documentElement.dataset.theme = hostTheme;
    const manual = !!window.CT_MANUAL_SAVE;
    const byId = id => document.getElementById(id);
    const form = byId('ctFields'), grid = byId('fieldsGrid'), retry = byId('retry');
    const controls = new Map(), pending = new Map();
    let schema, current, listName, allowed, loading = 0, checking = false, saving = false;
    const resize = () => Promise.resolve(t.sizeTo('#ctFields')).catch(() => {});
    const info = (message, kind = '') => {
        byId('status').textContent = message;
        byId('status').className = kind;
        resize();
    };
    function warn() {
        const node = byId('plausibilityWarning');
        const issues = CTRules.issues(schema, current, listName);
        node.hidden = !issues.length;
        node.textContent = issues.map(issue => issue.text).join(' ');
        resize();
    }
    const knownColors = new Set(CT_COLOR_OPTIONS.map(entry => entry.value));
    function fillClass(color) {
        return 'ct-fill-' + (knownColors.has(color) ? color : 'light-gray');
    }
    function paint(field, control) {
        control.className = fillClass(control.value && ctGetValueColor(field,control.value));
        if (field.type === 'select') control.title = ctGetDisplayValue(field,control.value) || 'Keine Auswahl';
    }
    function addOption(control, label, value, color) {
        const entry = new Option(label, value);
        entry.className = fillClass(color);
        control.add(entry);
    }

    async function flush() {
        if (!allowed || checking || saving) return;
        saving = true;
        retry.hidden = true;
        if (manual) byId('submit').disabled = true;
        try {
            while (pending.size) {
                info('Speichere …');
                const batch = new Map(pending);
                const data = await t.get('card','shared','characterData',{});
                const live = CTRules.values(data);
                const next = {...live, ...Object.fromEntries(batch)};
                await t.set('card','shared','characterData',{v:2,values:next});
                for (const [id,value] of batch) if (pending.get(id) === value) pending.delete(id);
                if (batch.has('unit') && unitId(live.unit) !== unitId(next.unit)) {
                    info('Checkliste der Untereinheit wird angepasst …');
                    note = await syncUnitChecklist(live.unit, next.unit);
                }
            }
            info(note ? 'Gespeichert ✓ · ' + note : 'Gespeichert ✓', note && /nicht/.test(note) ? 'error' : 'ok');
            note = '';
            if (manual) await t.closeModal();
        } catch (error) {
            retry.hidden = manual;
            info('Änderung nicht gespeichert. ' + (error.message || 'Bitte erneut versuchen.'),'error');
        } finally {
            saving = false;
            if (manual) byId('submit').disabled = false;
        }
    }

    let note = '';
    const unitId = value => window.ctUnitOptionId ? ctUnitOptionId(schema,value) : (value || '');

    // Untereinheit geändert: Checkliste von der Karte "Checklisten Untereinheit"
    // kopieren, alte Checkliste nur entfernen, wenn darin nichts abgehakt ist.
    async function syncUnitChecklist(previous, next) {
        if (!window.ctSyncUnitChecklist) return '';
        try {
            const tokenInfo = await ctRestGetTokenInfo(t);
            if (!tokenInfo?.token || !tokenInfo.write)
                return 'Checkliste nicht angepasst: Schreibzugriff fehlt (im CT Overview erlauben).';
            const [cards, me] = await Promise.all([t.cards('id','name'), t.card('id')]);
            if (!ctFindUnitMaster(cards)) return 'Karte „Checklisten Untereinheit“ nicht gefunden, Checkliste nicht angepasst.';
            const result = await ctSyncUnitChecklist(tokenInfo.token, me.id, previous, next, schema, cards);
            return [result.added && 'Checkliste „' + result.added + '“ hinzugefügt',
                result.removed && '„' + result.removed + '“ entfernt',
                result.kept && '„' + result.kept + '“ bleibt (schon etwas abgehakt)'].filter(Boolean).join(', ');
        } catch (error) {
            console.warn('CT Fields – Checkliste Untereinheit', error);
            return 'Checkliste konnte nicht angepasst werden.';
        }
    }

    async function checkSlot(optionId) {
        const [cards, lists, me] = await Promise.all([t.cards('id','name','idList'),t.lists('id','name'),t.card('id')]);
        const members = new Set(lists.filter(l => CTRules.members.includes(CTRules.list(l.name))).map(l => l.id));
        const values = {};
        await Promise.all(cards.filter(c => members.has(c.idList)).map(async card => {
            values[card.id] = CTRules.values(await t.get(card.id,'shared','characterData',{}));
        }));
        values[me.id] = {...current,adjutant:optionId};
        return ctHeadcountPlan(cards,lists,values,schema).find(entry =>
            entry.kind === 'adjutant:' + optionId && entry.max && entry.count > entry.max);
    }

    async function change(field, control) {
        if (!allowed) return;
        const next = control.value.trim(), prev = ctNormalizeValue(field,current[field.id]);
        if (prev === next) return;
        if (field.id === 'adjutant' && next && field.type === 'select') {
            checking = control.disabled = true;
            if (manual) byId('submit').disabled = true;
            info('Prüfe Adjutantenplätze …');
            let error;
            try {
                const full = await checkSlot(next);
                if (full) error = full.label + ' ist voll (' + (full.count-1) + '/' + full.max + '). Auswahl zurückgesetzt.';
            } catch {
                error = 'Platz konnte nicht geprüft werden. Bitte erneut auswählen.';
            } finally {
                checking = control.disabled = false;
                if (manual) byId('submit').disabled = false;
            }
            if (error) {
                control.value = prev;
                paint(field,control);
                byId('slotWarning').textContent = error;
                byId('slotWarning').hidden = false;
                info('Adjutant unverändert.','error');
                if (!manual && pending.size) flush();
                return;
            }
        }
        if (field.id === 'adjutant') byId('slotWarning').hidden = true;
        current[field.id] = next;
        pending.set(field.id,next);
        paint(field,control);
        warn();
        if (manual) info('Ungespeicherte Änderungen');
        else flush();
    }

    function add(field, index) {
        const wrapper = document.createElement('div'), label = document.createElement('label');
        const choice = field.type === 'select';
        const control = document.createElement(choice ? 'select' : 'input');
        wrapper.className = 'field';
        label.htmlFor = control.id = 'ct-' + index;
        label.title = label.textContent = field.label;
        control.dataset.field = field.id;
        const value = ctNormalizeValue(field,current[field.id]);
        if (choice) {
            addOption(control,'Keine Auswahl','');
            for (const option of field.options || []) addOption(control,option.label,option.id,option.color);
            if (value && !ctFindOption(field,value)) addOption(control,value+' (Altwert)',value);
        } else {
            control.type = field.type === 'date' ? 'date' : 'text';
            control.placeholder = field.id === 'ctId' ? 'z. B. 62-7597' : 'Eintragen';
        }
        control.value = value || '';
        control.disabled = !allowed;
        paint(field,control);
        control.addEventListener('input', () => paint(field,control));
        control.addEventListener('change', () => change(field,control));
        control.addEventListener('keydown', e => {
            if (e.key === 'Enter' && !choice) { e.preventDefault(); control.blur(); }
        });
        controls.set(field.id,control);
        wrapper.append(label,control);
        grid.append(wrapper);
    }

    retry.onclick = flush;
    form.onsubmit = event => { event.preventDefault(); if (manual) flush(); };
    if (manual) {
        byId('cancelButton').onclick = () => t.closeModal();
        byId('submit').disabled = true;
    }
    async function load() {
        if (pending.size || saving || checking || grid.contains(document.activeElement)) return;
        const ticket = ++loading;
        try {
            const [raw,data,list,legacy,permission] = await Promise.all([
                t.get('board','shared','ctSchema',null),t.get('card','shared','characterData',{}),
                t.list('name'),manual ? t.get('card','shared','rank','') : '',t.memberCanWriteToModel('card')
            ]);
            if (ticket !== loading || pending.size || saving || checking || grid.contains(document.activeElement)) return;
            allowed = !!permission;
            schema = ctDecodeSchema(raw);
            current = {...CTRules.values(data)};
            if (legacy && !current.rank) { current.rank = legacy; pending.set('rank',legacy); }
            listName = list?.name;
            grid.replaceChildren();
            controls.clear();
            schema.fields.forEach(add);
            warn();
            info(!allowed ? 'Nur lesen' : manual ? '' : 'Änderungen werden automatisch gespeichert.');
            if (manual) byId('submit').disabled = !allowed;
            await resize();
        } catch (error) {
            info('Felder konnten nicht geladen werden. Karte erneut öffnen.','error');
        }
    }
    t.render(load);
})();
