(function(root){
const b64encode=s=>btoa(unescape(encodeURIComponent(s)));
const b64decode=s=>decodeURIComponent(escape(atob(String(s).replace(/\n/g,''))));
const TARGET={owner:'sharkdld-cloud',repo:'magazzino-di-carmela-dati',path:'magazzino.json'};
function parseConnectionCode(raw){
 const token=String(raw||'').trim();
 if(!token)return{ok:false,error:'Incolla il codice di collegamento.'};
 if(/^ghp_/i.test(token))return{ok:false,error:'Questo codice è troppo ampio. Serve quello limitato solo al magazzino di Carmela.'};
 if(!/^github_pat_[A-Za-z0-9_]+$/.test(token))return{ok:false,error:'Codice non giusto. Controlla di averlo copiato tutto.'};
 return{ok:true,config:{...TARGET,token}};
}
function createClient(opts){
 const fetchFn=opts.fetch,storage=opts.storage,validate=opts.validate;
 const cfgKey='magazzino-carmela-sync-config',metaKey='magazzino-carmela-sync-meta';
 const config=()=>{try{const c=JSON.parse(storage.getItem(cfgKey));return c&&c.owner===TARGET.owner&&c.repo===TARGET.repo&&/^github_pat_/.test(c.token||'')?{...TARGET,token:c.token}:null}catch(e){return null}};
 const meta=()=>{try{return JSON.parse(storage.getItem(metaKey))||{}}catch(e){return{}}};
 const setMeta=m=>storage.setItem(metaKey,JSON.stringify(m));
 function headers(c){return{Accept:'application/vnd.github+json',Authorization:'Bearer '+c.token,'X-GitHub-Api-Version':'2022-11-28'}}
 async function fetchWithTimeout(url,opts,ms){
  if(typeof AbortController==='undefined')return fetchFn(url,opts);
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),ms);
  try{return await fetchFn(url,{...opts,signal:controller.signal})}finally{clearTimeout(timer)}
 }
 function httpError(status,action){
  const e=new Error(status===401||status===403?'Collegamento scaduto o non autorizzato. Domenico deve rinnovarlo: i dati restano sul telefono.':action+' non riuscito ('+status+'). I dati restano sul telefono.');
  e.status=status;e.auth=status===401||status===403;return e;
 }
 async function pull(cfg){
  const c=cfg||config();if(!c)return{status:'not-configured'};
  const url=`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${c.path||TARGET.path}`;
  const r=await fetchWithTimeout(url,{headers:headers(c),cache:'no-store'},8000);
  if(r.status===404)return{status:'empty'};
  if(!r.ok)throw httpError(r.status,'Collegamento');
  const j=await r.json(),state=JSON.parse(b64decode(j.content));
  if(validate&&!validate(state).ok)throw new Error('Dati collegati non validi. Non ho cambiato niente.');
  // Non segnare qui il nuovo sha come visto: l'app deve prima applicare davvero lo stato ricevuto.
  return{status:'ok',state,sha:j.sha};
 }
 async function push(state,cfg){
  const c=cfg||config();if(!c)return{status:'not-configured'};
  if(validate&&!validate(state).ok)throw new Error('Dati non validi: non li mando all’altro telefono.');
  const m=meta(),url=`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${c.path||TARGET.path}`;
  const body={message:'Aggiorna Magazzino di Carmela',content:b64encode(JSON.stringify(state,null,2))};
  if(m.sha)body.sha=m.sha;
  const r=await fetchWithTimeout(url,{method:'PUT',headers:{...headers(c),'Content-Type':'application/json'},body:JSON.stringify(body)},12000);
  if(r.status===409||r.status===422){setMeta({...m,pending:true,conflict:true,authError:false});return{status:'conflict'}}
  if(!r.ok)throw httpError(r.status,'Salvataggio collegato');
  const j=await r.json();setMeta({...meta(),sha:j.content.sha,pending:false,conflict:false,authError:false,lastSync:new Date().toISOString()});
  return{status:'ok',sha:j.content.sha};
 }
 return{config,meta,setMeta,pull,push,
  configure(c,opts={}){storage.setItem(cfgKey,JSON.stringify({owner:TARGET.owner,repo:TARGET.repo,path:TARGET.path,token:c.token}));if(opts.resetConnectedAt||!meta().connectedAt)setMeta({...meta(),connectedAt:new Date().toISOString()})},
  clear(){storage.removeItem(cfgKey);storage.removeItem(metaKey)},
  markPending(){setMeta({...meta(),pending:true})},
  markAuthError(){setMeta({...meta(),pending:true,authError:true})}
 };
}
const api={createClient,b64encode,b64decode,parseConnectionCode,TARGET};
root.CARMELA_SYNC=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
