/* Daten für die Übersicht. Ohne DOM oder Netzwerk auswertbar. */
function buildResult(schema, sources) {
    const result = {
        memberCount:0, testCount:0, incompleteCount:0, plausibilityCount:0,
        testRunning:0, testSoon:0, testExpired:0,
        items:[], tests:[], issues:[], duplicateIds:[], ranks:[], units:[]
    };
    const rank = CTRules.field(schema,'rank'), unit = CTRules.field(schema,'unit');
    function buckets(options) {
        return new Map((options || []).map(({id,label,color}) => [id,{id,label,color,count:0}]));
    }
    const ranks = buckets(rank?.options?.filter(o => o.id !== 'high-general' && o.label.toLowerCase() !== 'high general'));
    const units = buckets(unit?.options);
    const ids = new Map(), today = getToday();
    let commander = false;
    for (const {card,list,values} of sources) {
        const isMember = CTRules.members.includes(list.normalized);
        const missing = CTRules.missing(schema,values,list.normalized);
        const plausibilityIssues = CTRules.issues(schema,values,list.normalized);
        const rankId = rank ? ctNormalizeValue(rank,values.rank) : '';
        const unitId = unit ? ctNormalizeValue(unit,values.unit) : '';
        const ctId = String(values.ctId ?? '').trim();
        const testStatus = getTestStatus(values.testUntil);
        const problems = missing.map(name => ({kind:'missing',text:name+' fehlt',severity:'muted',priority:20}));
        problems.push(...plausibilityIssues);
        const item = {card,list,values,isMember,missing,plausibilityIssues,testStatus,ctId,rankId,unitId,
            duplicateId:false, problems};
        if (isMember && (list.normalized !== 'commander' || !commander)) {
            result.memberCount++;
            if (list.normalized === 'commander') commander=true;
        }
        if (ranks.has(rankId)) {
            const row = ranks.get(rankId);
            row.count = rankId === 'commander' ? 1 : row.count+1;
        }
        if (units.has(unitId) && isMember && !['major','commander'].includes(list.normalized))
            units.get(unitId).count++;
        if (missing.length) result.incompleteCount++;
        if (plausibilityIssues.length) result.plausibilityCount++;
        if (values.testUntil) result.testCount++;
        for (const f of schema.fields.filter(f=>f.type==='date')) {
            if (values[f.id] && !CTRules.date(values[f.id]))
                problems.push({kind:'date',severity:'warning',priority:65,text:f.label+' ist kein gültiges Datum'});
        }
        if (testStatus) {
            result.tests.push({card,item,date:values.testUntil,status:testStatus});
            result[{expired:'testExpired',soon:'testSoon',running:'testRunning'}[testStatus.id]]++;
            if (testStatus.id==='soon') problems.push({kind:'test-soon',text:'Testzeit läuft bald ab',severity:'warning',priority:60});
            if (testStatus.id==='expired') problems.push({kind:'test-expired',text:'Testzeit abgelaufen',severity:'error',priority:90});
        }
        if (ctId) {
            const key = ctId.toLowerCase();
            if (!ids.has(key)) ids.set(key,{id:ctId,items:[]});
            ids.get(key).items.push(item);
        }
        item.promotion = state.promo ? ctEvaluatePromotion({
            schema,promo:state.promo,abbrIndex:state.abbrIndex,rankId,
            promotionDate:values.promotion || '',testUntil:values.testUntil || '',
            labels:card.labels || [],checklists:card.checklists || [],
            plausibilityCount:plausibilityIssues.length,missingCount:missing.length,today
        }) : null;
        result.items.push(item);
    }
    for (const group of ids.values()) {
        if (group.items.length < 2) continue;
        result.duplicateIds.push(group);
        for (const item of group.items) {
            item.duplicateId=true;
            item.problems.push({kind:'duplicate-id',text:'ID '+group.id+' doppelt vergeben',severity:'error',priority:100});
        }
    }
    result.ranks = [...ranks.values()];
    result.units = [...units.values()];
    result.items.sort((a,b)=>a.card.name.localeCompare(b.card.name,'de'));
    result.issues = result.items.filter(i=>i.problems.length).sort((a,b)=>getItemPriority(b)-getItemPriority(a));
    result.tests.sort((a,b)=>a.status.days-b.status.days);
    return result;
}
function getItemPriority(item) {
    return Math.max(0,...item.problems.map(p=>p.priority || 0));
}
