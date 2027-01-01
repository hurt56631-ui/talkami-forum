// Only installation assets are cached. SSR, API, authenticated media and
// learning content always follow the network, including on shared devices.
const CACHE='talkami-pwa-v1';
const ASSETS=['/offline.html','/manifest.webmanifest','/icons/icon-192.png','/icons/icon-512.png'];
const PATHS=new Set(ASSETS);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.location.origin),{credentials:'omit',cache:'reload'})));
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys()){
  if((key.startsWith('talkami-forum-learning-')||key.startsWith('talkami-pwa-'))&&key!==CACHE)await caches.delete(key);
 }
 await self.clients.claim();
})()));
self.addEventListener('message',event=>{
 if(event.data?.type==='TALKAMI_ACTIVATE_UPDATE')event.waitUntil(self.skipWaiting());
});
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(u.pathname==='/talkami-portal-config.js')return;
 if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('range'))return;
 if(PATHS.has(u.pathname)&&!u.search){
  event.respondWith(caches.open(CACHE).then(cache=>cache.match(u.href)).then(hit=>hit||fetch(r)));
  return;
 }
 // Navigation only. Never cache any network response or replace API/data errors.
 if(r.mode==='navigate'&&!/^\/(?:api|dashboard|res|assets)(?:\/|$)/.test(u.pathname)){
  event.respondWith(fetch(r).catch(async()=>await (await caches.open(CACHE)).match('/offline.html')||Response.error()));
 }
});
