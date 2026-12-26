(function(root){
const b64encode=s=>btoa(unescape(encodeURIComponent(s)));
const b64decode=s=>decodeURIComponent(escape(atob(String(s).replace(/\n/g,''))));
function createClient(opts){
 const fetchFn=opts.fetch,storage=opts.storage,validate=opts.validate;
 const cfgKey='magazzino-carmela-sync-config',metaKey='magazzino-carmela-sync-meta';
 const config=()=>{try{return JSON.parse(storage.getItem(cfgKey))}catch(e){return null}};
 const meta=()=>{try{return JSON.parse(storage.getItem(metaKey))||{}}catch(e){return{}}};
 const setMeta=m=>storage.setItem(metaKey,JSON.stringify(m));
 function headers(c){return{Accept:'application/vnd.github+json',Authorization:'Bearer '+c.token,'X-GitHub-Api-Version':'2022-11-28'}}
 async function pull(){
  const c=config();if(!c)return{status:'not-configured'};
  const url=`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${c.path||'magazzino.json'}`;
  const r=await fetchFn(url,{headers:headers(c),cache:'no-store'});
  if(r.status===404)return{status:'empty'};
  if(!r.ok)throw new Error('Collegamento non riuscito ('+r.status+').');
  const j=await r.json(),state=JSON.parse(b64decode(j.content));
  if(validate&&!validate(state).ok)throw new Error('Dati collegati non validi.');
  if(!meta().pending)setMeta({sha:j.sha,pending:false,conflict:false,lastSync:new Date().toISOString()});
  return{status:'ok',state,sha:j.sha};
 }
 async function push(state){
  const c=config();if(!c)return{status:'not-configured'};
  const m=meta(),url=`https://api.github.com/repos/${c.owner}/${c.repo}/contents/${c.path||'magazzino.json'}`;
  const body={message:'Aggiorna Magazzino di Carmela',content:b64encode(JSON.stringify(state,null,2))};
  if(m.sha)body.sha=m.sha;
  const r=await fetchFn(url,{method:'PUT',headers:{...headers(c),'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(r.status===409||r.status===422){setMeta({...m,pending:true,conflict:true});return{status:'conflict'}}
  if(!r.ok)throw new Error('Salvataggio collegato non riuscito ('+r.status+').');
  const j=await r.json();setMeta({sha:j.content.sha,pending:false,conflict:false,lastSync:new Date().toISOString()});
  return{status:'ok',sha:j.content.sha};
 }
 return{config,meta,setMeta,pull,push,
  configure(c){storage.setItem(cfgKey,JSON.stringify(c))},
  markPending(){setMeta({...meta(),pending:true})}
 };
}
const api={createClient,b64encode,b64decode};
root.CARMELA_SYNC=api;if(typeof module!=='undefined')module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
