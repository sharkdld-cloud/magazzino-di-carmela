const CACHE='magazzino-di-carmela-v12-20261226';
const ASSETS=['./','index.html','styles.css?v=12','data.js?v=12','logic.js?v=12','zxing.min.js?v=12','sync.js?v=12','qr.js?v=12','scanner.js?v=12','app.js?v=12','manifest.webmanifest','icons/icon-192.png?v=12','icons/icon-512.png?v=12','icons/icon-maskable-512.png?v=12'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>Promise.all(ASSETS.map(async asset=>{
  const response=await fetch(asset,{cache:'no-store'});
  if(!response.ok)throw new Error('Asset non disponibile: '+asset);
  await cache.put(asset,response);
 }))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys()
  .then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k))))
  .then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
 if(event.data&&event.data.type==='SKIP_WAITING')self.skipWaiting();
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const u=new URL(event.request.url);
 if(u.origin!==self.location.origin)return;
 const fresh=event.request.mode==='navigate'||/\.(?:html|css|js|webmanifest)$/.test(u.pathname);
 event.respondWith(fetch(event.request,fresh?{cache:'no-store'}:undefined).then(res=>{
  if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(event.request,copy))}return res;
 }).catch(async()=>{
  const cached=await caches.match(event.request,{ignoreSearch:true});
  if(cached)return cached;
  if(event.request.mode==='navigate')return (await caches.match('index.html'))||Response.error();
  return Response.error();
 }));
});
