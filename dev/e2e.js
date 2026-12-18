const { chromium } = require('playwright');
const base = 'http://localhost:8765/';
const shots = require('os').tmpdir() + '/ct-shots-'; // Screenshots
// Start: im Projektordner  python3 -m http.server 8765  und dann  node dev/e2e.js
const results = [];
const ok = (name, cond, extra) => results.push((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' – ' + extra : ''));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const db = () => page.evaluate(() => JSON.parse(localStorage.getItem('ctDemoBoard')));

  // ---------- Befördern + Rückgängig ----------
  await page.goto(base + 'dashboard.html?ctdemo=reset');
  await page.waitForSelector('#view:not([hidden]) .tiles');
  await page.keyboard.press('2');
  await page.click('[data-promote]');
  const name = await page.textContent('.action h3');
  await page.check('[data-test-toggle]');
  await page.click('[data-test-days="7"]');
  await page.screenshot({ path: shots + 'promote-form.png' });
  await page.click('[data-confirm-rank]');
  if (await page.$('.ct-overlay')) { await page.screenshot({ path: shots + 'promote-confirm.png' }); await page.click('.ct-dialog .btn-primary'); }
  await page.waitForSelector('.toast', { timeout: 10000 });
  const toast = await page.textContent('.toast');
  let d = await db();
  const card = d.cards.find((c) => c.name === name.replace(' befördern', ''));
  const list = d.lists.find((l) => l.id === card.idList).name;
  const vals = d.data.cards[card.id].values;
  ok('befördern verschiebt Karte', list === 'Sergeant Major ↓', list);
  ok('befördern setzt Rang/Position/Testzeit', vals.rank === 'sergeant-major' && vals.position === 'unteroffizierebene' && !!vals.testUntil, JSON.stringify(vals));
  ok('Beschreibung nachgezogen', /Beförderung zum Sergeant Major: \d\d\.\d\d\.\d{4}/.test(card.desc));
  ok('Protokoll-Eintrag', (d.data.board.private.ctForumLog || []).length === 1, toast);
  await page.screenshot({ path: shots + 'promote-toast.png' });
  await page.click('.toast-action');
  await page.waitForFunction(() => document.querySelectorAll('.toast').length && /Rückgängig gemacht/.test(document.querySelector('.toasts').textContent), null, { timeout: 10000 });
  d = await db();
  const card2 = d.cards.find((c) => c.id === card.id);
  ok('rückgängig: Spalte zurück', d.lists.find((l) => l.id === card2.idList).name === 'Staff Sergeant');
  ok('rückgängig: Werte zurück', d.data.cards[card.id].values.rank === 'staff-sergeant' && !d.data.cards[card.id].values.testUntil);
  ok('rückgängig: Beschreibung zurück', !/Beförderung zum Sergeant Major: \d/.test(card2.desc));
  ok('rückgängig: Protokoll leer', (d.data.board.private.ctForumLog || []).length === 0);

  // ---------- Strike ----------
  await page.keyboard.press('6');
  await page.click('tr.person[data-card] [data-strike-open]');
  await page.waitForSelector('.ct-dialog');
  await page.click('.ct-dialog button[type="submit"]');
  ok('Strike ohne Grund abgelehnt', await page.isVisible('[data-error]'));
  await page.fill('[name="reason"]', '§4.7 Test');
  await page.screenshot({ path: shots + 'strike-dialog.png' });
  await page.click('.ct-dialog button[type="submit"]');
  await page.waitForFunction(() => (JSON.parse(localStorage.getItem('ctDemoBoard')).data.board.private.ctForumLog || []).length === 1, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  d = await db();
  const striked = d.cards.find((c) => c.labels.some((l) => l.name === '1. Strike') && /§4\.7 Test/.test(c.desc));
  ok('Strike vergeben (Label + Verlauf)', !!striked);
  ok('Strike-Feld gesetzt', striked && d.data.cards[striked.id].values.strikeReason === '§4.7 Test');

  // ---------- Testzeit bestanden ----------
  await page.keyboard.press('3');
  const before = (await db()).data.board.private.ctForumLog.length;
  await page.waitForSelector('[data-test-pass]');
  await page.click('[data-test-pass]');
  await page.waitForFunction((n) => JSON.parse(localStorage.getItem('ctDemoBoard')).data.board.private.ctForumLog.length === n + 1, before, { timeout: 10000 });
  await page.waitForTimeout(500);
  ok('Testzeit bestanden protokolliert', true);

  // ---------- Forumstext ----------
  await page.keyboard.press('7');
  const text = await page.inputValue('.forum-text');
  ok('Forumstext erzeugt', /\[list\][\s\S]*Strike wegen §4\.7 Test[\s\S]*bestanden[\s\S]*\[\/list\]/.test(text), text.replace(/\n/g, ' | '));
  await page.fill('[data-tpl="tb"]', '[*] {rang} {name} – Testzeit bestanden!');
  ok('Live-Vorschau', /Beispiel – Testzeit bestanden!/.test(await page.textContent('#tplPreview')));
  await page.click('[data-save-tpl]');
  await page.waitForTimeout(400);
  d = await db();
  ok('Vorlage gespeichert', /bestanden!/.test((d.data.board.shared.ctForum || {}).tb || ''));
  await page.screenshot({ path: shots + 'forum.png', fullPage: true });
  await page.click('[data-clear-log]');
  await page.waitForSelector('.ct-dialog');
  await page.click('.ct-dialog .btn-danger');
  await page.waitForTimeout(400);
  ok('Protokoll leeren mit Bestätigung', (await db()).data.board.private.ctForumLog.length === 0);

  // ---------- Kartenrückseite ----------
  d = await db();
  const target = d.cards.find((c) => c.name === 'Quill');
  await page.goto(base + 'fields.html?ctdemo&card=' + target.id);
  await page.waitForSelector('#f-adjutant');
  await page.selectOption('#f-adjutant', 'rmc');
  await page.waitForSelector('#slot:not([hidden])', { timeout: 10000 });
  ok('Adjutant voll erkannt', /RMC ist schon voll \(3\/3\)/.test(await page.textContent('#slot')), await page.textContent('#slot'));
  await page.selectOption('#f-adjutant', 'gmc');
  await page.waitForFunction(() => /Gespeichert/.test(document.getElementById('foot').textContent), null, { timeout: 10000 });
  d = await db();
  ok('Feld gespeichert', d.data.cards[target.id].values.adjutant === 'gmc');
  await page.screenshot({ path: shots + 'fields.png' });
  await page.goto(base + 'fields.html?ctdemo&theme=dark&card=' + d.cards.find((c) => c.name === 'Tarn').id);
  await page.waitForSelector('#f-rank');
  await page.waitForTimeout(300);
  ok('Plausibilität auf Karte', /passt nicht zur Spalte/.test(await page.textContent('#statusRow')), await page.textContent('#statusRow'));
  await page.screenshot({ path: shots + 'fields-dark.png' });

  // ---------- Einstellungen ----------
  await page.goto(base + 'settings.html?ctdemo');
  await page.evaluate(() => localStorage.setItem('ctSettingsTab', 'fields'));
  await page.reload();
  await page.waitForSelector('[data-add-o]');
  await page.click('[data-add-o="0"]');
  await page.keyboard.type('Neue Einheit');
  await page.screenshot({ path: shots + 'settings-fields.png' });
  await page.keyboard.press('Control+s');
  await page.waitForFunction(() => /Alles gespeichert/.test(document.getElementById('barState').textContent), null, { timeout: 10000 });
  d = await db();
  ok('Einstellungen gespeichert', JSON.stringify(d.data.board.shared.ctSchema).includes('Neue Einheit'));
  await page.click('[data-tab="promo-ranks"]');
  await page.fill('[data-r="3"][data-prop="days"]', '10');
  await page.click('[data-tab="promo-training"]');
  await page.waitForSelector('table.matrix', { timeout: 10000 });
  ok('Fortbildungsmatrix geladen', (await page.$$('table.matrix tbody tr')).length === 5);
  await page.screenshot({ path: shots + 'settings-matrix.png' });
  await page.click('#save');
  await page.waitForFunction(() => /Alles gespeichert/.test(document.getElementById('barState').textContent), null, { timeout: 10000 });
  d = await db();
  ok('Kriterien gespeichert', d.data.board.shared.ctPromo && d.data.board.shared.ctPromo.r[3][2] === 10 && (d.data.board.shared.ctPromo.i || []).length === 5);
  await page.click('[data-tab="backup"]');
  const exported = await page.inputValue('[data-export]');
  await page.fill('[data-paste]', exported);
  await page.click('[data-check]');
  ok('Import-Prüfung: alles gleich', (await page.$$('.part .tag.ready')).length === 3);
  await page.screenshot({ path: shots + 'settings-backup.png' });

  // ---------- Dashboard nach Kriterienänderung ----------
  await page.goto(base + 'dashboard.html?ctdemo');
  await page.waitForSelector('#view:not([hidden])');
  ok('Hinweis Standard-Kriterien weg', !/Standard-Kriterien/.test(await page.textContent('#notices')));
  const d2 = await db();
  const mitglieder = d2.cards.find((c) => /Mitglieder$/.test(c.name));
  ok('Automatik: Mitgliederzahl im Titel', /^\[21\/30\]/.test(mitglieder.name), mitglieder.name);
  const rmc = d2.cards.find((c) => /^RMC/.test(c.name));
  ok('Automatik: Adjutanten-Titel + Liste', /^RMC \[3\/3\]/.test(rmc.name) && /- /.test(rmc.desc), rmc.name);

  results.forEach((r) => console.log(r));
  console.log('ERRORS:', errors.length ? errors.join('\n') : 'none');
  await browser.close();
})().catch((e) => { results.forEach((r) => console.log(r)); console.error('ABORT', e.message); process.exit(1); });
