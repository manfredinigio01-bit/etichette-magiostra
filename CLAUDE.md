# Etichette La Magiostra – note per le modifiche

App PWA per creare e stampare le etichette alimentari di La Magiostra (gastronomia vegetale, Cremona). Utente: Giovanni. Lingua dell'interfaccia: italiano. Storico completo di versioni e correzioni: `STORIA.md` (aprirlo solo se serve capire perché una cosa è fatta così).

## Prima di tutto: file da NON aprire
- `js/loghi.js` e `prova/js/loghi.js` (139 KB, loghi in base64, circa 35.000 token): non leggerli mai interi. Contengono solo `LOGO_SOLE` e `LOGO_SCRITTA`.
- `caratteri.css` e `prova/caratteri.css` (67 KB, font Oswald e DM Serif in base64).
- `prova/` è una copia dell'app: si modifica e si cerca SOLO lì. Ricerche sempre così: `grep -rn --exclude=loghi.js --exclude=caratteri.css PAROLA prova/`.
- Di un file grande leggere solo le righe che servono (prima `grep -n`, poi la lettura di quel tratto).

## Struttura
- Script classici (JS vanilla, nessuna dipendenza) che condividono le variabili globali, caricati da `index.html` in quest'ordine: `avvio-prova` (PROVA, PFX, KEY_DATA), `loghi`, `allergeni-e-dati-base`, `stato` (defaultState, sanitize, normalize, load), `etichetta` (HTML dell'etichetta), `stampa`, `schermata-stampa`, `schermata-prodotti`, `schermata-impostazioni`, `archivio-file`, `archivio-online`, `versione-e-pulsanti` (APP_VERSION, HANDLERS). **L'ordine conta**: una funzione è disponibile al caricamento solo per i file che vengono dopo. File nuovi: aggiungerli in `index.html` e nella lista `FILES` di `sw.js`.
- Niente JavaScript nell'HTML (CSP `script-src 'self'`). Eventi: `data-h-click|change|input="N"` → `HANDLERS[N](el,ev)`, parametri in `data-click0`, `data-change0`… Nuovo pulsante = nuova voce in `HANDLERS`, mai `onclick=`.
- `sw.js` service worker (prima la rete, poi la cache); `version.json` confrontato con `APP_VERSION` per "Aggiorna ora"; `manifest.webmanifest` e `icons/` per l'installazione. GitHub Pages dal branch `main`, cartella root.
- `server/`: server Cloudflare separato (`etichette-magiostra-server`, https://etichette.lamagiostra.it) per PIN e archivio, vedi sotto.
- `cucina/`: solo pagina di rimando + service worker che si autodistrugge; il SW delle etichette ignora `/cucina/` e `/prova/`. L'app Cucina sta nel repo `manfredinigio01-bit/cucina-magiostra` con il suo CLAUDE.md.

## Pubblicare una modifica (sempre passando dalla PROVA, vedi `PROVA.md`)
1. Modificare SOLO i file in `prova/`. Se non è allineata: `node strumenti/versioni.mjs nuova-prova`.
2. `node strumenti/versioni.mjs alza X.Y.Z "nota"` (alza `APP_VERSION`, `version.json`, `CACHE` in `sw.js`).
3. `APP_DIR=prova npm test`, commit e push: Giovanni prova all'indirizzo di prova.
4. Approvato: salvare la versione in uso nel Drive `software` (1-IN-USO → 2-PRECEDENTE → storico), poi `node strumenti/versioni.mjs promuovi`, `npm test`, commit e push.
- In prova (percorso con `/prova/`): chiavi con prefisso `prova_`, la sincronizzazione legge ma non scrive mai, fascia `#provabar`, niente manifest.

## Test
- `npm test` (Node 22 + Playwright), `APP_DIR=prova npm test` per la prova. Girano su GitHub a ogni push: X rossa = non promuovere.
- Solo prodotti INVENTATI in `tests/fixtures/prodotti-prova.json`: il repository è pubblico, mai dati veri.
- `tests/fixtures/impronta-etichette.json` = HTML esatto delle etichette di prova. Se una modifica VOLUTA le cambia: `AGGIORNA_IMPRONTA=1 npm test` e spiegarlo nel commit.
- Modifica importante: `node tests/confronto-dati-veri.mjs <archivio.json> tests/locale/prima.json` prima e dopo, e confrontare.

## Dati
- I dati NON sono nel repository: `localStorage` (`mag_data`, `mag_dev`) + archivio condiviso.
- Unione: per prodotto vince `updatedAt` più recente (monotono: max(now, precedente+1)); le impostazioni vincono in blocco per `settings.updatedAt`, a parità vince l'archivio. Eliminazioni = `deleted:true`. Il blocco {ingredienti, fonte, ricetta, ingAt} segue l'`ingAt` più alto.
- `DEV` (calibrazione stampante, coda di stampa) è locale alla postazione; `updatedBy` = nome della postazione su prodotti salvati o eliminati.
- Scheda aperta: `EDIT_BASE` in `saveProduct` (0.11.1), i campi non toccati prendono il valore più recente. `stessoArchivio()` confronta senza badare all'ordine.
- Compatibilità sempre: aggiungere campi con default, mai rinominare. Ogni campo nuovo va in `sanitize()`.
- Ogni costante usata da `load()`/`normalize()`/`sanitize()` va dichiarata PRIMA di `let S = load()` (errore della v0.3.4: dati persi).
- Se i dati locali non si leggono, `load()` li conserva in `mag_data_errore_<data>`.

## Archivio online
- Archivio: repo GitHub PRIVATO `manfredinigio01-bit/etichette-magiostra-dati`, file `archivio.json` (ogni salvataggio = commit). Claude può modificare lì le ricette alzando `updatedAt` del prodotto.
- Metodo principale (0.9.0): server con PIN del negozio (6 cifre, uno per lo staff), chiesto all'apertura e valido finché l'app resta aperta; "Solo stampa" entra senza PIN. API: POST `/sblocca` {pin} → {pass, scade}; GET/PUT `/archivio` con `Authorization: Bearer pass`, 409 se lo sha è vecchio. Segreti Cloudflare `ETI_PIN`, `ETI_GH_TOKEN`. CORS solo da manfredinigio01-bit.github.io, 5 tentativi di PIN al minuto. `X-Etichette-Prova` = PUT rifiutato. Prove in locale: `server/.dev.vars` + `npx wrangler dev`.
- Senza server (503): chiave GitHub per postazione cifrata con password (AES-GCM, PBKDF2 600.000), password chiesta solo per sincronizzare; stampa e modifiche funzionano sempre.

## Regole di etichettatura (Reg. UE 1169/2011)
- Allergeni in grassetto automatico (`ALLERGENI` + `ESCLUSIONI`); `*parola*` = grassetto forzato; `parola*` (asterisco attaccato in fondo) = ingrediente surgelato → nota "*Ingrediente surgelato.".
- Testo **sempre a 7 pt** (minimo di legge), mai ingrandito né rimpicciolito; nome prodotto 9 pt. Stampa BLOCCATA se il testo non entra.
- Refrigerati deperibili: "Da consumarsi entro". Lotto = AAAAMMGG della data di produzione. Avviso se compare "bio/biologico" (negozio non certificato).
- Prodotto `stato` '' | 'decongelato' | 'surgelato' → riga sotto il nome ("decongelato" obbligatorio per alimenti venduti scongelati).
- Tracce del laboratorio (0.10.1): `settings.tracceLab` (Impostazioni), default per le etichette nuove, mai ripetere gli allergeni già negli ingredienti.
- Prezzo: in etichetta SOLO il prezzo scelto (`tipoPrezzo` 'kg' = €/kg, 'pezzo' = € confezione).

## Decisioni di Giovanni
- Si lavora dalla chat Claude del progetto; Claude pubblica su `main` passando dalla prova.
- Ragione sociale: "La Magiostra di Aquilino e C. snc", Via Grado 1 – 26100 Cremona (CR). Layout: logo compatto, niente telefono/email, niente data di produzione stampata.
- Formati: 60×70; fogli Markin 210A420 63,5×72, 12/foglio (preset `L7164`), margine interno 3 mm.
- Linee (`linea`): 'standard'; 'punta' = due etichette (fronte colorato + retro), stile A; 'unica' = etichetta colorata unica per le vaschette da frigo (oltre ~450 caratteri di ingredienti non entra).
- Linea di punta: PUBBLICATA la 0.11.2 il 29/12/2026 con le etichette di prima (colorate) invariate. Lo stile boutique è SOLO un'opzione in Impostazioni (`settings.boutique`: 'chiaro' | 'scuro' | 'colore'; '' = mai scelto → colorato nell'app vera, chiaro in prova, vedi `stilePunta()`). NON accenderlo e non cambiare il default se Manfre non lo chiede; prima dell'uso vero serve il sì del consulente HACCP.
- Stile boutique: vale solo per la linea 'punta' (tutti i prodotti insieme, su tutti i computer); funzioni `frontBoutique`/`retroBoutique`/`fitBoutique`.
- Prodotti con `fonte:'cucina'`: ingredienti in sola lettura, si modificano nella Cucina.
- Grafica (16/12): solo CSS in fondo a `stile.css`, tutto dentro `@media screen`; stampa ed etichette (`.lbl`) non cambiano.
- Da fare: palette colori definitive della linea di punta.

## Sicurezza
- CSP: `script-src 'self'`, `connect-src 'self' https://api.github.com https://etichette.lamagiostra.it`, `font-src 'self' data:`. Nessuna risorsa esterna: niente CDN, analytics o font esterni.
- `sanitize()` ripulisce ogni dato caricato; tutto il testo nell'HTML passa da `esc()`.
