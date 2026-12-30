/* REST-Transport für den Connector und die Iframes. Keine Tokens in Suchparametern.
   Keine automatischen Schreibwiederholungen nach Zeitüberschreitungen. */
window.ctRequest = async function (token, path, params={}, method='GET', accept=[]) {
    const url = new URL('https://api.trello.com/1/'+path);
    if (!token || !window.CT_TRELLO_APP_KEY) throw new Error('Trello-Zugriff fehlt.');
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),15000);
    try {
        const headers = {Authorization:'OAuth oauth_consumer_key="'+window.CT_TRELLO_APP_KEY+'", oauth_token="'+token+'"'};
        const options = {method, headers, signal:controller.signal, cache:'no-store', referrerPolicy:'no-referrer'};
        if (method === 'PUT' || method === 'POST') {
            options.body = JSON.stringify(params);
            headers['Content-Type']='application/json';
        } else url.search = new URLSearchParams(params);
        const response = await fetch(url.href,options);
        if (!response.ok && !accept.includes(response.status)) {
            const error = new Error('Trello antwortet mit HTTP '+response.status+'.');
            error.status = response.status;
            throw error;
        }
        if (!response.ok || response.status===204 || (method!=='GET' && method!=='POST')) return;
        // POST liefert z. B. die neu angelegte Karte (ID) zurück.
        return method==='GET' ? await response.json() : await response.json().catch(()=>undefined);
    } catch (error) {
        if (controller.signal.aborted) throw new Error('Trello hat nicht rechtzeitig geantwortet. Bitte vor einem neuen Versuch aktualisieren.');
        throw error;
    } finally { clearTimeout(timeout); }
};

window.ctCardApi = (token, id, params, method='GET') =>
    ctRequest(token, 'cards/'+encodeURIComponent(id), params,method);

window.ctLabelApi = (token, id, label, method) => {
    const path = 'cards/'+encodeURIComponent(id)+'/idLabels';
    return method === 'DELETE' ? ctRequest(token,path+'/'+encodeURIComponent(label),{},method,[404])
        : ctRequest(token,path,{value:label},'POST');
};
window.ctRestMoveCard = (t, token, id, idList) => ctCardApi(token,id,{idList,pos:'bottom'},'PUT');

window.ctRestFetchBoardChecklists = async function(t,token,openCards) {
    const board = 'boards/'+encodeURIComponent(t.getContext().board);
    const [lists,cards] = await Promise.all([
        ctRequest(token,board+'/checklists',{fields:'name,idCard',checkItems:'all',checkItem_fields:'name,state,pos'}),
        openCards || ctRequest(token,board+'/cards',{filter:'open',fields:'id'})
    ]);
    const ids = new Set(cards.map(card=>card.id));
    return lists.filter(list=>ids.has(list.idCard));
};

window.ctRestFetchBoardLists = (t,token) => ctRequest(token,
    'boards/'+encodeURIComponent(t.getContext().board)+'/lists',{filter:'open',fields:'name,softLimit'});
