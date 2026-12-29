// Test automatici dell'app Etichette. Si lanciano con:  npm test
// Controllano le regole di legge (Reg. UE 1169/2011), la sicurezza e i dati.
// Usano SOLO prodotti inventati (tests/fixtures): mai dati veri in questo repository pubblico.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { avviaServer, avviaBrowser, apriApp, leggiJSON, RADICE } from './aiuto.mjs';

let server, browser, app, prodotti;
const DATA = '2026-11-25';

before(async () => {
  server = await avviaServer();
  browser = await avviaBrowser();
  prodotti = await leggiJSON('tests/fixtures/prodotti-prova.json');
  app = await apriApp(browser, server.url, { prodotti });
  // l'impronta e i test generali usano lo stile colorato; il boutique ha i suoi test
  await app.pagina.evaluate(() => { S.settings.boutique = typeof stilePunta === 'function' ? 'colore' : ''; });
});
after(async () => { await browser?.close(); await server?.chiudi(); });

// Prepara l'etichetta di un prodotto come in stampa, con data fissa, e la misura.
const etichetta = (id, prezzo = true) => app.pagina.evaluate(([id, prezzo, DATA]) => {
  const p = getP(id);
  const job = { pid: id, kg: 0.25, prod: DATA, scad: addDays(DATA, p.giorni || 0), lotto: lotto(DATA),
    prezzo: prezzoCalc(p, 0.25), tipoPrezzo: p.tipoPrezzo, showPrice: prezzo };
  const el = document.getElementById('print');
  const html = labelsFor(job);
  el.innerHTML = html.join('');
  fitLabels(el);
  const lbl = [...el.querySelectorAll('.lbl')];
  const r = { html, n: lbl.length, testo: el.innerText, overflow: lbl.some((l) => l.classList.contains('overflow')),
    pt: lbl.map((l) => l.dataset.pt).filter(Boolean) };
  el.innerHTML = '';
  return r;
}, [id, prezzo, DATA]);

test('allergeni: in grassetto quelli veri, non le eccezioni', async () => {
  const r = await app.pagina.evaluate(() => highlight(getP('t_esclusioni').ingredienti, false));
  for (const parola of ['farina tipo 00', 'vino bianco', 'soja', 'pinoli'])
    assert.match(r.html, new RegExp(`<b class="al">${parola}</b>`), `manca il grassetto su "${parola}"`);
  for (const parola of ['Latte di cocco', 'latte di riso', 'noce moscata', 'grano saraceno'])
    assert.doesNotMatch(r.html, new RegExp(`<b class="al">${parola}`, 'i'), `"${parola}" non è un allergene`);
  assert.deepEqual([...r.found].sort(), ['glutine', 'manuale:pinoli', 'soia', 'solfiti']);
});

test('allergeni: maiuscolo quando richiesto', async () => {
  const r = await app.pagina.evaluate(() => highlight('farina di frumento, sedano', true));
  assert.match(r.html, /<b class="al">FRUMENTO<\/b>/);
  assert.match(r.html, /<b class="al">SEDANO<\/b>/);
});

test('ogni allergene del dizionario viene riconosciuto da solo', async () => {
  const mancanti = await app.pagina.evaluate(() => {
    const out = [];
    for (const a of ALLERGENI) for (const w of a.w) {
      const r = highlight('acqua, ' + w + ', sale', false);
      if (![...r.found].includes(a.k)) out.push(a.k + ': ' + w);
    }
    return out;
  });
  assert.deepEqual(mancanti, []);
});

test('lotto = data di produzione AAAAMMGG, scadenze con anni bisestili', async () => {
  const r = await app.pagina.evaluate(() => [lotto('2026-11-25'), addDays('2026-02-27', 3), addDays('2024-02-28', 1), addDays('2026-12-30', 3)]);
  assert.deepEqual(r, ['20261125', '2026-03-02', '2024-02-29', '2027-01-02']);
});

test('tracce di allergeni e prezzo: solo il prezzo scelto', async () => {
  const r = await app.pagina.evaluate(() => [tracceText(getP('t_base')), tracceText(getP('t_pezzo')),
    prezzoCalc(getP('t_base'), 0.5), prezzoCalc(getP('t_pezzo'), 0.5), prezzoInfo(getP('t_pezzo'))]);
  assert.equal(r[0], 'Può contenere tracce di sesamo, frutta a guscio.');
  assert.equal(r[1], 'Prodotto in un laboratorio che usa anche arachidi.');
  assert.deepEqual(r.slice(2), ['24.50', '6.50', '€ 6,50/pz']);
});

test('conservazione: conta solo quella da chiuso per decidere "frigorifero"', async () => {
  const r = await app.pagina.evaluate(() => [isFrigo('Conservare in frigorifero a +4 °C'),
    isFrigo("Conservare in luogo fresco e asciutto. Dopo l'apertura conservare in frigorifero")]);
  assert.deepEqual(r, [true, false]);
});

test('etichetta normale: entra, testo esattamente 7 pt, dati obbligatori presenti', async () => {
  const r = await etichetta('t_base');
  assert.equal(r.overflow, false);
  assert.deepEqual(r.pt, ['7']);
  assert.match(r.testo, /Da consumarsi entro il/);
  assert.match(r.testo, /20261125/);                 // lotto
  assert.match(r.testo, /La Magiostra di Aquilino e C\. snc/);
  assert.match(r.testo, /24,50/);                    // prezzo al kg
});

test('minimo di legge: anche se nelle impostazioni si chiede di meno, mai sotto i 7 pt', async () => {
  const prima = await app.pagina.evaluate(() => S.settings.etichetta.minPt);
  await app.pagina.evaluate(() => { S.settings.etichetta.minPt = 5; });
  const r = await etichetta('t_base');
  await app.pagina.evaluate((v) => { S.settings.etichetta.minPt = v; }, prima);
  assert.deepEqual(r.pt, ['7']);
});

test('prodotto "preferibilmente entro" e prezzo al pezzo', async () => {
  const r = await etichetta('t_pezzo');
  assert.match(r.testo, /preferibilmente entro/);
  assert.match(r.testo, /6,50/);
  assert.doesNotMatch(r.testo, /30,00/, 'in etichetta deve esserci solo il prezzo scelto');
});

test('testo troppo lungo: etichetta segnalata e STAMPA BLOCCATA', async () => {
  const r = await etichetta('t_troppo_lungo');
  assert.equal(r.overflow, true, 'il testo non entra: deve risultare fuori misura');
  assert.deepEqual(r.pt, ['7'], 'il testo non va mai rimpicciolito sotto i 7 pt');
  app.pagina.dialoghi.length = 0;
  await app.pagina.evaluate((DATA) => doPrint([{ pid: 't_troppo_lungo', kg: 0.25, prod: DATA, scad: DATA, lotto: lotto(DATA), prezzo: '', showPrice: false }], 0), DATA);
  assert.ok(app.pagina.dialoghi.some((d) => d.startsWith('Stampa bloccata')), 'la stampa doveva essere bloccata');
});

test('linea di punta: due etichette (fronte + retro)', async () => {
  const r = await etichetta('t_punta');
  assert.equal(r.n, 2);
  assert.match(r.testo, /Frollini al limone/i);
});

test('stile boutique (0.11.0): fronte e retro con tutti i dati di legge a 7 pt, e il testo di legge non si stringe mai', async (t) => {
  if (!(await app.pagina.evaluate(() => typeof frontBoutique === 'function'))) return t.skip('non ancora in questa versione');
  const r = await app.pagina.evaluate((DATA) => {
    const el = document.getElementById('print'), prima = S.prodotti, p0 = getP('t_esclusioni'), out = {};
    const prova = (p, nome) => { S.prodotti = [...prima, { ...p0, ...p, id: 't_bq', linea: 'punta' }];
      el.innerHTML = labelsFor({ pid: 't_bq', kg: 0.25, prod: DATA, scad: addDays(DATA, 5), lotto: lotto(DATA), prezzo: '9.50', showPrice: true }).join(''); fitLabels(el);
      const l = [...el.querySelectorAll('.lbl')];
      out[nome] = { n: l.length, testo: l[1].innerText, fronte: l[0].innerText, pt: getComputedStyle(l[1].querySelector('.fit')).fontSize, overflow: l.some((x) => x.classList.contains('overflow')) }; };
    for (const stile of ['chiaro', 'scuro']) { S.settings.boutique = stile; prova({ nome: 'Biscotti di prova' }, stile); }
    prova({ nome: 'Biscotti di prova', ingredienti: 'acqua, farina di frumento, '.repeat(60) }, 'lungo');
    S.settings.boutique = 'altro'; sanitize(S); out.strano = S.settings.boutique;
    S.settings.boutique = typeof stilePunta === 'function' ? 'colore' : ''; S.prodotti = prima; el.innerHTML = '';
    return out;
  }, DATA);
  for (const s of ['chiaro', 'scuro']) {
    assert.equal(r[s].n, 2); assert.equal(r[s].overflow, false);
    assert.ok(Math.abs(parseFloat(r[s].pt) - 7 * 96 / 72) < 0.05, 'testo di legge non a 7 pt: ' + r[s].pt);
    for (const v of ['Ingredienti:', '30.11.2026', '20261125', '250 g', 'La Magiostra di Aquilino e C. snc', 'Via Grado 1', '9,50']) assert.ok(r[s].testo.includes(v), 'manca ' + v);
    for (const v of ['Biscotti di prova', '250 g']) assert.ok(r[s].fronte.includes(v), 'sul fronte manca ' + v);
  }
  assert.equal(r.lungo.overflow, true, 'un testo che non entra deve bloccare la stampa');
  assert.equal(r.strano, '');
});

test('stile di punta (0.11.2): in prova parte dal boutique chiaro, nella versione normale resta colorato finché non si sceglie', async (t) => {
  if (!(await app.pagina.evaluate(() => typeof stilePunta === 'function'))) return t.skip('non ancora in questa versione');
  const r = await app.pagina.evaluate(() => {
    const prima = S.settings.boutique, out = { PROVA };
    S.settings.boutique = ''; out.maiScelto = stilePunta();
    S.settings.boutique = 'colore'; sanitize(S); out.colore = stilePunta();
    S.settings.boutique = 'chiaro'; out.firma = frontHTML({ pid: 't_punta', kg: 0.25 }).includes('class="sm"');
    S.settings.boutique = prima; return out; });
  assert.equal(await app.pagina.evaluate(() => document.fonts.check('20pt MagCap')), true, 'carattere del nome non caricato all\'avvio');
  assert.equal(r.maiScelto, r.PROVA ? 'chiaro' : ''); assert.equal(r.colore, ''); assert.equal(r.firma, true, 'manca il nome La Magiostra sul fronte');
});

test('sicurezza: testo pericoloso nei prodotti non viene mai eseguito', async () => {
  const r = await etichetta('t_iniezione');
  await app.pagina.click('nav button[data-tab="prodotti"]');
  await app.pagina.waitForTimeout(200);
  await app.pagina.evaluate(() => editProduct('t_iniezione'));
  await app.pagina.waitForTimeout(300);
  const attacco = await app.pagina.evaluate(() => window.__attacco);
  assert.equal(attacco, undefined, 'un testo del prodotto è stato eseguito come codice');
  assert.ok(!r.html.join('').includes('<script'), 'tag script finito in etichetta');
  assert.ok(!r.html.join('').includes('<img src=x'), 'tag img finito in etichetta');
  await app.pagina.click('nav button[data-tab="stampa"]');
});

test('avviso "biologico" nella scheda prodotto', async () => {
  await app.pagina.click('nav button[data-tab="prodotti"]');
  await app.pagina.evaluate(() => editProduct('t_bio'));
  await app.pagina.waitForTimeout(300);
  assert.match(await app.pagina.innerText('main'), /certificazione biologica/);
  await app.pagina.click('nav button[data-tab="stampa"]');
});

test('dati manomessi: id e logo non validi vengono ripuliti', async () => {
  const r = await app.pagina.evaluate(() => {
    const s = sanitize({ version: 1, settings: JSON.parse(JSON.stringify(S.settings)),
      prodotti: [{ id: '../<script>', nome: 'x', ingredienti: 'y' }, { id: 'buono', nome: 'z', ingredienti: 'w' }] });
    s.settings.logoCustom = 'javascript:alert(1)';
    const t = sanitize(s);
    return { ids: t.prodotti.map((p) => p.id), logo: t.settings.logoCustom };
  });
  assert.ok(!r.ids.includes('../<script>'), 'id pericoloso non scartato');
  assert.ok(r.ids.includes('buono'));
  assert.ok(!String(r.logo || '').startsWith('javascript:'), 'logo non valido accettato');
});

test('unione tra postazioni: vince la modifica più recente, le eliminazioni restano', async () => {
  const r = await app.pagina.evaluate(() => {
    const base = JSON.parse(JSON.stringify(S));
    const a = JSON.parse(JSON.stringify(base)), b = JSON.parse(JSON.stringify(base));
    a.prodotti.find((p) => p.id === 't_base').nome = 'Vecchio'; a.prodotti.find((p) => p.id === 't_base').updatedAt = 2000;
    b.prodotti.find((p) => p.id === 't_base').nome = 'Nuovo'; b.prodotti.find((p) => p.id === 't_base').updatedAt = 3000;
    b.prodotti.find((p) => p.id === 't_pezzo').deleted = true; b.prodotti.find((p) => p.id === 't_pezzo').updatedAt = 3000;
    const m1 = merge(a, b), m2 = merge(b, a);
    const nome = (m) => m.prodotti.find((p) => p.id === 't_base').nome;
    const del = (m) => !!m.prodotti.find((p) => p.id === 't_pezzo').deleted;
    // a parità di data delle impostazioni vince l'archivio (secondo argomento)
    const x = JSON.parse(JSON.stringify(base)), y = JSON.parse(JSON.stringify(base));
    x.settings.azienda.nome = 'Postazione'; y.settings.azienda.nome = 'Archivio'; x.settings.updatedAt = y.settings.updatedAt = 5000;
    return [nome(m1), nome(m2), del(m1), del(m2), merge(x, y).settings.azienda.nome];
  });
  assert.deepEqual(r, ['Nuovo', 'Nuovo', true, true, 'Archivio']);
});

test('dalla 0.11.1: scheda rimasta aperta e PC con ordine diverso non riportano indietro i dati', async (t) => {
  if (!(await app.pagina.evaluate(() => typeof stessoArchivio === 'function'))) return t.skip('versione senza unione delle modifiche');
  const r = await app.pagina.evaluate(() => {
    const copia = JSON.stringify(S), id = prodotti()[0].id; editProduct(id);
    // intanto la Cucina cambia il testo ingredienti
    Object.assign(getP(id), { ingredienti: 'Ceci, sale.', fonte: 'cucina', ricetta: 'r-x', ingAt: 9e12, updatedAt: 9e12 });
    EDIT.prezzoKg = '21'; saveProduct(); const p = getP(id), a = [p.ingredienti, p.fonte, p.prezzoKg, p.ingAt, p.updatedAt > 9e12];
    EDIT.ingredienti = 'Fagioli.'; EDIT.fonte = ''; saveProduct(); a.push(getP(id).ingredienti, getP(id).ingAt > 9e12);
    const x = JSON.parse(copia), y = JSON.parse(copia); y.prodotti.reverse(); y.prodotti = y.prodotti.map((q) => Object.fromEntries(Object.entries(q).reverse()));
    const ug = stessoArchivio(x, y); y.prodotti[0].nome += '!'; const div = stessoArchivio(x, y);
    EDIT = null; S = JSON.parse(copia); saveLocal(); clearTimeout(syncTimer); render(); return { a, ug, div };
  });
  assert.deepEqual(r.a, ['Ceci, sale.', 'cucina', '21', 9e12, true, 'Fagioli.', true]); assert.equal(r.ug, true); assert.equal(r.div, false);
});

test('dalla 0.11.1: pangrattato e farina integrale in grassetto, non quelle senza glutine', async (t) => {
  if (!(await app.pagina.evaluate(() => typeof stessoArchivio === 'function'))) return t.skip('versione precedente');
  const f = (x) => app.pagina.evaluate((x) => highlight(x).found, x);
  assert.deepEqual(await f('pangrattato, sale'), ['glutine']); assert.deepEqual(await f('farina integrale, sale'), ['glutine']);
  assert.deepEqual(await f('farina integrale di grano saraceno, farina integrale di riso, farina di grano saraceno, crema di soia'), ['soia']);
});

test('dati locali illeggibili: conservati a parte, non persi', async () => {
  const { pagina, ctx } = await apriApp(browser, server.url);
  const chiave = await pagina.evaluate(() => typeof KEY_DATA !== 'undefined' ? KEY_DATA : 'mag_data');
  await pagina.evaluate((k) => localStorage.setItem(k, '{rotto'), chiave);
  await pagina.reload(); await pagina.waitForTimeout(300);
  const copie = await pagina.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('_errore_')).map((k) => localStorage.getItem(k)));
  assert.deepEqual(copie, ['{rotto']);
  await ctx.close();
});

test('chiave GitHub: salvata solo cifrata, si apre solo con la password giusta', async () => {
  const r = await app.pagina.evaluate(async () => {
    const token = 'github_pat_' + 'Zz9'.repeat(10);
    const cfg = await ghSeal('utente/archivio', token, 'password-di-prova');
    let sbagliata = 'aperta';
    try { await ghOpen(cfg, 'altra-password'); } catch { sbagliata = 'rifiutata'; }
    return { inChiaro: JSON.stringify(cfg).includes(token), v: cfg.v, iter: cfg.iter,
      giusta: (await ghOpen(cfg, 'password-di-prova')) === token, sbagliata,
      corta: ghPwCheck('1234567', '1234567'), diverse: ghPwCheck('12345678', '12345679'), ok: ghPwCheck('12345678', '12345678') };
  });
  assert.equal(r.inChiaro, false);
  assert.equal(r.v, 2);
  assert.ok(r.iter >= 600000);
  assert.equal(r.giusta, true);
  assert.equal(r.sbagliata, 'rifiutata');
  assert.ok(r.corta && r.diverse);
  assert.equal(r.ok, '');
});

test('impronta delle etichette invariata (protegge dalle modifiche involontarie)', async () => {
  const impronta = {};
  for (const p of prodotti.filter((x) => !x.deleted)) impronta[p.id] = (await etichetta(p.id)).html;
  const file = join(RADICE, 'tests/fixtures/impronta-etichette.json');
  if (process.env.AGGIORNA_IMPRONTA) { await writeFile(file, JSON.stringify(impronta, null, 1) + '\n'); return; }
  const attesa = JSON.parse(await readFile(file, 'utf8'));
  for (const id of Object.keys(attesa)) assert.deepEqual(impronta[id], attesa[id], `l'etichetta di ${id} è cambiata`);
});

test('nessun errore JavaScript o di sicurezza (CSP) durante i test', () => {
  assert.deepEqual(app.errori, []);
});
