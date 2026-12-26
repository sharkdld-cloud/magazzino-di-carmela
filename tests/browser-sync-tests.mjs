import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const require=createRequire(import.meta.url);
const D=require('../data.js'),L=require('../logic.js');
const root=path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const chromeCandidates=[process.env.CHROME_BIN,path.join(os.homedir(),'.cache/ms-playwright/chromium-1260/chrome-linux64/chrome'),'/opt/meta-chromium/chrome'].filter(Boolean);
const chromeBin=chromeCandidates.find(p=>fs.existsSync(p));
let checks=0;const ok=(v,m)=>{assert.ok(v,m);checks++};const eq=(a,b,m)=>{assert.equal(a,b,m);checks++};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// Stato remoto simulato: Domenico a 47. Carmela locale a 45 ma con meta.sha già uguale al remoto.
let remote=L.applyLoad(L.clone(D.INITIAL),'gel-bagno',2).state;
let remoteSha='sha-47',shaCounter=47;
const pieces=s=>L.totals(s).pieces;
eq(pieces(remote),47,'remoto iniziale 47');

const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webmanifest':'application/manifest+json','.png':'image/png','.json':'application/json'};
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/__api'){
  if(req.method==='GET'){
   res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});
   return res.end(JSON.stringify({content:Buffer.from(JSON.stringify(remote)).toString('base64'),sha:remoteSha}));
  }
  if(req.method==='PUT'){
   let body='';req.on('data',c=>body+=c);req.on('end',()=>{
    const parsed=JSON.parse(body);
    if(parsed.sha!==remoteSha){res.writeHead(409,{'Content-Type':'application/json'});return res.end('{}')}
    remote=JSON.parse(Buffer.from(parsed.content,'base64').toString('utf8'));
    remoteSha='sha-'+(++shaCounter);
    res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({content:{sha:remoteSha}}));
   });return;
  }
 }
 if(url.pathname==='/__state'){res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify({state:remote,sha:remoteSha,pieces:pieces(remote)}))}
 const rel=url.pathname==='/'?'index.html':decodeURIComponent(url.pathname.slice(1));
 const file=path.join(root,rel);
 if(!file.startsWith(root)||!fs.existsSync(file)||fs.statSync(file).isDirectory()){res.writeHead(404);return res.end('not found')}
 res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
 fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base=`http://127.0.0.1:${server.address().port}/`;

const profile=fs.mkdtempSync(path.join(os.tmpdir(),'carmela-chrome-'));
const chrome=spawn(chromeBin,['--headless=new','--disable-gpu','--no-sandbox','--remote-debugging-port=0',`--user-data-dir=${profile}`,'--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','about:blank'],{stdio:['ignore','ignore','pipe']});
let wsUrl='';
await new Promise((resolve,reject)=>{
 const timer=setTimeout(()=>reject(new Error('Chrome CDP non avviato')),10000);
 chrome.stderr.on('data',d=>{const m=String(d).match(/DevTools listening on (ws:\/\/\S+)/);if(m){wsUrl=m[1];clearTimeout(timer);resolve()}});
 chrome.on('exit',c=>reject(new Error('Chrome uscito '+c)));
});
const ws=new WebSocket(wsUrl);
await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
let nextId=1;const pending=new Map();
ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(JSON.stringify(m.error))):p.resolve(m.result)}};
const cdp=(method,params={},sessionId)=>new Promise((resolve,reject)=>{const id=nextId++;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}))});

async function makePage(seedState,seedMeta){
 const {browserContextId}=await cdp('Target.createBrowserContext');
 const {targetId}=await cdp('Target.createTarget',{url:'about:blank',browserContextId});
 const {sessionId}=await cdp('Target.attachToTarget',{targetId,flatten:true});
 await cdp('Page.enable',{},sessionId);await cdp('Runtime.enable',{},sessionId);
 await cdp('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true},sessionId);
 const seed=`
  sessionStorage.setItem('loads',String(Number(sessionStorage.getItem('loads')||0)+1));
  localStorage.setItem('magazzino-carmela-mode','condiviso');
  localStorage.setItem('magazzino-carmela-condiviso-v1',${JSON.stringify(JSON.stringify(seedState))});
  localStorage.setItem('magazzino-carmela-sync-config',JSON.stringify({owner:'sharkdld-cloud',repo:'magazzino-di-carmela-dati',path:'magazzino.json',token:'github_pat_CODICE_DI_PROVA'}));
  localStorage.setItem('magazzino-carmela-sync-meta',${JSON.stringify(JSON.stringify(seedMeta))});
  const __origFetch=window.fetch.bind(window);window.__offline=false;
  window.fetch=async(url,opts={})=>{
   if(String(url).includes('api.github.com')){
    if(window.__offline)throw new TypeError('offline simulato');
    return __origFetch('/__api',opts);
   }
   return __origFetch(url,opts);
  };`;
 await cdp('Page.addScriptToEvaluateOnNewDocument',{source:seed},sessionId);
 await cdp('Page.navigate',{url:base},sessionId);
 const evaluate=async expression=>{
  const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true},sessionId);
  if(r.exceptionDetails)throw new Error(r.exceptionDetails.text+' '+JSON.stringify(r.exceptionDetails.exception||{}));
  return r.result.value;
 };
 const waitFor=async(expression,label,timeout=12000)=>{
  const start=Date.now();
  while(Date.now()-start<timeout){if(await evaluate(expression))return;await sleep(150)}
  throw new Error('Timeout: '+label+' | DOM='+(await evaluate('document.body.innerText.slice(0,500)')));
 };
 await waitFor(`document.querySelector('#app')&&document.querySelector('#app').innerText.includes('pezzi in magazzino')`,'home caricata');
 return{evaluate,waitFor,sessionId,browserContextId};
}
const statePiecesExpr=`(()=>{const s=JSON.parse(localStorage.getItem('magazzino-carmela-condiviso-v1'));return s.products.reduce((a,p)=>a+p.qty,0)})()`;
const metaExpr=`JSON.parse(localStorage.getItem('magazzino-carmela-sync-meta')||'{}')`;
async function sale(page,productId){
 await page.evaluate(`document.querySelector('[data-go="venduto"]').click()`);
 await page.waitFor(`!!document.querySelector('[data-single="${productId}"]')`,'elenco vendita');
 await page.evaluate(`document.querySelector('[data-single="${productId}"]').click()`);
 await page.waitFor(`!!document.querySelector('#confirm-single')`,'conferma vendita');
 await page.evaluate(`document.querySelector('#confirm-single').click()`);
 await page.waitFor(`document.body.innerText.includes('Vendita segnata')`,'vendita segnata');
 await sleep(800); // tap-lock anti doppio tocco
}

try{
 const a=await makePage(L.clone(remote),{sha:remoteSha,pending:false,conflict:false,authError:false,connectedAt:new Date().toISOString()});
 const b=await makePage(L.clone(D.INITIAL),{sha:remoteSha,pending:false,conflict:false,authError:false,connectedAt:new Date().toISOString()});

 // 1) Meta avvelenata: B locale 45, meta.sha = sha remoto 47 => passa a 47 da sola, senza ricaricare.
 await b.waitFor(`${statePiecesExpr}===47`,'B meta avvelenata applica remoto 47');
 eq(await b.evaluate(statePiecesExpr),47,'B 45→47 con sha uguale');
 ok((await b.evaluate(`document.querySelector('#app').innerText`)).includes('47 pezzi in magazzino'),'B home mostra 47');
 eq(await b.evaluate(`Number(sessionStorage.getItem('loads'))`),1,'B nessuna ricarica');
 eq((await b.evaluate(metaExpr)).sha,remoteSha,'B meta coerente dopo applicazione');

 // 2) Contenuto uguale: nessun render/mutazione DOM in un ciclo completo di pull.
 await b.evaluate(`window.__mutations=0;window.__observer=new MutationObserver(ms=>window.__mutations+=ms.length);window.__observer.observe(document.querySelector('#app'),{childList:true,subtree:true,characterData:true,attributes:true})`);
 await sleep(4700);
 eq(await b.evaluate(`window.__mutations`),0,'contenuto uguale: nessun render/loop');
 await b.evaluate(`window.__observer.disconnect()`);

 // Regressione mobile/scanner: home senza overflow, 4 tasti, scanner compatto.
 eq(await b.evaluate(`document.documentElement.scrollWidth<=390`),true,'mobile nessun overflow laterale');
 eq(await b.evaluate(`document.querySelectorAll('.home-btn').length`),4,'mobile home 4 tasti');
 await b.evaluate(`document.querySelector('[data-go="carica"]').click()`);
 await b.waitFor(`!!document.querySelector('.camera-view')`,'scanner visibile');
 const cam=await b.evaluate(`(()=>{const r=document.querySelector('.camera-view').getBoundingClientRect();return{width:r.width,height:r.height,text:document.body.innerText}})()`);
 ok(cam.width<=350&&cam.height<=220,'scanner compatto mobile');
 ok(cam.text.includes('Inquadra il codice')&&cam.text.includes('Lo riconosco da solo'),'scanner testo automatico');
 await b.evaluate(`document.querySelector('[data-go="home"]').click()`);
 await b.waitFor(`document.body.innerText.includes('47 pezzi in magazzino')`,'ritorno home dopo scanner');

 // 3) Vendita B -> A vede; Annulla B -> A torna indietro.
 await sale(b,'gel-bagno');
 eq(pieces(remote),46,'vendita B arrivata al remoto');
 await a.waitFor(`${statePiecesExpr}===46`,'A vede vendita B');
 ok((await a.evaluate(`document.querySelector('#app').innerText`)).includes('46 pezzi in magazzino'),'A home 46');
 await b.evaluate(`document.querySelector('#undo').click()`);
 await b.waitFor(`${statePiecesExpr}===47`,'B annulla vendita');
 await a.waitFor(`${statePiecesExpr}===47`,'A vede annullamento B');
 eq(pieces(remote),47,'remoto tornato 47 dopo annulla');

 // 4) Offline/online: B vende offline, pending resta, al ritorno parte da solo.
 await b.evaluate(`window.__offline=true;window.dispatchEvent(new Event('offline'))`);
 await sale(b,'gel-bagno');
 eq(await b.evaluate(statePiecesExpr),46,'B offline locale 46');
 eq((await b.evaluate(metaExpr)).pending,true,'B offline pending');
 eq(pieces(remote),47,'remoto non cambia offline');
 await b.evaluate(`window.__offline=false;window.dispatchEvent(new Event('online'))`);
 await a.waitFor(`${statePiecesExpr}===46`,'A vede invio al ritorno online');
 eq((await b.evaluate(metaExpr)).pending,false,'B pending svuotato online');
 await b.evaluate(`document.querySelector('#undo').click()`);
 await a.waitFor(`${statePiecesExpr}===47`,'A vede annullamento dopo offline');

 // 5) Pending locale + remoto cambiato: conflitto esplicito, nessuna sovrascrittura silenziosa.
 await b.evaluate(`window.__offline=true;window.dispatchEvent(new Event('offline'))`);
 await sale(b,'lavapavimenti'); // B locale: lavapavimenti -1, totale 46, pending
 eq((await b.evaluate(metaExpr)).pending,true,'B conflitto pending locale');
 await sale(a,'gel-bagno'); // A remoto: gel -1, totale 46, sha nuovo
 eq(pieces(remote),46,'A ha cambiato remoto durante pending B');
 const remoteBeforeConflict=JSON.stringify(remote);
 await b.evaluate(`window.__offline=false;window.dispatchEvent(new Event('online'))`);
 await b.waitFor(`document.body.innerText.includes('Magazzino cambiato su due telefoni')`,'B vede scelta conflitto');
 eq(JSON.stringify(remote),remoteBeforeConflict,'conflitto: remoto non sovrascritto');
 eq(await b.evaluate(`JSON.parse(localStorage.getItem('magazzino-carmela-condiviso-v1')).products.find(p=>p.id==='lavapavimenti').qty`),1,'conflitto: locale B non sovrascritto');
 await b.evaluate(`document.querySelector('#modal-no').click()`); // Prendi quelli dell'altro telefono
 await b.waitFor(`${statePiecesExpr}===46 && JSON.parse(localStorage.getItem('magazzino-carmela-condiviso-v1')).products.find(p=>p.id==='gel-bagno').qty===5`,'B applica scelta altro telefono');
 eq((await b.evaluate(metaExpr)).pending,false,'conflitto risolto senza pending');

 console.log(`TEST BROWSER SYNC SUPERATI: ${checks} controlli, meta avvelenata 45→47, uguale senza render, vendita/annulla, offline/online, conflitto pending`);
}finally{
 try{ws.close()}catch(e){}
 chrome.kill('SIGTERM');
 await sleep(300);
 server.close();
 fs.rmSync(profile,{recursive:true,force:true});
}
