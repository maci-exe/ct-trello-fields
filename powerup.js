/* Trello lädt die Connector-Seite in einem eigenen, unsichtbaren Iframe. */
(() => {
    const signed = (t, file) => t.signUrl('./' + file + '?v=' + Date.now(), {v:String(Date.now())});
    function modal(text, condition, file, title = text) {
        return {text, condition, callback: t => t.modal({title, url:signed(t,file), fullscreen:true})};
    }

    async function badges(t) {
        window.ctHeadcountSchedule?.(t);
        try {
            const [raw, data, list] = await Promise.all([
                t.get('board','shared','ctSchema',null), t.get('card','shared','characterData',{}), t.list('name')
            ]);
            const schema = ctDecodeSchema(raw), values = CTRules.values(data);
            const result = schema.fields.filter(f => values[f.id]).map(f => {
                const value = ctGetDisplayValue(f, values[f.id]);
                return {text:f.label + ': ' + (f.type === 'date' ? CTRules.format(value) : value),
                    color:ctGetValueColor(f,values[f.id])};
            });
            if (CTRules.issues(schema,values,list?.name).length)
                result.push({text:'⚠ Plausibilitätsfehler',color:'yellow'});
            return result;
        } catch (error) {
            console.error('CT Fields – Badges', error);
            return [];
        }
    }

    window.TrelloPowerUp.initialize({
        'board-buttons': () => [
            modal('CT Overview','edit','dashboard.html'),
            modal('CT Fields','admin','settings.html','CT Fields – Einstellungen')
        ],
        'card-back-section': t => ({title:'CT Fields',icon:t.signUrl('./icon.svg'),
            content:{type:'iframe',url:signed(t,'fields.html'),height:350}}),
        'card-badges':badges
    });
})();
