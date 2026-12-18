/* Gleiche Regeln in Übersicht, Kartenrückseite und Badges. IDs bleiben stabil,
   auch wenn die sichtbaren Beschriftungen im Schema geändert werden. */
window.CTRules = (() => {
    const ranks = Object.freeze({
        interessenten: 'private-first-class', 'lance corporal': 'lance-corporal',
        corporal: 'corporal', sergeant: 'sergeant', 'staff sergeant': 'staff-sergeant',
        'sergeant major': 'sergeant-major', lieutenant: 'lieutenant',
        'first lieutenant': 'first-lieutenant', captain: 'captain', major: 'major', commander: 'commander'
    });
    const positions = Object.freeze({
        'lance-corporal': 'mannschaft', corporal: 'mannschaft',
        sergeant: 'unteroffizierebene', 'staff-sergeant': 'unteroffizierebene',
        'sergeant-major': 'unteroffizierebene', lieutenant: 'fuehrungsebene',
        'first-lieutenant': 'fuehrungsebene', captain: 'hohe-fuehrungsebene',
        major: 'hohe-fuehrungsebene', commander: 'hohe-fuehrungsebene'
    });
    const field = (schema, id) => schema?.fields?.find(f => f.id === id) || null;
    const list = name => String(name || '').replace(/↓/g, '').replace(/\s+/g,' ').trim()
        .toLowerCase().replace(/^interesenten$/, 'interessenten');
    const values = data => (data?.v === 2 ? data.values : data) || {};
    const label = (f, id) => f?.options?.find(o => o.id === id)?.label || id;

    function issues(schema, data, name) {
        const expected = ranks[list(name)];
        const rf = field(schema, 'rank'), pf = field(schema, 'position');
        const rank = rf && ctNormalizeValue(rf, data.rank);
        if (!Object.hasOwn(ranks, list(name)) || !Object.values(ranks).includes(rank)) return [];
        const result = [];
        if (rank !== expected) result.push({ kind:'list-rank', severity:'warning', priority:75,
            text: 'Rang passt nicht zur Liste. Erwartet wird ' + label(rf, expected) + '.' });
        if (pf && positions[rank] && ctNormalizeValue(pf, data.position) !== positions[rank])
            result.push({kind:'rank-position', severity:'warning', priority:70,
                text:'Zum Rang gehört die Position „' + label(pf, positions[rank]) + '“.'});
        return result;
    }

    function missing(schema, data, name) {
        const rf = field(schema, 'rank');
        const pfc = list(name) === 'interessenten' || (rf && ctNormalizeValue(rf, data.rank) === 'private-first-class');
        const required = { rank:'Rang', position:'Position', promotion:'Letzte Beförderung', ctId:'ID' };
        return Object.keys(required).filter(id => !(id === 'position' && pfc) && !String(data[id] ?? '').trim())
            .map(id => field(schema,id)?.label || required[id]);
    }

    function date(value) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const [y,m,d] = value.split('-').map(Number);
        const result = new Date(y, m-1, d);
        return result.getFullYear() === y && result.getMonth() === m-1 && result.getDate() === d ? result : null;
    }
    function format(value) {
        return date(value) ? value.split('-').reverse().join('.') : value || '';
    }
    const colors = Object.freeze({'light-gray':'#91a1b7', red:'#f57377', blue:'#4b9eff', green:'#3bc8a0',
        purple:'#aa8aff', orange:'#ff955c', yellow:'#f0bf50', sky:'#55cfea', lime:'#98bd55'});
    const color = key => Object.hasOwn(colors,key) ? colors[key] : colors['light-gray'];
    return Object.freeze({ranks,positions,field,list,values,issues,missing,date,format,color,
        monitored:Object.keys(ranks), members:Object.keys(ranks).slice(1)});
})();
