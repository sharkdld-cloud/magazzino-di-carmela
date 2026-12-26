(()=>{
const L=window.CARMELA_LOGIC,D=window.CARMELA_DATA;
const $=s=>document.querySelector(s),app=$('#app');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro=c=>((c||0)/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const moneyInput=c=>c===null||c===undefined?'':(c/100).toFixed(2).replace('.',',');
let mode=localStorage.getItem('magazzino-carmela-mode')||'condiviso';
const key=()=>mode==='prova'?'magazzino-carmela-prova-v1':'magazzino-carmela-condiviso-v1';
const histKey=()=>key()+'-annulla';
let loadWarning='',localStateCorrupt=false,state=load(),view={name:'home'},selection={},search='',busy=false,stream=null,autoScanner=null,cameraSession=0,barcodeDetector=null,detectorUnavailable=false,installPrompt=window.__magazzinoInstallPrompt||null,lastResult='',syncTimer=null,syncBusy=false,syncAgain=false,localRevision=0,conflictPromptSha='',syncStatusText='',nextSyncAt=0,remoteChangedWhileEditing=false,photoFile=null,photoUrl='';
const syncClient=window.CARMELA_SYNC?CARMELA_SYNC.createClient({fetch:window.fetch.bind(window),storage:localStorage,validate:L.validateState}):null;
// Il codice privato non viaggia mai in un link: Domenico lo incolla una volta su ogni telefono.
function setSyncStatus(text){
 const next=text||'';
 if(next===syncStatusText){const el=$('#sync-status');if(el&&el.textContent===next&&el.hidden===!next)return}
 syncStatusText=next;
 const el=$('#sync-status');if(el){el.textContent=syncStatusText;el.hidden=!syncStatusText&&!el.classList.contains('sync-slot')}
}
function refreshAfterSync(){
 const scrollY=window.scrollY,searchEl=$('#search'),hadFocus=searchEl&&document.activeElement===searchEl,pos=hadFocus?searchEl.selectionStart:null;
 const singlePrice=$('#sale-price')?$('#sale-price').value:null,multiTotal=$('#multi-total')?$('#multi-total').value:null;
 if(view.name==='flow')updateFlowList();
 else if(['home','stock','multi','promo','single','carica','review'].includes(view.name))render();
 else return;
 if(singlePrice!==null&&$('#sale-price'))$('#sale-price').value=singlePrice;
 if(multiTotal!==null&&$('#multi-total'))$('#multi-total').value=multiTotal;
 window.scrollTo({top:scrollY,behavior:'instant'});
 if(hadFocus){const n=$('#search');if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}
}
function sameWarehouse(a,b){return L.sameState(L.ensureCatalog(a,D.PRODUCTS),L.ensureCatalog(b,D.PRODUCTS))}
function applyRemoteState(remote,sha){
 // Anche con lo stesso SHA: se il contenuto è già uguale, guarisci solo i metadati senza render/loop.
 if(sameWarehouse(state,remote)){
  const m=syncClient.meta();
  if(m.sha!==sha||m.pending||m.conflict||m.authError)syncClient.setMeta({...m,sha,pending:false,conflict:false,authError:false,lastSync:new Date().toISOString()});
  conflictPromptSha='';setSyncStatus('');return false;
 }
 localStorage.setItem(key()+'-prima-ripristino',JSON.stringify({savedAt:new Date().toISOString(),state}));
 pushHistory('Prima dell’aggiornamento dall’altro telefono');
 state=L.ensureCatalog(remote,D.PRODUCTS);localStorage.setItem(key(),JSON.stringify(state));
 // Segna lo SHA come visto solo dopo aver applicato davvero il contenuto remoto.
 syncClient.setMeta({...syncClient.meta(),sha,pending:false,conflict:false,authError:false,lastSync:new Date().toISOString()});
 if(['edit','new','link','unknown'].includes(view.name))remoteChangedWhileEditing=true;
 conflictPromptSha='';setSyncStatus('');refreshAfterSync();
 toast(`Magazzino aggiornato: ${L.totals(state).pieces} pezzi.`);
 return true;
}
function showSyncConflict(remote,sha){
 if(conflictPromptSha===sha)return;
 if($('#modal-root').innerHTML.trim()){setSyncStatus('Magazzino cambiato su due telefoni: scegli quale tenere.');return}
 conflictPromptSha=sha;setSyncStatus('Magazzino cambiato su due telefoni: scegli quale tenere.');
 confirmModal('Magazzino cambiato su due telefoni',`Questo telefono: ${L.totals(state).pieces} pezzi. Altro telefono: ${L.totals(remote).pieces} pezzi. Quale vuoi tenere?`,async()=>{
  conflictPromptSha='';const m=syncClient.meta();syncClient.setMeta({...m,sha,pending:true,conflict:false});await syncPush(true);
 },'Tieni quelli di questo telefono');
 const no=$('#modal-no');
 if(no){no.textContent='Prendi quelli dell’altro telefono';no.onclick=()=>{$('#modal-root').innerHTML='';applyRemoteState(remote,sha)}}
}
async function pullOnce(show){
 const before=syncClient.meta();
 const r=await syncClient.pull();
 const m=syncClient.meta();
 if(r.status==='empty')return'push';
 if(r.status!=='ok')return null;
 const sameContent=sameWarehouse(state,r.state);
 if(m.pending){
  if(sameContent){
   syncClient.setMeta({...syncClient.meta(),sha:r.sha,pending:false,conflict:false,authError:false,lastSync:new Date().toISOString()});
   setSyncStatus('');return null;
  }
  if(r.sha===m.sha)return'push';
  showSyncConflict(r.state,r.sha);return null;
 }
 // Non fidarti solo dello SHA: una vecchia versione poteva averlo salvato senza applicare i dati.
 // Se il contenuto differisce e non ci sono modifiche locali in attesa, applica il remoto anche con SHA uguale.
 if(!sameContent)applyRemoteState(r.state,r.sha);
 else{
  const cur=syncClient.meta();
  if(cur.sha!==r.sha||cur.conflict||cur.authError)syncClient.setMeta({...cur,sha:r.sha,pending:false,conflict:false,authError:false,lastSync:new Date().toISOString()});
  setSyncStatus('');if(show&&before.sha)toast('Magazzino già aggiornato.');
 }
 return null;
}
async function pushLoop(){
 while(syncClient.meta().pending){
  if(!navigator.onLine){setSyncStatus('Cambiamenti da mandare: ci penso io appena torna internet.');return}
  const revision=localRevision,snapshot=L.clone(state);
  const r=await syncClient.push(snapshot);
  if(r.status==='conflict'){setSyncStatus('Magazzino cambiato su due telefoni: controllo cosa è successo.');return'pull'}
  if(localRevision!==revision){
   // Un'altra modifica è arrivata mentre inviavo la precedente: non perderla, invia subito anche lei.
   syncClient.markPending();continue;
  }
  setSyncStatus('');return null;
 }
 return null;
}
async function runSync(kind,show=false,force=false){
 if(!syncClient||!syncClient.config()||mode==='prova')return;
 if(!show&&!force&&Date.now()<nextSyncAt)return;
 if(syncBusy){syncAgain=true;return}
 syncBusy=true;
 try{
  let next=kind==='push'&&syncClient.meta().pending?'push':'pull';
  for(let i=0;i<4&&next;i++){
   next=next==='push'?await pushLoop():await pullOnce(show);
   show=false;
  }
 }catch(e){
  if(e&&e.auth){syncClient.markAuthError();nextSyncAt=Date.now()+10*60*1000;setSyncStatus('Collegamento da rinnovare: i dati restano sul telefono.')}
  else{nextSyncAt=Date.now()+30*1000;if(kind==='push')syncClient.markPending();setSyncStatus(syncClient.meta().pending?'Cambiamenti da mandare: riprovo da sola tra pochi secondi.':'Collegamento in attesa: riprovo da sola tra pochi secondi.')}
  if(show||(e&&e.auth))toast(e.message||'Collegamento non riuscito. I dati restano sul telefono.');
 }finally{
  syncBusy=false;
  if(syncAgain){syncAgain=false;setTimeout(()=>runSync(syncClient.meta().pending?'push':'pull'),100)}
 }
}
async function syncPull(show){return runSync('pull',show)}
async function syncPush(){return runSync('push')}
function queueSync(){
 if(mode==='prova'||!syncClient)return;
 syncClient.markPending();
 if(!syncClient.config())return;
 setSyncStatus('Sto mandando il cambiamento all’altro telefono…');
 clearTimeout(syncTimer);syncTimer=setTimeout(()=>runSync('push',false,true),150);
}
function syncTick(){if(!document.hidden&&navigator.onLine)runSync(syncClient&&syncClient.meta().pending?'push':'pull')}
function fresh(){return L.clone(D.INITIAL)}
function load(){try{const raw=localStorage.getItem(key());if(!raw)return fresh();const x=JSON.parse(raw);if(L.validateState(x).ok){const migrated=L.ensureCatalog(x,D.PRODUCTS);if(JSON.stringify(migrated)!==JSON.stringify(x))localStorage.setItem(key(),JSON.stringify(migrated));return migrated}localStorage.setItem(key()+'-copia-non-valida',raw);localStateCorrupt=true;loadWarning='I dati salvati non si leggevano: ho tenuto una copia e sono ripartita dalle quantità iniziali.'}catch(e){try{localStorage.setItem(key()+'-copia-non-valida',localStorage.getItem(key())||'')}catch(_){}localStateCorrupt=true;loadWarning='I dati salvati non si leggevano: ho tenuto una copia e sono ripartita dalle quantità iniziali.'}return fresh()}
function save(){localRevision++;state.updatedAt=new Date().toISOString();localStorage.setItem(key(),JSON.stringify(state));window.dispatchEvent(new CustomEvent('magazzino-aggiornato',{detail:{mode,state:L.clone(state)}}));queueSync()}
function pushHistory(label){let h=[];try{h=JSON.parse(localStorage.getItem(histKey()))||[]}catch(e){}h.push({label,state:L.clone(state),at:Date.now()});localStorage.setItem(histKey(),JSON.stringify(h.slice(-30)))}
function canUndo(){try{return (JSON.parse(localStorage.getItem(histKey()))||[]).length>0}catch(e){return false}}
function lastOperation(){try{const h=JSON.parse(localStorage.getItem(histKey()))||[];return h.length?h[h.length-1].label:''}catch(e){return''}}
function commit(next,label,message){pushHistory(label);state=next;save();lastResult=message;render();document.body.classList.add('tap-lock');setTimeout(()=>document.body.classList.remove('tap-lock'),650)}
function undo(){let h=[];try{h=JSON.parse(localStorage.getItem(histKey()))||[]}catch(e){}const last=h.pop();if(!last)return;localStorage.setItem(histKey(),JSON.stringify(h));state=L.ensureCatalog(last.state,D.PRODUCTS);save();lastResult='Annullato: tutto come prima.';view={name:'home'};render();toast(lastResult)}
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(t._x);t._x=setTimeout(()=>t.classList.remove('show'),3400)}
function stopCamera(){cameraSession++;if(autoScanner){autoScanner.stop();autoScanner=null}if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}}
function clearPhoto(){photoFile=null;if(photoUrl){URL.revokeObjectURL(photoUrl);photoUrl=''}}
function go(v){stopCamera();if(view.name==='photo'&&v.name!=='photo')clearPhoto();view=v;search='';render();window.scrollTo({top:0,behavior:'instant'})}
function header(title,sub=''){return `<div class="topbar"><button class="back" data-go="home" aria-label="Indietro">‹</button><div><h2>${esc(title)}</h2>${sub?`<p class="subtitle">${esc(sub)}</p>`:''}</div></div>`}

const ICONS={
 plus:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
 tag:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8" cy="8" r="1.6"/></svg>',
 box:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/></svg>',
 star:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4l2.2 4.7L19.5 9.5l-3.8 3.6 1 5.1-4.7-2.5-4.7 2.5 1-5.1L4.5 9.5l5.3-.8z"/></svg>',
 barcode:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5v14M9 5v14M12 5v14M16 5v14M19 5v14"/></svg>',
 image:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="3"/><circle cx="9" cy="10" r="1.7"/><path d="M5 17l5-4 3 2.5L16.5 12 20 15"/></svg>',
 receipt:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21z"/><path d="M9 8h6M9 12h6M9 16h4"/></svg>',
 list:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/></svg>',
 send:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12L20 4l-5 16-3.5-6.5z"/><path d="M11.5 13.5L20 4"/></svg>'
};
function ico(name){return `<span class="ico" aria-hidden="true">${ICONS[name]||''}</span>`}
function product(id){return state.products.find(p=>p.id===id)}
function filtered(list){const q=L.normName(search),c=L.normCode(search);return list.filter(p=>!q||L.normName(p.name).includes(q)||L.normName(p.group||'').includes(q)||(q.includes('welcome')&&/^PK/.test(p.internal||''))||(c&&(L.normCode(p.internal).includes(c)||L.normCode(p.ean).includes(c))))}
function rowSingle(p,action){return `<div class="row"><button class="row-main" data-single="${p.id}" data-action="${action}"><span class="row-name">${esc(p.name)}</span><span class="row-sub">${p.qty?`${p.qty} ${p.qty===1?'pezzo':'pezzi'} in magazzino`:'Non è ancora in magazzino'}${p.internal?` · ${esc(p.internal)}`:''}${p.sale===0?' · Omaggio':''}</span></button><span class="qty-badge">${p.qty}</span></div>`}
function rowSelect(p){const q=selection[p.id]||0;return `<div class="row"><div class="row-main"><div class="row-name">${esc(p.name)}</div><div class="row-sub">${p.qty} in magazzino${p.internal?` · ${esc(p.internal)}`:''}${p.sale===0?' · Omaggio':''}</div></div><div class="stepper"><button data-dec="${p.id}" aria-label="Togli uno">−</button><output>${q}</output><button data-inc="${p.id}" aria-label="Aggiungi uno">+</button></div></div>`}
function cameraCard(action){return `<section class="card camera-card ${action}"><div class="camera-head"><span class="camera-ico" aria-hidden="true">▦</span><div><h3>Inquadra il codice</h3><p>Lo riconosco da solo</p></div></div><div class="camera-view"><video id="camera" playsinline muted aria-label="Inquadratura fotocamera per il codice a barre"></video><div class="scan-guide" aria-hidden="true"><span class="corner tl"></span><span class="corner tr"></span><span class="corner bl"></span><span class="corner br"></span><span class="scan-line"></span></div></div><p class="camera-msg" id="camera-msg" aria-live="polite">Sto cercando il codice…</p><div class="camera-fallback"><button class="secondary compact" id="shoot">Scatta foto</button><button class="secondary compact" id="phone-camera">Fotocamera telefono</button></div></section>`}
function render(){
 stopCamera();document.body.classList.toggle('home-view',view.name==='home');
 if(view.name==='home')return renderHome();
 if(view.name==='carica')return renderCarica();
 if(view.name==='photo')return renderPhoto();
 if(view.name==='review')return renderReview();
 if(view.name==='flow')return renderFlow();
 if(view.name==='single')return renderSingle();
 if(view.name==='multi')return renderMulti(false);
 if(view.name==='promo')return renderMulti(true);
 if(view.name==='stock')return renderStock();
 if(view.name==='new')return renderNew();
 if(view.name==='unknown')return renderUnknown();
 if(view.name==='link')return renderLink();
 if(view.name==='edit')return renderEdit();
}
function renderHome(){
 const t=L.totals(state);
 const homeNotice=loadWarning?`<div class="warning home-notice"><span>${esc(loadWarning)}</span></div>`:lastResult?`<div class="success home-notice"><span>${esc(lastResult)}</span>${canUndo()?'<button class="secondary" id="undo">Annulla</button>':''}</div>`:installPrompt?'<button class="install home-notice" id="install">Installa app sul telefono</button>':'';
 app.innerHTML=`<div class="home-screen"><section class="hero">${mode==='prova'?'<p class="mode-badge">Modalità prova</p>':''}<h1 class="home-title" aria-label="Magazzino Carmela"><span class="title-kicker">Magazzino</span><span class="title-ornament" aria-hidden="true"><i></i></span><span class="title-name">Carmela</span></h1><p>${t.pieces} pezzi in magazzino</p><p class="small sync-slot" id="sync-status" aria-live="polite">${esc(syncStatusText)}</p></section>
 <nav class="home-actions">
 <button class="home-btn green" data-go="carica">${ico('plus')}<span><strong>Carica</strong><small>È arrivato qualcosa</small></span></button>
 <button class="home-btn rose" data-go="venduto">${ico('tag')}<span><strong>Venduto</strong><small>Segna una vendita</small></span></button>
 <button class="home-btn violet" data-go="stock">${ico('box')}<span><strong>Rimanenza</strong><small>Cosa c’è in magazzino</small></span></button>
 <button class="home-btn gold" data-go="promo">${ico('star')}<span><strong>Promo ${state.promoPieces||5} a ${euro(state.promoPrice||5000).replace(',00','')}</strong><small>${state.promoPieces||5} prodotti a scelta</small></span></button>
 </nav>
 <div class="home-notice-slot">${homeNotice}</div></div>`;
 bindCommon();
}

function renderCarica(){
 app.innerHTML=`${header('Carica','Come vuoi aggiungere i prodotti?')}
 <nav class="choice-grid">
  <button class="choice-card green-soft" id="choice-code">${ico('barcode')}<strong>Inquadra codice</strong><small>Un prodotto alla volta</small></button>
  <button class="choice-card rose-soft" id="choice-photo-products">${ico('image')}<strong>Foto prodotti</strong><small>Tanti prodotti insieme</small></button>
  <button class="choice-card violet-soft" id="choice-photo-invoice">${ico('receipt')}<strong>Foto fattura</strong><small>Dopo l’acquisto</small></button>
  <button class="choice-card gold-soft" id="choice-list">${ico('list')}<strong>Scegli elenco</strong><small>Cerca il prodotto</small></button>
 </nav>
 <section class="card compact-card"><h3>Hai già il codice di carico?</h3><p class="small">Incollalo qui e controlla l’elenco prima di confermare.</p>
 <textarea class="field code-field" id="load-code" rows="3" placeholder="Incolla codice o link di carico" autocomplete="off" autocapitalize="none" spellcheck="false"></textarea>
 <div id="form-error" class="error"></div>
 <div class="actions"><button class="primary green-btn" id="open-load-code">Controlla carico</button></div></section>`;
 bindCommon();
 $('#choice-code').onclick=()=>go({name:'flow',action:'carica'});
 $('#choice-list').onclick=()=>go({name:'flow',action:'carica',listOnly:true});
 $('#choice-photo-products').onclick=()=>go({name:'photo',kind:'prodotti'});
 $('#choice-photo-invoice').onclick=()=>go({name:'photo',kind:'fattura'});
 $('#open-load-code').onclick=()=>openLoadCode($('#load-code').value);
}
function openLoadCode(text){
 const r=L.parseLoadPayload(text,state);
 if(!r.ok)return formError(r.error);
 go({name:'review',kind:r.kind,rows:r.rows.map(x=>({...x})),dubbi:r.dubbi});
}
function photoInstructions(kind){
 return kind==='fattura'
  ?'Fotografa tutta la pagina, dritta e leggibile. Lascia visibili prodotti, quantità e prezzi. Puoi coprire i dati che non servono.'
  :'Metti i prodotti in fila, etichette davanti, senza coprirsi. Foto vicina e con buona luce.';
}
function shareText(kind){
 return kind==='fattura'
  ?'Foto fattura per il magazzino. Leggi solo prodotti, quantità e costi. Se non si legge bene, chiedimi una foto nuova: non indovinare. Poi preparami il codice di carico da controllare nell’app.'
  :'Foto prodotti per il magazzino. Conta i prodotti e le quantità. Se non si vede bene, chiedimi una foto nuova: non indovinare. Poi preparami il codice di carico da controllare nell’app.';
}
function renderPhoto(){
 const kind=view.kind==='fattura'?'fattura':'prodotti';
 const title=kind==='fattura'?'Foto fattura':'Foto prodotti';
 app.innerHTML=`${header(title,'Un passaggio alla volta')}
 <section class="card photo-card">
  <p class="photo-help">${photoInstructions(kind)}</p>
  ${photoUrl?`<img class="photo-preview" src="${photoUrl}" alt="Foto scelta">`:`<div class="photo-empty">${ico(kind==='fattura'?'receipt':'image')}<span>Nessuna foto scelta</span></div>`}
  <div class="two photo-actions">
   <button class="primary green-btn" id="photo-shoot">Scatta foto</button>
   <button class="secondary" id="photo-choose">Scegli foto</button>
  </div>
  ${photoFile?`<div class="actions"><button class="primary" id="photo-share">${ico('send')} Invia al Muse di Carmela</button>
  <button class="secondary" id="photo-save">Salva foto sul telefono</button>
  <p class="small">Dopo l’invio, il Muse prepara un codice di carico. Tornando qui lo incolli in <strong>Carica</strong> e controlli l’elenco prima di confermare. La foto non resta salvata nell’app.</p></div>`:''}
  <div id="photo-msg" class="small" aria-live="polite"></div>
  <div class="actions"><button class="secondary" data-go="carica">Indietro</button></div>
 </section>`;
 bindCommon();
 $('#photo-shoot').onclick=()=>{$('#photo-camera-file').dataset.kind=kind;$('#photo-camera-file').click()};
 $('#photo-choose').onclick=()=>{$('#photo-file').dataset.kind=kind;$('#photo-file').click()};
 const share=$('#photo-share');
 if(share)share.onclick=async()=>{
  const msg=$('#photo-msg'),text=shareText(kind);
  try{
   if(navigator.canShare&&navigator.share&&navigator.canShare({files:[photoFile]})){
    await navigator.share({files:[photoFile],title:kind==='fattura'?'Foto fattura':'Foto prodotti',text});
    msg.textContent='Foto inviata. Quando il Muse ti dà il codice di carico, incollalo in Carica.';
   }else if(navigator.share){
    await navigator.share({title:kind==='fattura'?'Foto fattura':'Foto prodotti',text});
    msg.textContent='Ora manda anche la foto nella chat Magazzino Carmela.';
   }else throw new Error('share-unavailable');
  }catch(e){
   if(e&&e.name==='AbortError'){msg.textContent='Invio annullato. La foto è ancora qui.';return}
   msg.textContent='Condivisione non disponibile: tocca “Salva foto sul telefono”, poi mandala nella chat Magazzino Carmela.';
  }
 };
 const save=$('#photo-save');
 if(save)save.onclick=()=>{
  const a=document.createElement('a');a.href=photoUrl;a.download=photoFile.name||'foto-magazzino.jpg';a.click();
  $('#photo-msg').textContent='Foto salvata: mandala nella chat Magazzino Carmela.';
 };
}
function renderReview(){
 const rows=view.rows||[],dubbi=view.dubbi||[];
 const pieces=rows.reduce((a,r)=>a+r.qty,0),spesa=rows.reduce((a,r)=>a+r.spesa,0),base=L.totals(state).pieces;
 app.innerHTML=`${header('Controlla carico',view.kind==='fattura'?'Dalla foto della fattura':'Dalla foto dei prodotti')}
 <section class="card compact-card"><p class="review-total"><strong>${base} → ${base+pieces} pezzi</strong><span>${pieces} da aggiungere · spesa ${euro(spesa)}</span></p>
 <p class="small">Controlla ogni riga. Niente entra in magazzino finché non tocchi Conferma carico.</p></section>
 <div class="list">${rows.map((r,i)=>`<div class="row review-row"><div class="row-main"><div class="row-name">${esc(r.name)}</div><div class="row-sub">Spesa ${euro(r.spesa)}${r.saleMissing?' · prezzo di vendita da decidere':''}</div></div><div class="stepper"><button data-review-dec="${i}" aria-label="Togli uno">−</button><output>${r.qty}</output><button data-review-inc="${i}" aria-label="Aggiungi uno">+</button></div></div>`).join('')||'<p class="small">Nessun prodotto pronto da caricare.</p>'}</div>
 ${dubbi.length?`<section class="card doubt-card"><h3>Da chiarire</h3>${dubbi.map(d=>`<div class="doubt-row"><strong>${esc(d.name)}${d.qty?` · ${d.qty}`:''}</strong><span>${esc(d.reason)}</span></div>`).join('')}<p class="small">Queste righe non vengono caricate.</p></section>`:''}
 <div id="form-error" class="error"></div>
 <div class="sticky-bar"><div class="summary"><span>${pieces} pezzi</span><span>${euro(spesa)}</span></div>
 <button class="primary green-btn" id="confirm-review" ${pieces?'':'disabled'}>Conferma carico</button>
 <button class="secondary" id="cancel-review" style="margin-top:8px">Annulla</button></div>`;
 bindCommon();
 document.querySelectorAll('[data-review-inc]').forEach(b=>b.onclick=()=>{const r=rows[Number(b.dataset.reviewInc)];if(r.qty>=999)return toast('Quantità troppo grande: controllala.');const unit=Math.round(r.spesa/r.qty);r.qty++;r.spesa+=unit;render()});
 document.querySelectorAll('[data-review-dec]').forEach(b=>b.onclick=()=>{const r=rows[Number(b.dataset.reviewDec)];const unit=Math.round(r.spesa/r.qty);r.qty--;r.spesa-=unit;if(r.qty<=0)rows.splice(Number(b.dataset.reviewDec),1);render()});
 $('#cancel-review').onclick=()=>go({name:'carica'});
 $('#confirm-review').onclick=()=>{
  if(busy)return;busy=true;
  try{
   const r=L.applyLoadBatch(state,rows);
   if(!r.ok)return formError(r.error);
   view={name:'home'};
   commit(r.state,'Carico da foto',`Fatto. Caricati ${r.pieces} pezzi. Ora sono ${L.totals(r.state).pieces} in magazzino.`);
  }finally{busy=false}
 };
}
function bindSingleRows(){document.querySelectorAll('[data-single]').forEach(b=>b.onclick=()=>go({name:'single',id:b.dataset.single,action:b.dataset.action,qty:1}))}
function updateFlowList(){
 if(view.name!=='flow')return;const el=$('#flow-list');if(!el)return;
 const action=view.action,isLoad=action==='carica';
 const list=filtered(isLoad?state.products:state.products.filter(p=>p.qty>0));
 el.innerHTML=list.map(p=>rowSingle(p,action)).join('')||'<p class="small">Nessun prodotto trovato.</p>';
 bindSingleRows();
}
function renderFlow(){
 const action=view.action,isLoad=action==='carica';
 app.innerHTML=`${header(isLoad?(view.listOnly?'Scegli elenco':'Inquadra codice'):'Venduto',isLoad?(view.listOnly?'Cerca il prodotto arrivato':'Prodotti arrivati'):'Segna una vendita')}
 ${view.listOnly?'':cameraCard(action)}
 ${!isLoad?'<button class="secondary compact multi-link" data-go="multi">Più prodotti insieme</button>':''}
 <section class="card flow-list-card"><h3>Oppure scegli dall’elenco</h3><input class="search" id="search" placeholder="Cerca nome o codice" value="${esc(search)}" autocomplete="off">
 <div class="list" id="flow-list"></div>
 ${isLoad?'<div class="actions"><button class="secondary" data-go="new">Non lo trovi? Aggiungi prodotto nuovo</button></div>':''}</section>`;
 bindCommon();updateFlowList();if(!view.listOnly)bindCamera(action);bindSearch(updateFlowList);
}
function renderSingle(){
 const p=product(view.id),isLoad=view.action==='carica';if(!p)return go({name:'home'});
 const qty=view.qty||1,max=isLoad?9999:p.qty;
 app.innerHTML=`${header(isLoad?'Carica':'Venduto')}<section class="card center"><h3>${esc(p.name)}</h3><p class="subtitle">${p.qty} in magazzino</p>
 <p><strong>${isLoad?'Quanti ne sono arrivati?':'Quanti ne hai venduti?'}</strong></p>
 <div class="stepper big-stepper"><button id="q-dec">−</button><output id="q-out">${qty}</output><button id="q-inc">+</button></div>
 ${isLoad&&p.sale===null?`<label class="field" for="sale-price">A quanto lo vendi?</label><input class="field" id="sale-price" inputmode="decimal" placeholder="Esempio 11,00">`:''}
 ${!isLoad?(p.sale===0?'<p class="warning">Omaggio: non si paga.</p>':`<label class="field" for="sale-price">Quanto hai incassato?</label><input class="field" id="sale-price" inputmode="decimal" value="${moneyInput(view.manualTotal!==undefined?view.manualTotal:(p.sale||0)*qty)}"><p class="small">Cambia il totale se è un’offerta.</p>`):''}
 <div id="form-error" class="error"></div><div id="form-warning"></div>
 <div class="actions"><button class="primary ${isLoad?'green-btn':''}" id="confirm-single">${isLoad?`Aggiungi ${qty} al magazzino`:p.sale===0?`Dai ${qty} in omaggio`:`Segna ${qty} vendut${qty===1?'o':'i'}`}</button><button class="secondary" data-go="${view.action}">Indietro</button></div></section>`;
 bindCommon();
 const setQty=n=>{view.qty=Math.max(1,Math.min(max,n));render()};const pe=$('#sale-price');if(pe&&!isLoad)pe.oninput=()=>{const m=L.parseMoney(pe.value);view.manualTotal=m.ok?m.cents:undefined};
 $('#q-dec').onclick=()=>setQty(qty-1);$('#q-inc').onclick=()=>setQty(qty+1);
 $('#confirm-single').onclick=()=>{
  if(busy)return;busy=true;
  try{
   if(isLoad){
    const priceEl=$('#sale-price');
    const doLoad=allowZero=>{const r=L.applyLoad(state,p.id,qty,priceEl?priceEl.value:undefined,{allowZero});if(!r.ok){if(r.needsZeroConfirm)return confirmModal('Prezzo zero','È un prodotto da regalare?',()=>doLoad(true));return formError(r.error)}commit(r.state,'Carico '+p.name,`Fatto. ${p.name}: ora ce ne sono ${r.product.qty}.`);view={name:'home'};render()};
    doLoad(false);
   }else{
    const m=p.sale===0?{ok:true,cents:0}:L.parseMoney($('#sale-price').value);if(!m.ok)return formError(m.error);
    const doSale=allowZero=>{const r=L.applySale(state,{[p.id]:qty},m.cents,{allowZero});if(!r.ok){if(r.needsZeroConfirm)return confirmModal('Prezzo zero','Lo stai regalando?',()=>doSale(true));return formError(r.error)}commit(r.state,(r.gift?'Omaggio ':'Vendita ')+p.name,r.gift?`Omaggio segnato. Incassato ${euro(0)}.`:`Vendita segnata. Incassato ${euro(m.cents)}.${r.finished.length?` ${r.finished.join(', ')} è finito.`:''}`);view={name:'home'};render()};
    if(m.warning)return confirmModal('Controlla il prezzo',`${m.warning} Totale: ${euro(m.cents)}.`,()=>doSale(false));
    if(m.cents>0&&m.cents<p.cost*qty)return confirmModal('Attenzione',`Incassi ${euro(m.cents)}, ma ${qty===1?'il prodotto costa':'i prodotti costano'} ${euro(p.cost*qty)}. Confermi lo stesso?`,()=>doSale(false));
    doSale(false);
   }
  }finally{busy=false}
 };
}
function formError(msg){const e=$('#form-error');if(e)e.textContent=msg;toast(msg)}
function draftKey(promo){return `magazzino-carmela-bozza-${mode}-${promo?'promo':'multi'}`}
function loadDraft(promo){try{selection=JSON.parse(localStorage.getItem(draftKey(promo)))||{}}catch(e){selection={}}let changed=false;for(const id of Object.keys(selection)){const p=product(id);if(!p||p.qty<=0){delete selection[id];changed=true}else if(selection[id]>p.qty){selection[id]=p.qty;changed=true}}if(changed)localStorage.setItem(draftKey(promo),JSON.stringify(selection))}
function saveDraft(promo){localStorage.setItem(draftKey(promo),JSON.stringify(selection))}
function renderMulti(promo){loadDraft(promo);
 const list=filtered(state.products.filter(p=>p.qty>0));
 const pieces=Object.values(selection).reduce((a,b)=>a+b,0);
 const auto=Object.entries(selection).reduce((a,[id,q])=>{const p=product(id);return a+(p&&p.sale?p.sale*q:0)},0);
 const promoPieces=state.promoPieces||5,promoPrice=state.promoPrice||5000;const total=promo?promoPrice:(view.total!==undefined?view.total:auto);
 const missingPrice=Object.keys(selection).some(id=>{const p=product(id);return selection[id]>0&&(!p||p.sale===null)});
 app.innerHTML=`${header(promo?`Promo ${promoPieces} a ${euro(promoPrice)}`:'Più prodotti insieme',promo?`Scegli ${promoPieces} prodotti`:'Scegli i prodotti venduti')}
 <input class="search" id="search" placeholder="Cerca nome o codice" value="${esc(search)}" autocomplete="off">
 <div class="list">${list.map(rowSelect).join('')||'<p class="small">Nessun prodotto trovato.</p>'}</div>
 ${missingPrice&&!promo?'<div class="warning">Uno dei prodotti non ha un prezzo pronto: scrivi tu il totale vero.</div>':''}${!promo&&Object.keys(selection).some(id=>selection[id]>0&&product(id)&&product(id).sale===0)?'<div class="warning">Gli accessori a 0 € sono omaggio: non aumentano l’incasso.</div>':''}
 <div class="sticky-bar"><div class="summary"><span>${pieces} ${pieces===1?'pezzo scelto':'pezzi scelti'}</span>${promo?`<span>Totale ${euro(promoPrice)}</span>`:`<label>Totale € <input id="multi-total" inputmode="decimal" value="${moneyInput(total)}"></label>`}</div>
 <div id="form-error" class="error"></div>
 <button class="primary ${promo?'gold-btn':''}" id="confirm-multi" ${(promo&&pieces!==promoPieces)||(!promo&&pieces===0)?'disabled':''}>${promo?(pieces<promoPieces?`Scegli ancora ${promoPieces-pieces} ${promoPieces-pieces===1?'prodotto':'prodotti'}`:`✓ Conferma Promo: scala ${promoPieces} pezzi`):`✓ Conferma: scala ${pieces} ${pieces===1?'pezzo':'pezzi'}`}</button></div>`;
 bindCommon();bindSearch();
 document.querySelectorAll('[data-inc]').forEach(b=>b.onclick=()=>{const p=product(b.dataset.inc),q=selection[p.id]||0;if(promo&&pieces>=promoPieces)return toast(`Per la Promo sono ${promoPieces} prodotti.`);if(q>=p.qty)return toast(`Ce ne sono solo ${p.qty}.`);selection[p.id]=q+1;saveDraft(promo);render()});
 document.querySelectorAll('[data-dec]').forEach(b=>b.onclick=()=>{const id=b.dataset.dec;selection[id]=Math.max(0,(selection[id]||0)-1);if(!selection[id])delete selection[id];saveDraft(promo);render()});
 const totalEl=$('#multi-total');if(totalEl)totalEl.oninput=()=>{const m=L.parseMoney(totalEl.value);if(m.ok)view.total=m.cents};
 $('#confirm-multi').onclick=()=>{
  if(busy)return;busy=true;
  try{
   let cents=promoPrice;
   if(!promo){const m=L.parseMoney(totalEl.value);if(!m.ok)return formError(m.error);cents=m.cents;if(m.warning)return confirmModal('Controlla il prezzo',`${m.warning} Totale: ${euro(cents)}.`,()=>finishMulti(promo,cents,false));}
   const v=L.validateSelection(state,selection,promo?promoPieces:undefined);if(!v.ok)return formError(v.error);
   if(cents>0&&cents<v.cost)return confirmModal('Attenzione',`Incassi ${euro(cents)}, ma i prodotti costano ${euro(v.cost)}. Perdi ${euro(v.cost-cents)}. Confermi lo stesso?`,()=>finishMulti(promo,cents,false));
   finishMulti(promo,cents,false);
  }finally{busy=false}
 };
}
function finishMulti(promo,cents,allowZero){
 const r=L.applySale(state,selection,cents,{exact:promo?(state.promoPieces||5):undefined,allowZero});
 if(!r.ok){if(r.needsZeroConfirm)return confirmModal('Prezzo zero','Li stai regalando?',()=>finishMulti(promo,cents,true));return formError(r.error)}
 selection={};localStorage.removeItem(draftKey(promo));view={name:'home'};
 commit(r.state,promo?'Promo':r.gift?'Omaggio':'Vendita più prodotti',`${r.gift?'Omaggio segnato':'Vendita segnata'}. ${r.pieces} pezzi scalati dal magazzino. Incassato ${euro(cents)}.${r.finished.length?` Finiti: ${r.finished.join(', ')}.`:''}`);
}
function renderStock(){
 const t=L.totals(state),list=filtered(state.products.filter(p=>p.qty>0));
 const connectedAt=syncClient&&syncClient.meta().connectedAt?Date.parse(syncClient.meta().connectedAt):0;
 const expirySoon=connectedAt&&Date.now()-connectedAt>330*24*60*60*1000;
 app.innerHTML=`${header('Rimanenza','Cosa c’è in magazzino')}
 <input class="search" id="search" placeholder="Cerca un prodotto" value="${esc(search)}" autocomplete="off">
 <div class="list">${list.map(p=>`<div class="row"><div class="row-main"><div class="row-name">${esc(p.name)}</div><div class="row-sub">${p.internal?esc(p.internal):''}</div></div><span class="qty-badge">${p.qty} ${p.qty===1?'pezzo':'pezzi'}</span><button class="secondary" style="width:auto;padding:9px 13px;min-height:44px" data-edit="${p.id}">Modifica</button></div>`).join('')||'<p class="small">Nessun prodotto trovato.</p>'}</div>
 <section class="card"><h3>Modifica magazzino</h3><p class="small">Correggi quantità e prezzi senza segnare un carico o una vendita. Le vendite già fatte non cambiano.</p><div class="actions"><button class="secondary" data-go="new">Aggiungi prodotto</button><button class="secondary" id="edit-promo">Modifica Promo</button></div>
 <details class="mt"><summary><strong>Tutti i prodotti</strong></summary><div class="list">${state.products.map(p=>`<div class="row"><div class="row-main"><div class="row-name">${esc(p.name)}</div><div class="row-sub">${p.qty} in magazzino</div></div><button class="secondary" style="width:auto;padding:9px 13px;min-height:44px" data-edit="${p.id}">Modifica</button></div>`).join('')}</div></details></section>
 <section class="card"><h3>Conti</h3><div class="accounts">
 <div class="account"><span>Pezzi rimasti</span><strong>${t.pieces}</strong></div>
 <div class="account"><span>Valore rimasto</span><strong>${euro(t.costValue)}</strong></div>
 <div class="account"><span>Incassato</span><strong>${euro(state.incassato)}</strong></div>
 <div class="account"><span>Guadagnato</span><strong>${euro(state.guadagnato)}</strong></div>
 <div class="account"><span>Valore iniziale</span><strong>${euro(state.valoreIniziale)}</strong></div>
 <div class="account"><span>Speso per nuovi carichi</span><strong>${euro(state.spesoNuoviCarichi)}</strong></div>
 </div></section>
 ${installPrompt&&!window.matchMedia('(display-mode: standalone)').matches?'<section class="card"><h3>App sul telefono</h3><p class="small">Installala come le altre app: poi la apri dalla sua icona.</p><div class="actions"><button class="primary" id="install">Installa app sul telefono</button></div></section>':''}
 <section class="card"><h3>Copia di sicurezza</h3>${lastOperation()?`<p class="small">Ultima operazione: ${esc(lastOperation())}.</p>`:''}<p class="small">Salva una copia o riprendi una copia salvata prima.</p><div class="actions"><button class="secondary" id="save-copy">Salva una copia</button><button class="secondary" id="restore-copy">Riprendi una copia</button>${canUndo()?'<button class="secondary" id="undo">Annulla ultima operazione</button>':''}</div></section>
 <section class="card"><h3>Telefoni collegati</h3><p class="small" id="sync-status" ${syncStatusText?'':'hidden'}>${esc(syncStatusText)}</p><p class="small">${syncClient&&syncClient.config()?(syncClient.meta().authError?'Il collegamento è scaduto o non è più autorizzato. I dati restano su questo telefono: Domenico deve rinnovarlo.':syncClient.meta().pending?'Questo telefono è collegato. Ci sono cambiamenti da mandare: appena c’è internet partono da soli.':'Questo telefono è collegato al magazzino condiviso di Domenico e Carmela.'):'Per ora i dati restano solo su questo telefono. Il collegamento con l’altro telefono non è ancora attivo.'}</p>${expirySoon?'<p class="warning">Il collegamento scadrà tra poco: Domenico deve rinnovarlo prima che si fermi.</p>':''}${syncClient&&syncClient.meta().lastSync?`<p class="small">Ultimo aggiornamento: ${new Date(syncClient.meta().lastSync).toLocaleString('it-IT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})}.</p>`:''}<div class="actions"><button class="secondary" id="sync-config">${syncClient&&syncClient.config()?'Cambia collegamento':'Collega questo telefono'}</button>${syncClient&&syncClient.config()&&!syncClient.meta().authError?'<button class="secondary" id="sync-qr-show">Mostra QR per l’altro telefono</button>':'<button class="secondary" id="sync-qr-read">Leggi QR dall’altro telefono</button>'}<button class="secondary" id="mode-toggle">${mode==='prova'?'Torna al magazzino vero':'Usa modalità prova'}</button>${localStorage.getItem(key()+'-prima-ripristino')?'<button class="secondary" id="restore-preventive">Riprendi la copia di sicurezza</button>':''}</div></section>
 <section class="card"><h3>Ricomincia</h3><p class="small">Torna alle quantità iniziali: 45 pezzi. Vendite e carichi registrati saranno cancellati.</p><button class="danger-btn" id="reset">Ricomincia dalle quantità iniziali</button></section>`;
 bindCommon();bindSearch();
 $('#save-copy').onclick=saveCopy;$('#restore-copy').onclick=()=>$('#backup-file').click();
 const rp=$('#restore-preventive');if(rp)rp.onclick=()=>{try{const payload=JSON.parse(localStorage.getItem(key()+'-prima-ripristino')),next=payload.state||payload;const v=L.validateState(next);if(!v.ok)throw new Error(v.error);const t=L.totals(next);confirmModal('Riprendere la copia di sicurezza?',`Contiene ${t.pieces} pezzi. I dati di adesso saranno sostituiti.`,()=>{pushHistory('Prima di riprendere la copia di sicurezza');state=L.ensureCatalog(next,D.PRODUCTS);save();lastResult=`Fatto. Copia di sicurezza ripresa: ${t.pieces} pezzi.`;view={name:'home'};render();toast(lastResult)},'Sì, riprendila')}catch(e){toast('La copia di sicurezza non si legge. Non ho cambiato niente.')}};
 document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>go({name:'edit',id:b.dataset.edit}));
 $('#edit-promo').onclick=()=>{
  const root=$('#modal-root');root.innerHTML=`<div class="modal-back"><div class="modal"><h3>Modifica Promo</h3><label class="field">Quanti prodotti?</label><input class="field" id="promo-pieces" inputmode="numeric" value="${state.promoPieces||5}"><label class="field">Prezzo totale</label><input class="field" id="promo-price" inputmode="decimal" value="${moneyInput(state.promoPrice||5000)}"><div id="promo-error" class="error"></div><div class="actions"><button class="primary gold-btn" id="promo-save">Salva Promo</button><button class="secondary" id="modal-no">Annulla</button></div></div></div>`;
  $('#modal-no').onclick=()=>root.innerHTML='';
  $('#promo-save').onclick=()=>{const r=L.updatePromo(state,$('#promo-pieces').value,$('#promo-price').value);if(!r.ok){$('#promo-error').textContent=r.error;return}root.innerHTML='';commit(r.state,'Modifica Promo',`Promo aggiornata: ${r.state.promoPieces} prodotti a ${euro(r.state.promoPrice)}.`);view={name:'home'};render()};
 };
 $('#sync-config').onclick=()=>{
  const root=$('#modal-root');root.innerHTML=`<div class="modal-back"><div class="modal"><h3>Collega questo telefono</h3><p>Questo passaggio lo fa Domenico una volta sola su questo telefono. Incolla qui il codice privato: non mandarlo in chat e non metterlo in un link.</p><label class="field">Codice privato di collegamento</label><input class="field" id="sync-code" type="password" autocomplete="off" autocapitalize="none" spellcheck="false"><div id="sync-error" class="error"></div><div class="actions"><button class="primary" id="sync-save">Prova e collega</button><button class="secondary" id="modal-no">Annulla</button></div></div></div>`;
  $('#modal-no').onclick=()=>root.innerHTML='';
  $('#sync-save').onclick=async()=>{
   const input=$('#sync-code'),err=$('#sync-error'),btn=$('#sync-save');
   const parsed=window.CARMELA_SYNC.parseConnectionCode(input.value);input.value='';
   if(!parsed.ok){err.textContent=parsed.error;return}
   btn.disabled=true;btn.textContent='Sto provando il collegamento…';err.textContent='';
   try{
    const test=await syncClient.pull(parsed.config);
    if(test.status!=='ok'&&test.status!=='empty')throw new Error('Collegamento non riuscito.');
    const apply=async()=>{syncClient.configure(parsed.config,{resetConnectedAt:true});root.innerHTML='';await syncPull(true);render();toast('Telefono collegato. Da ora si aggiorna da solo.')};
    if(syncClient.config())confirmModal('Cambiare collegamento?','Questo telefono userà il nuovo codice. I dati di adesso non saranno cancellati senza chiedertelo.',apply,'Sì, cambia collegamento');
    else await apply();
   }catch(e){err.textContent=e.message||'Codice non giusto.';btn.disabled=false;btn.textContent='Prova e collega'}
  };
 };
 const qrShow=$('#sync-qr-show');if(qrShow)qrShow.onclick=()=>{
  const cfg=syncClient.config();if(!cfg)return;
  const root=$('#modal-root');root.innerHTML=`<div class="modal-back"><div class="modal center"><h3>Collega l’altro telefono</h3><p>Mostra questo QR solo di persona, con l’altro telefono vicino. Non fotografarlo e non mandarlo in chat.</p><canvas id="sync-qr" style="width:min(82vw,420px);height:auto;image-rendering:pixelated;background:#fff"></canvas><div class="actions"><button class="primary" id="modal-no">Chiudi</button></div></div></div>`;
  window.CARMELA_QR.draw($('#sync-qr'),'MAGAZZINO-CARMELA:'+cfg.token);
  $('#modal-no').onclick=()=>root.innerHTML='';
 };
 const qrRead=$('#sync-qr-read');if(qrRead)qrRead.onclick=()=>$('#qr-file').click();
 $('#reset').onclick=()=>confirmModal('Ricominciare da capo?','Le vendite e i carichi registrati saranno cancellati e tornerai a 45 pezzi.',()=>confirmModal('Sei sicura?','Questa è l’ultima conferma. Prima salvo una copia di sicurezza sul telefono.',()=>{
   localStorage.setItem(key()+'-prima-ripristino',JSON.stringify({savedAt:new Date().toISOString(),state}));
   pushHistory('Prima del ripristino totale');state=fresh();save();lastResult='Fatto. Magazzino tornato a 45 pezzi.';view={name:'home'};render();toast(lastResult);
 },'Sì, ricomincia da capo'),'Continua');
}
function saveCopy(){
 const payload={app:'Magazzino di Carmela',savedAt:new Date().toISOString(),state};
 const blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});
 const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='magazzino-carmela-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 toast('Copia salvata.');
}
async function restoreCopy(file){
 try{
  const payload=JSON.parse(await file.text()),next=payload.state||payload;
  const v=L.validateState(next);if(!v.ok)throw new Error(v.error);
  const t=L.totals(next),when=payload.savedAt?new Date(payload.savedAt).toLocaleString('it-IT'):'data non scritta';
  confirmModal('Riprendere questa copia?',`Salvata il ${when}. Contiene ${t.pieces} pezzi. I dati di adesso saranno sostituiti. Prima salvo una copia di sicurezza sul telefono.`,()=>{
   localStorage.setItem(key()+'-prima-ripristino',JSON.stringify({savedAt:new Date().toISOString(),state}));
   pushHistory('Prima di riprendere una copia');state=L.ensureCatalog(next,D.PRODUCTS);save();lastResult=`Fatto. Copia ripresa: ${t.pieces} pezzi.`;view={name:'home'};render();toast(lastResult);
  },'Sì, riprendi questa copia');
 }catch(e){toast(e.message||'Questa copia non va bene. Non ho cambiato niente.')}
}
function renderNew(){
 const code=view.code||'';
 app.innerHTML=`${header('Prodotto nuovo','Aggiungilo una volta sola')}<section class="card">
 <p class="small">La prossima volta lo riconoscerò dal codice.</p>
 <label class="field" for="new-name">Nome del prodotto</label><input class="field" id="new-name" autocomplete="off">
 <label class="field" for="new-cost">Quanto ti costa?</label><input class="field" id="new-cost" inputmode="decimal" placeholder="Esempio 6,91">
 <label class="field" for="new-sale">A quanto lo vendi?</label><input class="field" id="new-sale" inputmode="decimal" placeholder="Esempio 11,00">
 <label class="field" for="new-qty">Quanti ne hai?</label><input class="field" id="new-qty" inputmode="numeric" value="1">
 ${code?`<p class="small">Codice letto: <strong>${esc(code)}</strong></p>`:''}
 <div id="form-error" class="error"></div>
 <div class="actions"><button class="primary green-btn" id="save-new">Salva prodotto</button><button class="secondary" data-go="carica">Indietro</button></div></section>`;
 bindCommon();
 $('#save-new').onclick=()=>{
  const input={name:$('#new-name').value,cost:$('#new-cost').value,sale:$('#new-sale').value,qty:$('#new-qty').value,code};
  const saveNew=(allowZero,allowLarge)=>{const r=L.addProduct(state,{...input,allowZero,allowLarge});if(!r.ok){if(r.needsZeroConfirm)return confirmModal('Prezzo zero','È un prodotto da regalare?',()=>saveNew(true,allowLarge));if(r.needsLargeConfirm)return confirmModal('Controlla la quantità',r.error,()=>saveNew(allowZero,true));return formError(r.error)}view={name:'home'};commit(r.state,'Prodotto nuovo '+r.product.name,`Prodotto aggiunto: ${r.product.name}, ${r.product.qty} pezzi.`)};
  saveNew(false,false);
 };
}
function renderUnknown(){
 app.innerHTML=`${header('Prodotto nuovo','Questo codice non lo conosco ancora')}<section class="card center"><p>Vuoi aggiungerlo oppure collegarlo a un prodotto già presente?</p><p class="small">Codice letto: <strong>${esc(view.code)}</strong></p>
 <div class="actions"><button class="primary green-btn" id="unknown-new">Aggiungi prodotto nuovo</button><button class="secondary" id="unknown-link">Collegalo a un prodotto presente</button><button class="secondary" data-go="${view.action}">Indietro</button></div></section>`;
 bindCommon();
 $('#unknown-new').onclick=()=>go({name:'new',code:view.code});
 $('#unknown-link').onclick=()=>go({name:'link',code:view.code,action:view.action});
}
function renderLink(){
 const list=filtered(state.products);
 app.innerHTML=`${header('Collega il codice','Scegli il prodotto giusto')}<input class="search" id="search" placeholder="Cerca nome o codice" value="${esc(search)}">
 <div class="list">${list.map(p=>`<div class="row"><button class="row-main" data-link="${p.id}"><span class="row-name">${esc(p.name)}</span><span class="row-sub">${p.qty} in magazzino${p.internal?` · ${esc(p.internal)}`:''}${p.sale===0?' · Omaggio':''}</span></button></div>`).join('')}</div>`;
 bindCommon();bindSearch();
 document.querySelectorAll('[data-link]').forEach(b=>b.onclick=()=>{
  const doLink=replace=>{const r=L.linkCode(state,b.dataset.link,view.code,replace);if(!r.ok){if(r.needsReplaceConfirm)return confirmModal('Sostituire il codice?',r.error,()=>doLink(true),'Sì, sostituisci');return toast(r.error)}pushHistory('Collegamento codice');state=r.state;save();toast('Codice collegato a '+r.product.name+'.');go({name:'single',id:r.product.id,action:view.action,qty:1})};
  doLink(false);
 });
}
function renderEdit(){
 const p=product(view.id);if(!p)return go({name:'stock'});
 app.innerHTML=`${header('Modifica prodotto','Correzione, non carico né vendita')}<section class="card">
 <label class="field" for="edit-name">Nome</label><input class="field" id="edit-name" value="${esc(p.name)}">
 <label class="field" for="edit-qty">Quantità in magazzino</label><input class="field" id="edit-qty" inputmode="numeric" value="${p.qty}">
 <label class="field" for="edit-cost">Quanto ti costa?</label><input class="field" id="edit-cost" inputmode="decimal" value="${moneyInput(p.cost)}">
 <label class="field" for="edit-sale">A quanto lo vendi?</label><input class="field" id="edit-sale" inputmode="decimal" value="${moneyInput(p.sale)}" placeholder="Da decidere">
 <label class="field" for="edit-code">Codice a barre collegato</label><input class="field" id="edit-code" value="${esc(p.ean)}" placeholder="Nessun codice collegato">
 <p class="small">Cambiare quantità o prezzi qui non cambia spesa, incasso e guadagno già registrati.</p>
 <div id="form-error" class="error"></div>
 <div class="actions"><button class="primary" id="save-edit">Salva modifiche</button><button class="secondary" data-go="stock">Indietro</button><button class="danger-btn" id="remove-product">Togli questo prodotto</button></div></section>`;
 bindCommon();
 $('#save-edit').onclick=()=>{
  const input={name:$('#edit-name').value,qty:$('#edit-qty').value,cost:$('#edit-cost').value,sale:$('#edit-sale').value,code:$('#edit-code').value};
  confirmModal('Salvare le modifiche?',`${input.name}: ${input.qty} pezzi. Non sarà segnato come carico o vendita.`,()=>{
   if(remoteChangedWhileEditing){remoteChangedWhileEditing=false,photoFile=null,photoUrl='';toast('Il magazzino è cambiato dall’altro telefono: controlla i dati aggiornati e riprova.');go({name:'stock'});return}
   const doEdit=allowZero=>{const r=L.updateProduct(state,p.id,{...input,allowZero});if(!r.ok){if(r.needsZeroConfirm)return confirmModal('Prezzo zero','È un prodotto da regalare?',()=>doEdit(true));return formError(r.error)}view={name:'home'};commit(r.state,'Modifica '+r.product.name,`Modifiche salvate: ${r.product.name}, ${r.product.qty} pezzi.`)};
   doEdit(false);
  },'Sì, salva');
 };
 $('#remove-product').onclick=()=>confirmModal('Togliere questo prodotto?',`${p.name} sarà tolto dal magazzino condiviso. Potrai annullare subito dopo.`,()=>{
  const r=L.removeProduct(state,p.id);if(!r.ok)return toast(r.error);
  view={name:'home'};commit(r.state,'Tolto '+p.name,`Prodotto tolto: ${p.name}.`);
 },'Sì, toglilo');
}
function confirmModal(title,text,onYes,yesText='Sì, conferma'){
 const root=$('#modal-root');
 root.innerHTML=`<div class="modal-back"><div class="modal" role="dialog" aria-modal="true"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="actions"><button class="primary" id="modal-yes">${esc(yesText)}</button><button class="secondary" id="modal-no">No, lascia tutto così</button></div></div></div>`;
 $('#modal-no').onclick=()=>root.innerHTML='';
 $('#modal-yes').onclick=()=>{root.innerHTML='';onYes()};
}
function getBarcodeDetector(){
 if(detectorUnavailable||typeof BarcodeDetector==='undefined')return null;
 if(!barcodeDetector){try{barcodeDetector=new BarcodeDetector({formats:['ean_13','ean_8','upc_a','upc_e','code_128','qr_code']})}catch(e){detectorUnavailable=true;return null}}
 return barcodeDetector;
}
async function decodeCanvas(canvas,allowDetector=true){
 if(allowDetector){
  const detector=getBarcodeDetector();
  if(detector){try{const r=await detector.detect(canvas);if(r.length)return r[0].rawValue}catch(e){detectorUnavailable=true;barcodeDetector=null}}
 }
 if(window.ZXing&&ZXing.BrowserMultiFormatReader){
  const reader=new ZXing.BrowserMultiFormatReader();
  const r=await reader.decodeFromImageUrl(canvas.toDataURL('image/png'));
  return r.getText();
 }
 throw new Error('Lettore non disponibile');
}
function acceptableProductCode(code){
 const clean=L.normCode(code);
 return !!clean&&!String(code).startsWith('MAGAZZINO-CARMELA:')&&(!/^\d{13}$/.test(clean)||L.validEan13(clean));
}
async function handleCode(code,action,automatic=false){
 const clean=L.normCode(code);
 if(!acceptableProductCode(code)){
  const msg=$('#camera-msg');if(msg)msg.textContent='Codice non chiaro. Avvicina il telefono e aspetta.';
  if(!automatic)toast('Questo codice non si legge bene. Riprova più da vicino.');
  return false;
 }
 const p=L.findByCode(state,clean);
 stopCamera();
 if(navigator.vibrate)navigator.vibrate(60);
 if(p&&action==='venduto'&&p.qty<=0){toast(p.name+' è finito: non ce ne sono in magazzino.');go({name:'flow',action})}else if(p){toast('Prodotto riconosciuto: '+p.name);go({name:'single',id:p.id,action,qty:1})}
 else go({name:'unknown',code:clean,action});
 return true;
}
async function decodeVideoFrame(video,canvas){
 if(!stream||!video||!video.videoWidth||video.readyState<2)return null;
 const detector=getBarcodeDetector();
 if(detector){
  try{const r=await detector.detect(video);return r.length?r[0].rawValue:null}
  catch(e){detectorUnavailable=true;barcodeDetector=null}
 }
 const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
 canvas.width=Math.max(1,Math.round(video.videoWidth*scale));canvas.height=Math.max(1,Math.round(video.videoHeight*scale));
 canvas.getContext('2d',{willReadFrequently:true}).drawImage(video,0,0,canvas.width,canvas.height);
 try{return await decodeCanvas(canvas,false)}catch(e){return null}
}
async function startCamera(action){
 const video=$('#camera'),msg=$('#camera-msg');if(!video)return;
 const session=++cameraSession;
 try{
  const nextStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(session!==cameraSession||view.name!=='flow'||view.action!==action){nextStream.getTracks().forEach(t=>t.stop());return}
  stream=nextStream;video.srcObject=stream;video.classList.add('on');await video.play();
  if(session!==cameraSession)return;
  if(msg)msg.textContent='Sto cercando il codice…';
  const canvas=document.createElement('canvas');
  const useDetector=!!getBarcodeDetector();
  autoScanner=window.CARMELA_SCANNER.createAutoScanner({
   decodeFrame:()=>decodeVideoFrame(video,canvas),
   isAcceptable:acceptableProductCode,
   onRejected:()=>{const m=$('#camera-msg');if(m)m.textContent='Codice non chiaro. Avvicina il telefono e aspetta.'},
   onCode:code=>handleCode(code,action,true),
   intervalMs:useDetector?140:420
  });
  autoScanner.start();
 }catch(e){
  if(session===cameraSession&&msg)msg.textContent='La fotocamera dentro l’app non è partita. Tocca “Usa la fotocamera del telefono” oppure scegli dall’elenco.';
 }
}
function bindCamera(action){
 startCamera(action);
 const shoot=$('#shoot'),msg=$('#camera-msg');
 shoot.onclick=async()=>{
  const video=$('#camera');
  if(!stream||!video.videoWidth){stopCamera();$('#camera-file').dataset.action=action;$('#camera-file').click();return}
  if(autoScanner){autoScanner.stop();autoScanner=null}
  shoot.disabled=true;shoot.textContent='Sto leggendo il codice…';
  try{
   const canvas=document.createElement('canvas');const scale=Math.min(1,1600/Math.max(video.videoWidth,video.videoHeight));
   canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
   canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
   const handled=await handleCode(await decodeCanvas(canvas),action,false);
   if(!handled)throw new Error('Codice non chiaro');
  }catch(e){
   msg.textContent='Codice non letto. Avvicina il telefono al codice e aspetta, oppure scegli dall’elenco.';
   shoot.disabled=false;shoot.textContent='📷 Scatta la foto';
   if(stream&&view.name==='flow'&&view.action===action){
    const canvas=document.createElement('canvas');const useDetector=!!getBarcodeDetector();
    autoScanner=window.CARMELA_SCANNER.createAutoScanner({decodeFrame:()=>decodeVideoFrame(video,canvas),isAcceptable:acceptableProductCode,onRejected:()=>{const m=$('#camera-msg');if(m)m.textContent='Codice non chiaro. Avvicina il telefono e aspetta.'},onCode:code=>handleCode(code,action,true),intervalMs:useDetector?140:420});
    autoScanner.start();
   }
  }
 };
 $('#phone-camera').onclick=()=>{stopCamera();$('#camera-file').dataset.action=action;$('#camera-file').click()};
}
$('#camera-file').addEventListener('change',async e=>{
 const file=e.target.files[0],action=e.target.dataset.action||'carica';e.target.value='';if(!file)return;
 try{
  const img=new Image();img.src=URL.createObjectURL(file);await img.decode();
  const canvas=document.createElement('canvas');const scale=Math.min(1,1800/Math.max(img.width,img.height));
  canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(img.src);
  await handleCode(await decodeCanvas(canvas),action);
 }catch(err){toast('Codice non letto. Riprova più da vicino oppure scegli dall’elenco.')}
});

function setPhoto(file,kind){
 if(!file)return;
 if(!String(file.type||'').startsWith('image/')){toast('Scegli una foto.');return}
 if(file.size>25*1024*1024){toast('Questa foto è troppo grande.');return}
 clearPhoto();photoFile=file;photoUrl=URL.createObjectURL(file);
 view={name:'photo',kind:kind==='fattura'?'fattura':'prodotti'};render();
}
$('#photo-camera-file').addEventListener('change',e=>{const f=e.target.files[0],k=e.target.dataset.kind;e.target.value='';setPhoto(f,k)});
$('#photo-file').addEventListener('change',e=>{const f=e.target.files[0],k=e.target.dataset.kind;e.target.value='';setPhoto(f,k)});
$('#backup-file').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(f)restoreCopy(f)});
$('#qr-file').addEventListener('change',async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  const img=new Image();img.src=URL.createObjectURL(file);await img.decode();
  const canvas=document.createElement('canvas');const scale=Math.min(1,1800/Math.max(img.width,img.height));
  canvas.width=Math.round(img.width*scale);canvas.height=Math.round(img.height*scale);
  canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);URL.revokeObjectURL(img.src);
  const text=await decodeCanvas(canvas);
  if(!text.startsWith('MAGAZZINO-CARMELA:'))throw new Error('QR non giusto.');
  const parsed=window.CARMELA_SYNC.parseConnectionCode(text.slice('MAGAZZINO-CARMELA:'.length));
  if(!parsed.ok)throw new Error(parsed.error);
  const test=await syncClient.pull(parsed.config);
  if(test.status!=='ok'&&test.status!=='empty')throw new Error('Collegamento non riuscito.');
  syncClient.configure(parsed.config);await syncPull(true);render();toast('Telefono collegato. Da ora si aggiorna da solo.');
 }catch(err){toast(err.message||'QR non letto. Riprova più da vicino.')}
});
function bindSearch(onUpdate){const s=$('#search');if(!s)return;s.oninput=()=>{search=s.value;if(onUpdate){onUpdate();return}const pos=s.selectionStart;render();const n=$('#search');if(n){n.focus();n.setSelectionRange(pos,pos)}}}
function bindCommon(){
 document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>{
  const d=b.dataset.go;lastResult='';
  if(d==='home')go({name:'home'});
  else if(d==='carica')go({name:'carica'});
  else if(d==='venduto')go({name:'flow',action:d});
  else if(d==='stock')go({name:'stock'});
  else if(d==='promo'){go({name:'promo'})}
  else if(d==='multi'){go({name:'multi'})}
  else if(d==='new')go({name:'new'});
 });
 bindSingleRows();
 const u=$('#undo');if(u)u.onclick=undo;
 const ins=$('#install');if(ins)ins.onclick=async()=>{if(!installPrompt)return;const promptEvent=installPrompt;installPrompt=null;window.__magazzinoInstallPrompt=null;try{await promptEvent.prompt();await promptEvent.userChoice}catch(e){}render()};
 const mt=$('#mode-toggle');if(mt)mt.onclick=()=>{mode=mode==='prova'?'condiviso':'prova';localStorage.setItem('magazzino-carmela-mode',mode);state=load();lastResult=mode==='prova'?'Modalità prova attiva: il magazzino vero non cambia.':'Sei tornata al magazzino vero.';render()};
}
window.addEventListener('magazzino-install-ready',()=>{installPrompt=window.__magazzinoInstallPrompt;if(['home','stock'].includes(view.name))render()});
window.addEventListener('magazzino-installed',()=>{installPrompt=null;lastResult='App installata sul telefono.';if(['home','stock'].includes(view.name))render()});
window.addEventListener('storage',e=>{if(e.key===key()){state=load();if(view.name==='flow')updateFlowList();else if(['home','stock'].includes(view.name))render()}});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopCamera();return}
 state=load();
 if(view.name==='flow'){updateFlowList();if(!stream)bindCamera(view.action)}
 else if(['home','stock','review'].includes(view.name))render();
 syncTick();
});
window.addEventListener('online',()=>runSync(syncClient&&syncClient.meta().pending?'push':'pull',false,true));
window.addEventListener('offline',()=>{if(syncClient&&syncClient.meta().pending)setSyncStatus('Cambiamenti da mandare: ci penso io appena torna internet.')});
window.addEventListener('focus',syncTick);
window.addEventListener('pageshow',syncTick);
setInterval(syncTick,4000);
if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().catch(()=>{});
if(localStateCorrupt&&syncClient&&syncClient.config()&&mode!=='prova')syncClient.setMeta({...syncClient.meta(),sha:null,pending:false,conflict:false});
if(syncClient&&syncClient.config()&&!syncClient.meta().connectedAt)syncClient.setMeta({...syncClient.meta(),connectedAt:new Date().toISOString()});
if('serviceWorker' in navigator){
 const hadController=!!navigator.serviceWorker.controller;
 let updateReloadPending=false,updateReloadTimer=null;
 const updateReloadSafe=()=>['home','stock'].includes(view.name)&&!busy&&!stream&&!autoScanner&&!document.querySelector('#modal-root .modal-back')&&!['INPUT','TEXTAREA','SELECT'].includes(document.activeElement&&document.activeElement.tagName);
 const reloadForUpdate=()=>{
  if(!updateReloadPending)return;
  if(sessionStorage.getItem('magazzino-carmela-update-reloaded-v14')){updateReloadPending=false;return}
  if(!updateReloadSafe()){clearTimeout(updateReloadTimer);updateReloadTimer=setTimeout(reloadForUpdate,1000);return}
  sessionStorage.setItem('magazzino-carmela-update-reloaded-v14','1');
  window.location.reload();
 };
 navigator.serviceWorker.addEventListener('controllerchange',()=>{
  if(!hadController)return;
  updateReloadPending=true;
  toast('Aggiornamento in corso…');
  setTimeout(reloadForUpdate,250);
 });
 window.addEventListener('load',async()=>{
  try{
   const reg=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});
   const activateWaiting=()=>{if(reg.waiting)reg.waiting.postMessage({type:'SKIP_WAITING'})};
   const checkUpdate=()=>reg.update().then(activateWaiting).catch(()=>{});
   activateWaiting();checkUpdate();
   setInterval(checkUpdate,5*60*1000);
   document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkUpdate()});
   window.addEventListener('focus',checkUpdate);
   window.addEventListener('pageshow',checkUpdate);
   window.addEventListener('online',checkUpdate);
   reg.addEventListener('updatefound',()=>{
    const worker=reg.installing;if(!worker)return;
    worker.addEventListener('statechange',()=>{
     if(worker.state==='installed'&&navigator.serviceWorker.controller)worker.postMessage({type:'SKIP_WAITING'});
    });
   });
  }catch(e){}
 });
}

(function openHashLoad(){
 const m=location.hash.match(/carico=([A-Za-z0-9._-]+)/);
 if(m){
  const r=L.parseLoadPayload(m[1],state);
  history.replaceState(null,'',location.pathname+location.search);
  if(r.ok)view={name:'review',kind:r.kind,rows:r.rows.map(x=>({...x})),dubbi:r.dubbi};
  else{view={name:'carica'};setTimeout(()=>toast(r.error),300)}
 }
})();
render();syncPull(false);
})();
