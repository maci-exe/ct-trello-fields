/* Die Suche ändert nur die Sichtbarkeit. Reihenfolge und Optionen bleiben erhalten. */
(() => {
    CTUI.init(t);
    const search = document.querySelector('#fieldSearch');
    const toggle = document.querySelector('#toggleFields');
    const empty = document.createElement('p');
    empty.className = 'quiet';
    empty.textContent = 'Keine passende Kategorie.';
    fieldsContainer.after(empty);
    const displayed = () => [...fieldsContainer.querySelectorAll('details:not([hidden])')];
    function caption() {
        const list = displayed();
        toggle.disabled = !list.length;
        toggle.textContent = list.length && list.every(el=>el.open) ? 'Alle zuklappen' : 'Alle aufklappen';
        empty.hidden = list.length > 0;
    }
    function filter() {
        const q = search.value.toLowerCase().trim();
        fieldsContainer.querySelectorAll('details').forEach((el,i) => {
            const field = schema.fields[i];
            el.hidden = ![field.label,...(field.options || []).map(o=>o.label)].some(label=>label.toLowerCase().includes(q));
            el.querySelectorAll('.group').forEach((group,n)=>{
                const label = group.querySelector('label'), input = group.querySelector('input,select');
                if (input && label) label.htmlFor = input.id = 'field-'+i+'-'+n;
            });
            el.querySelectorAll('.option-row').forEach((row,n)=>{
                row.querySelector('input')?.setAttribute('aria-label',field.label+' – Option '+(n+1));
                row.querySelector('select')?.setAttribute('aria-label',field.label+' – Farbe '+(n+1));
            });
        });
        caption();
    }
    fieldsContainer.addEventListener('toggle',caption,true);
    search.addEventListener('input',filter);
    toggle.onclick = () => {
        const list = displayed(), open = !list.every(el=>el.open);
        list.forEach(el=>{el.open=open;});
        caption();
    };
    addFieldButton.addEventListener('click',()=>{search.value='';filter();});
    new MutationObserver(filter).observe(fieldsContainer,{childList:true});
    const size = () => sizeInfo.style.setProperty('--used',Math.min(100,calculateProjectedSize()/40.96)+'%');
    new MutationObserver(size).observe(sizeInfo,{childList:true});
    filter();
    if (promo) size();
})();
