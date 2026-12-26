const CACHE='magazzino-di-carmela-v10-20261226';
const ASSETS=['./','index.html','styles.css','data.js','logic.js','zxing.min.js','sync.js','qr.js','scanner.js','app.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png'];
self.addEventListener('install',event=>{event.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;const u=new URL(event.request.url);if(u.origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).then(res=>{
  if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(event.request,copy))}return res;
 }).catch(()=>caches.match(event.request).then(r=>r||(event.request.mode==='navigate'?caches.match('index.html'):Response.error()))));
});
