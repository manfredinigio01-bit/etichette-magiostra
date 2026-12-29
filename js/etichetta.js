/* ================== UTILITÀ ================== */
const pad2 = n => String(n).padStart(2,'0');
const isoToday = () => { const d=new Date(); return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`; };
const addDays = (iso,n) => { const [y,m,d]=iso.split('-').map(Number); const dt=new Date(y,m-1,d+Number(n||0)); return `${dt.getFullYear()}-${pad2(dt.getMonth()+1)}-${pad2(dt.getDate())}`; };
const fmtD = iso => iso ? iso.split('-').reverse().join('.') : '';
const lotto = iso => iso ? iso.replace(/-/g,'') : '';
const num = v => { const n=parseFloat(String(v).replace(',','.')); return isNaN(n)?null:n; };
const eur = n => n==null?'':n.toLocaleString('it-IT',{minimumFractionDigits:2,maximumFractionDigits:2});
const kgFmt = n => n==null?'':n.toLocaleString('it-IT',{minimumFractionDigits:3,maximumFractionDigits:3});
const pesoFmt = kg => kg==null?'': (kg<1 ? Math.round(kg*1000)+' g' : kgFmt(kg)+' kg');

/* ================== RENDER ETICHETTA ================== */
// prezzo: 'kg' = prezzo al chilo (totale = €/kg × peso); 'pezzo' = prezzo fisso a confezione (€/kg calcolato)
function prezzoCalc(p,kg,tipo){
  tipo = tipo || p.tipoPrezzo || 'kg';
  if(tipo==='pezzo'){ const v=num(p.prezzoPezzo); return v==null?'':v.toFixed(2); }
  const k=num(p.prezzoKg); return k!=null?k.toFixed(2):'';
}
function prezzoInfo(p){ return (p.tipoPrezzo==='pezzo') ? (num(p.prezzoPezzo)!=null?'€ '+eur(num(p.prezzoPezzo))+'/pz':'') : (num(p.prezzoKg)!=null?'€/kg '+eur(num(p.prezzoKg)):''); }
function tracceText(p){
  const dentro=new Set(highlight(p.ingredienti).found); // un allergene già tra gli ingredienti non va anche nelle tracce
  const list=(p.tracce||[]).filter(k=>!dentro.has(k)).map(k=>ALLERGENI.find(a=>a.k===k)?.t).filter(Boolean);
  let t = list.length ? 'Può contenere tracce di ' + list.join(', ') + '.' : '';
  if(p.tracceExtra) t += (t?' ':'') + p.tracceExtra;
  return t;
}
const getCat = id => S.settings.categorie.find(c=>c.id===id) || S.settings.categorie[0] || {nome:'',colore:'#5E7F45'};
const isPunta = j => (getP(j.pid)||{}).linea==='punta';
const pesoBreve = kg => kg==null?'': (kg<1 ? Math.round(kg*1000)+' g' : String(kg).replace('.',',')+' kg');
// FRONTE linea di punta: nome grande nel colore della categoria + peso netto (stesso campo visivo, art. 13 Reg. 1169/2011)
function frontHTML(job){ return stilePunta() ? frontBoutique(job) : frontHTML_A(job); } // stile A scelto da Giovanni (23/11/2026); lo stile B è stato rimosso
function frontHTML_A(job){
  const st=S.settings, e=st.etichetta, p=getP(job.pid)||{}, c=getCat(p.categoria), P=e.pad, W=e.w, H=e.h;
  const sunH=Math.min(11,H*0.15);
  return `<div class="lbl fr" style="width:${W}mm;height:${H}mm"><div class="fi" style="inset:${P}mm">
    <div class="top"><img src="${LOGO_SOLE}" style="height:${sunH}mm"><div><div class="brand">${esc(st.azienda.nome||'La Magiostra')}</div><div class="sub">${esc(st.azienda.sottotitolo||'Cucina')} · Cremona</div></div></div>
    <div class="nmbox"><div class="nm" style="color:${c.colore}">${esc(p.nome||'Prodotto')}</div>
      ${p.sottotitolo?`<div class="ds">${esc(p.sottotitolo)}</div>`:''}${p.stato?`<div class="fd stt">${esc(STATI[p.stato])}</div>`:''}
      ${p.fraseFronte?`<div class="fd">${esc(p.fraseFronte)}</div>`:''}</div>
    <img class="wm" src="${LOGO_SOLE}">
    <div class="band" style="background:${c.colore}"><span class="ct">${esc((c.nome||'').toUpperCase())}</span><span class="pw">${job.kg!=null?pesoBreve(job.kg):''}</span></div>
  </div></div>`;
}
function fitFronts(root){
  root.querySelectorAll('.lbl.fr').forEach(l=>{
    const box=l.querySelector('.nmbox'), nm=l.querySelector('.nm'), ds=l.querySelector('.ds'), fd=l.querySelector('.fd');
    const B=l.classList.contains('frb'); let n=B?22:28, d=B?9.5:11;
    const set=()=>{ nm.style.fontSize=n+'pt'; if(ds) ds.style.fontSize=d+'pt'; if(fd) fd.style.fontSize=Math.max(7,d-2.5)+'pt'; };
    set();
    // il nome non deve andare a capo a metà parola
    const tooWide=()=>nm.scrollWidth>nm.clientWidth+0.5;
    while((box.scrollHeight>box.clientHeight+0.5 || tooWide()) && n>10){ n-=0.5; if(d>8) d-=0.1; set(); }
    l.classList.toggle('overflow', box.scrollHeight>box.clientHeight+0.5);
  });
}
function labelsFor(j,opts={}){ return isPunta(j) ? [frontHTML(j), labelHTML(j,opts)] : [labelHTML(j,opts)]; }
function labelHTML(job, opts={}){
  const st=S.settings, e=st.etichetta, a=st.azienda, p=getP(job.pid)||{};
  if(p.linea==='unica') return unicaHTML(job,opts);
  if(p.linea==='punta' && stilePunta()) return retroBoutique(job,opts);
  const cons=getCons(p.conservazione);
  const hl=highlight(p.ingredienti, e.allergeniMaiuscolo);
  const tipo = p.tipoData||'scadenza';
  const scadLbl = tipo==='tmc' ? 'Da consumarsi preferibilmente entro il:' : 'Da consumarsi entro il:';
  const W=e.w, H=e.h, P=e.pad;
  const soleH = Math.min(12, H*0.155);
  const minPt=Math.max(MIN_LEGALE,e.minPt);
  const compatto = st.logo==='compatto';
  let logo='';
  const lg = st.logo;
  if(lg==='sole+scritta') logo=`<img class="sole" src="${LOGO_SOLE}" style="height:${soleH}mm"><div class="hr"><img class="scritta" src="${LOGO_SCRITTA}" style="max-height:${soleH*0.78}mm">${a.sottotitolo?`<div class="azsub">${esc(a.sottotitolo)}</div>`:''}</div>`;
  else if(lg==='scritta') logo=`<div class="hr"><img class="scritta" src="${LOGO_SCRITTA}" style="max-height:${soleH*0.85}mm">${a.sottotitolo?`<div class="azsub">${esc(a.sottotitolo)}</div>`:''}</div>`;
  else if(lg==='sole') logo=`<img class="sole" src="${LOGO_SOLE}" style="height:${soleH}mm"><div class="hr"><div class="aznome">${esc(a.nome)}</div>${a.sottotitolo?`<div class="azsub">${esc(a.sottotitolo)}</div>`:''}</div>`;
  else if(lg==='compatto') logo=`<img class="sole" src="${LOGO_SOLE}" style="height:${Math.min(11.5,H*0.16)}mm"><div class="hc" style="font-size:${minPt}pt">${a.sottotitolo?`<div class="cuc">${esc(a.sottotitolo)}</div>`:''}<div class="rsc">${esc(a.ragioneSociale||a.nome)}</div><div>${esc(a.indirizzo)}</div>${e.mostraContatti&&a.contatti?`<div>${esc(a.contatti)}</div>`:''}</div>`;
  else if(lg==='custom' && st.logoCustom) logo=`<div class="hr"><img class="scritta" src="${st.logoCustom}" style="max-height:${soleH}mm">${a.sottotitolo?`<div class="azsub">${esc(a.sottotitolo)}</div>`:''}</div>`;
  else logo=`<div class="hr"><div class="aznome">${esc(a.nome)}</div>${a.sottotitolo?`<div class="azsub">${esc(a.sottotitolo)}</div>`:''}</div>`;
  const kg = job.kg;
  const prezzo = job.prezzo!=null && job.prezzo!=='' ? num(job.prezzo) : null;
  const tipoP = (job.tipoPrezzo||p.tipoPrezzo)==='pezzo' ? 'pezzo' : 'kg'; // in etichetta solo il prezzo scelto
  const tr = tracceText(p);
  const punta = p.linea==='punta', cat = punta ? getCat(p.categoria) : null;
  if(punta && compatto) logo=`<img class="sole" src="${LOGO_SOLE}" style="height:${Math.min(11.5,H*0.16)}mm"><div class="hc" style="font-size:${minPt}pt"><div class="cuc">${esc((cat.nome||'').toUpperCase())}</div><div class="rsc">${esc(a.ragioneSociale||a.nome)}</div><div>${esc(a.indirizzo)}</div>${e.mostraContatti&&a.contatti?`<div>${esc(a.contatti)}</div>`:''}</div>`;
  return `<div class="lbl ${opts.cut?'cut':''} ${punta?'pt':''}" style="width:${W}mm;height:${H}mm;--m:${minPt}pt;${punta?`--c:${cat.colore}`:''}"><div class="in" style="padding:${P}mm">
    <div class="hd">${logo}</div>
    ${compatto?'':`${a.ragioneSociale?`<div class="rs" style="font-size:${minPt}pt">${esc(a.ragioneSociale)}</div>`:''}
    <div class="addr" style="font-size:${minPt}pt">${esc(a.indirizzo)}</div>
    ${e.mostraContatti&&a.contatti?`<div class="cont" style="font-size:${minPt}pt">${esc(a.contatti)}</div>`:''}`}
    <div class="pn">${esc(p.nome||'Prodotto')}</div>${p.stato?`<div class="ps stt">${esc(STATI[p.stato])}</div>`:''}
    ${p.sottotitolo?`<div class="ps">${esc(p.sottotitolo)}</div>`:''}
    <div class="body"><div class="fit">
      <p class="ing"><b>Ingredienti:</b> ${hl.html}</p>${noteSurg(p,hl)?`<p>${noteSurg(p,hl)}</p>`:''}
      ${tr?`<p class="tr">${esc(tr)}</p>`:''}
      ${p.diciture?`<p>${esc(p.diciture)}</p>`:''}
    </div></div>
    ${cons?`<div class="consb" style="font-size:${minPt}pt">${esc(cons.testo)}</div>`:''}
    ${e.piedeCompatto ? `<div class="ft fc" style="font-size:${minPt}pt">
      <div>${scadLbl} <b class="big">${fmtD(job.scad)}</b></div>
      <div class="r2"><span>Lotto: <b>${esc(job.lotto)}</b>${e.mostraProduzione!==false?` · ${esc(e.etichettaProdotto.replace(/:$/,''))} ${fmtD(job.prod)}`:''}</span><span>Peso netto <b class="big">${kg!=null?kgFmt(kg)+' kg':'—'}</b></span></div>
      ${job.showPrice && prezzo!=null ? `<div class="r2"><span></span><span>${tipoP==='pezzo'?'Prezzo':'Prezzo al kg'} <b class="big">€ ${eur(prezzo)}</b></span></div>`:''}
    </div>` : `<div class="ft" style="font-size:${minPt}pt">
      <div class="sc">${scadLbl} <b class="big">${fmtD(job.scad)}</b></div>
      <div class="ftr">
        <div class="dl">${e.mostraProduzione!==false?`<div>${esc(e.etichettaProdotto)} ${fmtD(job.prod)}</div>`:''}<div>Lotto: <b>${esc(job.lotto)}</b></div></div>
        <div class="box"><span class="k">Peso netto</span> <span class="v">${kg!=null?kgFmt(kg)+' kg':'—'}</span>
        ${job.showPrice && prezzo!=null ? `<div class="pr"><span class="k">${tipoP==='pezzo'?'Prezzo':'Prezzo al kg'}</span> <span class="v">€ ${eur(prezzo)}</span></div>`:''}</div>
      </div>
    </div>`}
  </div></div>`;
}
/* ===== STILE BOUTIQUE (0.11.0, scelto da Giovanni il 28/12/2026 per dispensa e vasi: linea di punta) =====
   Fronte: nome, peso e il sole originale intero. Retro: tutte le diciture obbligatorie a 7 pt in Arial, come sulle altre etichette.
   Il sole e la scritta a mano sono gli stessi PNG del logo, ricolorati una volta all'avvio: cambia solo il colore, mai il disegno. */
const soleBoutique = cls => `<i class="${cls}"></i>`;
// 0.11.2: Giovanni ha scelto il boutique chiaro (29/12/2026). Se nessuno ha ancora scelto lo stile in Impostazioni, la PROVA mostra
// quello chiaro e la versione normale resta colorata: promuovere il codice non cambia da solo le etichette in uso.
const stilePunta = () => { const b=S.settings.boutique||(PROVA?'chiaro':'colore'); return b==='colore'?'':b; };
const bqClasse = () => stilePunta()==='scuro'?'bq bqs':'bq';
for(const [logo,var_] of [[LOGO_SOLE,'--sole'],[LOGO_SCRITTA,'--scritta']]){ const im=new Image(); im.onload=()=>{ for(const [nome,colore] of [[var_+'-verde','#1f4a2c'],[var_+'-panna','#fff3e6']]){
    const c=document.createElement('canvas'); c.width=im.naturalWidth; c.height=im.naturalHeight; const x=c.getContext('2d');
    x.drawImage(im,0,0); x.globalCompositeOperation='source-in'; x.fillStyle=colore; x.fillRect(0,0,c.width,c.height);
    document.documentElement.style.setProperty(nome,`url("${c.toDataURL()}")`); } }; im.src=logo; }
// I caratteri si caricano subito: se il nome si misurasse prima che siano pronti, uno lungo uscirebbe tagliato (0.11.2)
Promise.all(['MagCap','MagOsw','MagSer'].map(f=>document.fonts.load('700 20pt '+f))).then(()=>fitLabels(document)).catch(()=>{});
function frontBoutique(job){
  const e=S.settings.etichetta, p=getP(job.pid)||{};
  return `<div class="lbl ${bqClasse()} bf" style="width:${e.w}mm;height:${e.h}mm"><div class="carta">${soleBoutique('sb')}
    <div class="bbox"><div class="bnm">${esc(p.nome||'Prodotto')}</div>${p.sottotitolo?`<div class="bds">${esc(p.sottotitolo)}</div>`:''}${p.stato?`<div class="bds stt">${esc(STATI[p.stato])}</div>`:''}${p.fraseFronte?`<div class="bds">${esc(p.fraseFronte)}</div>`:''}</div>
    ${soleBoutique('sm')}<div class="bpeso">${job.kg!=null?pesoBreve(job.kg):''}</div></div></div>`;
}
function retroBoutique(job, opts={}){
  const st=S.settings, e=st.etichetta, a=st.azienda, p=getP(job.pid)||{}, minPt=Math.max(MIN_LEGALE,e.minPt);
  const cons=getCons(p.conservazione), hl=highlight(p.ingredienti, e.allergeniMaiuscolo), tr=tracceText(p), ns=noteSurg(p,hl);
  const scadLbl=(p.tipoData||'scadenza')==='tmc'?'Da consumarsi preferibilmente entro il:':'Da consumarsi entro il:';
  const kg=job.kg, prezzo=job.prezzo!=null&&job.prezzo!==''?num(job.prezzo):null, tipoP=(job.tipoPrezzo||p.tipoPrezzo)==='pezzo'?'pezzo':'kg';
  return `<div class="lbl ${bqClasse()} br ${opts.cut?'cut':''}" style="width:${e.w}mm;height:${e.h}mm;--m:${minPt}pt"><div class="in" style="padding:${e.pad}mm">
    <div class="testa"><div class="bnm">${esc(p.nome||'Prodotto')}</div>${p.sottotitolo?`<div class="bds">${esc(p.sottotitolo)}</div>`:''}${p.stato?`<div class="bds stt">${esc(STATI[p.stato])}</div>`:''}${soleBoutique('st')}</div>
    <div class="body"><div class="fit"><p class="ing"><b>Ingredienti:</b> ${hl.html}</p>${ns?`<p>${ns}</p>`:''}${tr?`<p class="tr">${esc(tr)}</p>`:''}${p.diciture?`<p>${esc(p.diciture)}</p>`:''}</div></div>
    ${cons?`<div class="consb" style="font-size:${minPt}pt">${esc(cons.testo)}</div>`:''}
    <div class="ft"><div>${scadLbl} <b class="dt">${fmtD(job.scad)}</b></div>
      <div class="r2"><span>Lotto: <b>${esc(job.lotto)}</b>${e.mostraProduzione!==false?` · ${esc(e.etichettaProdotto.replace(/:$/,''))} ${fmtD(job.prod)}`:''}</span><span>Peso netto <b class="pz">${kg!=null?pesoBreve(kg):'—'}</b></span></div>
      <div class="az"><span><b>${esc(a.ragioneSociale||a.nome)}</b><br>${esc(a.indirizzo)}${e.mostraContatti&&a.contatti?`<br>${esc(a.contatti)}`:''}</span>${job.showPrice&&prezzo!=null?`<span class="pr">${tipoP==='pezzo'?'Prezzo':'Prezzo al kg'}<br><b>€ ${eur(prezzo)}</b></span>`:''}</div></div>
  </div></div>`;
}
// Fronte: il nome si riduce finché sta sopra il sole. Retro: se la ricetta è lunga si stringe la testata, mai il testo di legge.
function fitBoutique(root){
  const riduci=(nm,box,da,a)=>{ let n=da; const set=()=>nm.style.fontSize=n+'pt'; set();
    while((nm.scrollWidth>nm.clientWidth+0.5||box.scrollHeight>box.clientHeight+0.5)&&n>a){ n-=0.5; set(); } };
  root.querySelectorAll('.lbl.bf').forEach(l=>{ const box=l.querySelector('.bbox'); riduci(l.querySelector('.bnm'),box,21,11);
    l.classList.toggle('overflow', box.scrollHeight>box.clientHeight+0.5); });
  root.querySelectorAll('.lbl.br').forEach(l=>{ const t=l.querySelector('.testa'), nm=l.querySelector('.bnm'), body=l.querySelector('.body'), fit=l.querySelector('.fit');
    fit.style.fontSize=Math.max(MIN_LEGALE,S.settings.etichetta.minPt)+'pt';
    for(let k=0;k<4;k++){ l.dataset.liv=k; riduci(nm,t,[17,14,12,10][k],k===3?8:9); if(fit.offsetHeight<=body.clientHeight+0.5) break; }
    l.classList.toggle('nome-tagliato', t.scrollHeight>t.clientHeight+0.5||nm.scrollWidth>nm.clientWidth+0.5); });
}
/* ===== ETICHETTA UNICA COLORATA (dalla 0.9.1, per le vaschette da frigo: tutto su una sola etichetta, "prova A" scelta da Giovanni il 28/11/2026) =====
   Stesso formato e stessi fogli dell'etichetta standard. Colore = categoria del prodotto. Tutte le diciture obbligatorie a 7 pt (minimo di legge);
   il testo bianco sta solo su un colore scurito quanto basta per un contrasto ≥ 4,5:1. Le parti colorate stanno dentro il margine (niente colore sul bordo). */
function coloreScuro(hex){ const m=/^#?([0-9a-f]{6})$/i.exec(hex||''); if(!m) return '#4a5a3a'; let c=[0,2,4].map(i=>parseInt(m[1].slice(i,i+2),16));
  const L=()=>{ const v=c.map(x=>{ x/=255; return x<=.03928?x/12.92:((x+.055)/1.055)**2.4; }); return .2126*v[0]+.7152*v[1]+.0722*v[2]; };
  while(1.05/(L()+.05)<4.5) c=c.map(x=>x*.93); return '#'+c.map(x=>Math.round(x).toString(16).padStart(2,'0')).join(''); }
function unicaHTML(job, opts={}){
  const st=S.settings, e=st.etichetta, a=st.azienda, p=getP(job.pid)||{}, c=getCat(p.categoria);
  const W=e.w, H=e.h, P=e.pad, minPt=Math.max(MIN_LEGALE,e.minPt);
  const cons=getCons(p.conservazione), hl=highlight(p.ingredienti, e.allergeniMaiuscolo), tr=tracceText(p), ns=noteSurg(p,hl);
  const scadLbl=(p.tipoData||'scadenza')==='tmc'?'Da consumarsi preferibilmente entro il:':'Da consumarsi entro il:';
  const kg=job.kg, prezzo=job.prezzo!=null&&job.prezzo!==''?num(job.prezzo):null, tipoP=(job.tipoPrezzo||p.tipoPrezzo)==='pezzo'?'pezzo':'kg';
  return `<div class="lbl u ${opts.cut?'cut':''}" style="width:${W}mm;height:${H}mm;--m:${minPt}pt;--c:${c.colore};--cd:${coloreScuro(c.colore)}"><div class="in" style="inset:${Math.max(2,P-0.4)}mm">
    <div class="uh"><img src="${LOGO_SOLE}" style="height:${Math.min(9,H*0.125)}mm"><div class="tx"><div class="ct">${esc((c.nome||'').toUpperCase())}</div><b>${esc(a.ragioneSociale||a.nome)}</b><br>${esc(a.indirizzo)}${e.mostraContatti&&a.contatti?`<br>${esc(a.contatti)}`:''}</div></div>
    <div class="namebox"><div class="unm">${esc(p.nome||'Prodotto')}</div>${p.sottotitolo?`<div class="sub">${esc(p.sottotitolo)}</div>`:''}${p.stato?`<div class="stt">${esc(STATI[p.stato])}</div>`:''}</div>
    <div class="body"><div class="fit"><p class="ing"><b>Ingredienti:</b> ${hl.html}</p>${ns?`<p>${ns}</p>`:''}${tr?`<p class="tr">${esc(tr)}</p>`:''}${p.diciture?`<p>${esc(p.diciture)}</p>`:''}</div></div>
    ${cons?`<div class="cons">${esc(cons.testo)}</div>`:''}
    <div class="uft"><div class="sc">${scadLbl}<br><span class="big">${fmtD(job.scad)}</span><br>Lotto <b>${esc(job.lotto)}</b>${e.mostraProduzione!==false?` · ${esc(e.etichettaProdotto.replace(/:$/,''))} ${fmtD(job.prod)}`:''}</div>
      <div class="pp">Peso netto<br><span class="big">${kg!=null?kgFmt(kg)+' kg':'—'}</span>${job.showPrice&&prezzo!=null?`<br>${tipoP==='pezzo'?'Prezzo':'Prezzo al kg'} <b>€ ${eur(prezzo)}</b>`:''}</div></div>
  </div></div>`;
}
// nome: da 15 pt in giù finché sta nel riquadro, senza andare a capo a metà parola
function fitUnica(root){
  root.querySelectorAll('.lbl.u').forEach(l=>{ const nm=l.querySelector('.unm'), box=l.querySelector('.namebox'); if(!nm||!box) return;
    let n=15; const set=()=>nm.style.fontSize=n+'pt'; set();
    while((nm.scrollWidth>nm.clientWidth+0.5||box.scrollHeight>box.clientHeight+0.5)&&n>9){ n-=0.5; set(); } });
}
const MIN_LEGALE=7; // pt: x-height ≈ 1,28 mm in Arial (Reg. UE 1169/2011 art. 13: ≥ 1,2 mm)
function fitLabels(root){
  fitFronts(root); fitUnica(root); fitBoutique(root);
  const e=S.settings.etichetta;
  root.querySelectorAll('.lbl').forEach(l=>{
    const body=l.querySelector('.body'), fit=l.querySelector('.fit'); if(!body||!fit) return;
    // scelta di Giovanni: testo sempre al minimo consentito dalla legge, mai più grande
    const size=Math.max(MIN_LEGALE,e.minPt); fit.style.fontSize=size+'pt';
    l.classList.toggle('overflow', fit.offsetHeight>body.clientHeight+0.5 || l.classList.contains('nome-tagliato'));
    l.dataset.pt=size;
  });
}

