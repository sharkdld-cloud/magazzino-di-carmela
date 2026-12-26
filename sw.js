const CACHE='magazzino-di-carmela-v13-20261226';
const ASSETS=['./','index.html','styles.css?v=13','data.js?v=13','logic.js?v=13','zxing.min.js?v=13','sync.js?v=13','qr.js?v=13','scanner.js?v=13','app.js?v=13','manifest.webmanifest','icons/icon-192.png?v=13','icons/icon-512.png?v=13','icons/icon-maskable-512.png?v=13'];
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
