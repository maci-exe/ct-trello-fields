/* Übersicht und Planer sind reine Ansichten des geladenen Board-Stands. */
const icon = CTUI.icon;

function matchesSearch(item) {
    const normalize = s => String(s || '').toLowerCase().normalize('NFD')
        .replace(/\p{M}/gu,'').replace(/ß/g,'ss').replace(/[-\s]/g,'');
    if (!state.search.trim()) return true;
    const fields = [item.card.name, item.ctId, abbr(item.rankId), rankLabel(item.rankId),
        optionLabel('unit',item.values.unit),optionLabel('adjutant',item.values.adjutant),item.list.name].map(normalize);
    return state.search.trim().split(/\s+/).map(normalize).every(word => fields.some(value => value.includes(word)));
}

function groupList(type) {
    const groups = (state.headcount || []).filter(g => g.group === type);
    const field = getField(state.schema,type);
    const lookup = new Set(groups.flatMap(g => g.kind.replace(/^adjutant:/,'').split(',')));
    for (const opt of field?.options || []) {
        if (lookup.has(opt.id)) continue;
        const group = {label:opt.label,group:type,kind:opt.id,color:opt.color,max:null};
        group.count = inGroup(group).length;
        if (group.count) groups.push(group);
    }
    return groups;
}
function inGroup(group) {
    const ids = group.kind.replace(/^adjutant:/,'').split(',');
    const field = getField(state.schema,group.group);
    return state.result.items.filter(i => i.isMember && field &&
        (group.group !== 'unit' || !['major','commander'].includes(i.list.normalized)) &&
        ids.includes(ctNormalizeValue(field,i.values[group.group]))).sort(sortByRankDesc);
}

function hero() {
    const count = state.result.memberCount, applicants = rungFor('private-first-class')?.count || 0;
    const limit = state.headcount.find(g => g.group === 'members')?.max;
    const free = limit - count;
    const vacant = free >= 0 ? plural(free,'Platz frei','Plätze frei') : plural(-free,'Platz','Plätze')+' über Limit';
    const meter = limit ? `<span class="strength-meter" style="--cells:${Math.min(limit,48)}"><i style="width:${Math.min(100,count/limit*100)}%"></i></span>` : '';
    return `<button type="button" class="hero" data-go="people">
        <span class="hero-label">Einheitsstärke</span>
        <span class="strength"><b>${count}</b> ${limit ? `<span>/ ${limit}</span>` : ''} Mitglieder</span>
        ${meter}<span class="strength-text">${limit ? vacant + '<i></i>' : ''}${plural(applicants,'Interessent','Interessenten')}</span>
    </button>`;
}
function metric(view, tone, name, number, secondary) {
    return `<button type="button" class="metric ${tone}" data-go="${view}">
        <span class="metric-icon">${ICONS[view==='ready'?'promo':view]}</span>
        <span class="metric-label">${name}</span><strong>${number}</strong>
        <small>${secondary}</small></button>`;
}
function ranksPanel() {
    return `<section class="panel ranks"><div class="panel-head"><h3>${icon('ranks')}Rangbelegung</h3>
        <button class="link" data-go="people">Personal ${icon('arrow')}</button></div><div class="rank-list">${state.ladder.map(r => {
        const over = r.limit && r.count>r.limit;
        return `<button type="button" data-rank="${h(r.rankId)}" class="rank-line" style="--rank-color:${h(r.color)}">
            <span class="rank-dot"></span><span class="rank-name">${h(r.label)}</span>
            ${capacityHtml(r)}<span class="rank-count${over ? ' is-over' : ''}"><b>${r.count}</b>${r.limit ? ' / '+r.limit : ''}</span></button>`;
    }).join('')}</div></section>`;
}
function unitPanel() {
    const units = groupList('unit');
    return `<section class="panel unit-panel"><div class="panel-head"><h3>${icon('units')}Untereinheiten</h3>
        <button class="link" data-go="units">Besetzung ${icon('arrow')}</button></div>
        <div class="unit-list">${units.map((u,index) => `<button class="unit-line" data-unit="${index}" style="--rank-color:${CTRules.color(u.color)}">
            <span>${h(u.label)}</span>${bar(u)}<b>${u.count}${u.max ? ' / '+u.max : ''}</b></button>`).join('') || '<div class="empty">Keine Zuweisungen vorhanden.</div>'}</div></section>`;
}
function bar(group) {
    return group.max ? `<span class="meter"><span style="width:${Math.min(100,group.count/group.max*100)}%"></span></span>` : '<span></span>';
}

/* Die gleichen Aufgaben und Fristen werden in Startseite und Planer verwendet.
   Datumsvergleich auf Kalendertagsebene, einschließlich Zeitumstellung. */
function tasks() {
    const rows = [];
    for (const item of visibleItems('all')) {
        const add = (view, key, text, label, tone, days, weight) =>
            rows.push({item,view,key,text,label,tone,days,weight});
        const test = item.testStatus, strike = item.strike, promo = item.promotion;
        const due = d => d < 0 ? 'Überfällig' : d === 0 ? 'Heute' : d === 1 ? 'Morgen' : 'In '+d+' Tagen';
        if (test) add('test','test','Testzeit '+(test.days<0 ? 'abgelaufen am ' : 'bis ')+formatDate(item.values.testUntil),
            due(test.days),test.days<0?'block':'wait',test.days,0);
        if (strike) {
            const error = strike.noLabel || strike.days === null;
            add('strike','strike',strike.noLabel?'Strike-Label fehlt':error?'Strike ohne Enddatum':
                (strike.labels[0] || 'Strike')+' bis '+formatDate(strike.end),error?'Prüfen':due(strike.days),
                error || strike.days < 0 ? 'block':'wait',strike.days ?? 0,1);
        }
        if (promo?.status === 'ready') add('ready','promo',rankLabel(item.rankId)+' → '+rankLabel(promo.toId),'Befördern','ready',0,2);
        if (promo?.status === 'waiting') add('soon','promo','Wartezeit bis '+formatDate(promo.earliest),due(promo.daysLeft),'info',promo.daysLeft,4);
        const problems = dataProblems(item);
        if (problems.length) add('data','data',problems.map(p=>p.text).join(' · '),'Prüfen','wait',0,3);
    }
    return rows.sort((a,b) => a.days-b.days || a.weight-b.weight || sortByRankDesc(a.item,b.item));
}
function taskRows(rows) {
    return rows.map(({item,key,view,text,label,tone}) => `<button type="button" class="task ${tone}" data-target="${h(item.card.id)}" data-view="${view}">
        <span class="task-icon">${ICONS[key]}</span>
        <span><b>${h(item.card.name)}</b><small title="${h(text)}">${h(text)}</small></span>
        ${tag(label,tone)}${icon('right')}</button>`).join('');
}
function renderStart() {
    if (state.search.trim()) return renderPeople();
    const rows = tasks().filter(r=>r.days<=0);
    const expired = visibleItems('test').filter(i=>i.testStatus.days<0).length;
    const active = visibleItems('strike').filter(i=>!i.strike.noLabel && i.strike.status!=='expired');
    const ending = active.filter(i=>i.strike.status==='soon').length;
    return hero()+`<div class="metrics">
        ${metric('ready','ready','Beförderbar',countOf('ready'),countOf('full') ? countOf('full')+' ohne freien Platz' : 'Alle Kriterien erfüllt')}
        ${metric('test','info','Testzeiten',countOf('test'),expired+' abgelaufen')}
        ${metric('strike','block','Aktive Strikes',active.length,ending+' enden in Kürze')}
        ${metric('data','wait','Datenfehler',countOf('data'),countOf('data') ? 'Karten prüfen' : 'Alles vollständig')}
        </div><div class="start-grid"><div>
        <section class="panel tasks"><div class="panel-head"><h3>${icon('tasks')}Offene Aufgaben <span class="total">${rows.length}</span></h3>
        <button class="link" data-go="plan">Alle anzeigen ${icon('arrow')}</button></div>
        ${taskRows(rows.slice(0,5)) || '<div class="empty">Für heute ist alles erledigt.</div>'}</section>
        ${unitPanel()}</div>${ranksPanel()}</div>`;
}
function renderPlan() {
    const rows = tasks(), filter = state.planFilter || 'all';
    const group = (title, items) => items.length ? `<section class="panel tasks"><div class="panel-head"><h3>${title}<span class="total">${items.length}</span></h3></div>${taskRows(items)}</section>` : '';
    const options = [['all','Alle'],['test','Testzeiten'],['strike','Strikes'],['promo','Beförderungen'],['data','Datenfehler']];
    const filtered = rows.filter(r=>filter==='all'||filter===r.key);
    const future = [...new Set(filtered.filter(r=>r.days>0).map(r=>r.days))];
    return `<div class="chips filters">${options.map(([id,text])=>`<button class="chip" data-plan="${id}" aria-pressed="${id===filter}">${text}</button>`).join('')}</div>`+
        (group('Überfällig',filtered.filter(r=>r.days<0))+group('Heute offen',filtered.filter(r=>!r.days))+
        future.map(day=>group(parseDate(isoInDays(day)).toLocaleDateString('de-AT',{weekday:'long',day:'numeric',month:'long',year:'numeric'}),filtered.filter(r=>r.days===day))).join('') ||
        '<div class="panel empty">Keine Aufgaben für diese Auswahl.</div>');
}
function renderUnits() {
    const type = state.unitTab || 'unit';
    const groups = groupList(type);
    const rows = groups.map((group,index)=>{
        const people = inGroup(group).filter(matchesSearch);
        if (!people.length && state.search.trim()) return '';
        const free = group.max && group.max-group.count;
        return `<section class="panel assignment" id="unit-${index}" style="--rank-color:${CTRules.color(group.color)}">
            <div class="panel-head"><h3><span class="swatch"></span>${h(group.label)}</h3>
            ${tag(group.count+(group.max?' / '+group.max:''),free<0?'block':free===0&&group.max?'full':'info')}</div>
            ${people.map(i=>`<button class="member-row" data-card="${h(i.card.id)}"><span>${h(i.card.name)}
            <small>${h(type==='unit' ? optionLabel('unit',i.values.unit) : i.ctId)}</small></span>
            <b>${h(abbr(i.rankId))}</b>${icon('right')}</button>`).join('')}
            ${group.max && !state.search ? `<div class="vacancy">${bar(group)}${free<0 ? -free+' über Limit' : free===0 ? 'Voll belegt' : plural(free,'Platz frei','Plätze frei')}</div>`:''}</section>`;
    }).join('');
    return `<div class="segment"><button data-group="unit" aria-pressed="${type==='unit'}">Untereinheiten</button>
        <button data-group="adjutant" aria-pressed="${type==='adjutant'}">Adjutanten</button></div>`+
        viewHead('',type==='unit'?'Major und Commander belegen keinen Platz.':'Alle Mitgliedsränge zählen. Die Limits stammen aus der Spalte „Adjutanten“.')+
        `<div class="assignments">${rows || '<div class="empty">Keine passenden Zuweisungen.</div>'}</div>`;
}

function exportRows(items) {
    const quote = value => {
        let s = String(value ?? '').replace(/[\n\r\t]+/g,' ');
        if (/^\s*[=+@-]/.test(s)) s = "'"+s;
        return '"'+s.replaceAll('"','""')+'"';
    };
    const fields = state.schema.fields;
    const rows = [['Name','Liste',...fields.map(f=>f.label),'Hinweise'], ...items.map(i=>[i.card.name, i.list.name,
        ...fields.map(f=>ctGetDisplayValue(f,i.values[f.id])),dataProblems(i).map(p=>p.text).join(' | ')])];
    return '\uFEFF'+rows.map(row=>row.map(quote).join(';')).join('\r\n');
}
function exportPersonal() {
    const url = URL.createObjectURL(new Blob([exportRows(state.exportItems)],{type:'text/csv;charset=utf-8'}));
    const a = document.createElement('a');
    a.href=url;
    a.download='CT-Personal_'+isoToday()+'.csv';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
}

function handleOverviewClick(e) {
    const el = e.target.closest('button');
    if (!el) return false;
    const data = el.dataset;
    if (data.target) {
        state.focusId = data.target;
        state.strikeTab = 'current';
        state.search = els.search.value = '';
        clearTimeout(searchTimer);
        go(data.view,{keepFocus:true});
    } else if (data.unit) {
        state.unitTab='unit';
        go('units');
        document.getElementById('unit-'+data.unit)?.scrollIntoView({block:'center'});
        document.getElementById('unit-'+data.unit)?.classList.add('highlight');
    } else if (data.group) {
        state.unitTab=data.group;
        render();
    } else if (data.plan) {
        state.planFilter=data.plan;
        render();
    } else if ('unfocus' in data) {
        state.action=null;
        state.focusId=null;
        render();
    } else if ('export' in data) {
        exportPersonal();
    } else return false;
    return true;
}
