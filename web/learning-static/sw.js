const CACHE='talkami-forum-learning-v3';
const ASSETS=['./learning-app.html','./libretts.js','./shuotts-worker.js','./patterns-v2.js','./patterns-v2.css','./learning/patterns/catalog.json','./app-v7.js?v=20261230-books','./practical-sync-v1.js','./app-v7.css','./study.js','./study.css','./scene-practice.js','./scene-practice.css','./tutor.js','./tutor-chat.js','./tutor.css','./vendor/markdown-it.js','./phrase-data-v3.js','./grammar-v10.js','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png','./word-learning.html','./learning-ui/word-app.js','./learning-ui/word-app.js?v=20261224-libretts','./learning-ui/word-app.css','./learning/words/catalog.json?v=20261220-1','./learning/words/hsk30_reviewed_words_v2.json?v=20261216-2','./learning/words/hsk30_reviewed_examples_v1.json?v=20261216-2'];
const INDEX=new URL('./learning-app.html',self.registration.scope).href;
const PATHS=new Set(ASSETS.map(p=>new URL(p,self.registration.scope).pathname));
const ROOT=new URL('./',self.registration.scope).pathname;
self.addEventListener('install',event=>{self.skipWaiting();event.waitUntil((async()=>{const c=await caches.open(CACHE);await Promise.allSettled(ASSETS.map(p=>c.add(new Request(new URL(p,self.registration.scope),{cache:'reload'}))))} )())});
self.addEventListener('activate',event=>{event.waitUntil((async()=>{const next=await caches.open(CACHE);for(const k of await caches.keys())if(k.startsWith('talkami-forum-learning-')&&k!==CACHE){const old=await caches.open(k);for(const req of await old.keys()){const p=new URL(req.url).pathname;if(/^\/(?:audio\/|learning\/words\/)/.test(p)&&!await next.match(req)){const hit=await old.match(req);if(hit)await next.put(req,hit).catch(()=>{})}}await caches.delete(k)}await self.clients.claim()})())});
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(u.pathname==='/talkami-portal-config.js')return;
 if(r.method!=='GET'||u.origin!==self.location.origin||r.headers.has('range'))return;
 if(r.mode==='navigate'&&u.pathname===ROOT){
   event.respondWith(fetch(r).catch(async()=>{const c=await caches.open(CACHE);return (await c.match(INDEX))||new Response('Offline content unavailable',{status:503})}));
   return;
 }
 const nav=r.mode==='navigate'&&(u.pathname===new URL(INDEX).pathname);
 const learning=/^\/learning\/practice\/01\/01\.0[1-3]\.json$/.test(u.pathname)||/^\/learning\/(?:(?:words\/.*\.json|grammar\/markdown-(?:my-)?hsk-(?:[1-6]|7-9)\.json)|hanzi\/hanzi-writer\.min\.js)$/.test(u.pathname)||/^\/audio\/pinyin(?:-spelling)?\/(?:[\w%./-]+)\.(?:mp3|wav|json)$/i.test(u.pathname)||/^\/audio\/strokes\/[^/]+\.mp3$/i.test(u.pathname)||u.pathname==='/vendor/jszip-3.10.1.min.js';
 if(!nav&&!PATHS.has(u.pathname)&&!learning)return;
 if(u.pathname===ROOT)return;
 event.respondWith((async()=>{const c=await caches.open(CACHE),key=nav?INDEX:((u.pathname==='/app-v7.js'||u.pathname==='/learning-ui/word-app.js'||/^\/learning\/words\/.*\.json$/.test(u.pathname))&&u.searchParams.has('v')?u.href:new URL(u.pathname,u.origin).href);
  const savedText=async()=>{const exact=await c.match(key);if(exact)return exact;
   if(u.pathname==='/learning/words/hsk3_3_0.json'&&u.searchParams.get('v')==='20261213-4'){const previous=new URL(u.href);for(const v of ['20261213-3','20261213-2']){previous.searchParams.set('v',v);const saved=await c.match(previous.href);if(saved)return saved}}
   if(u.pathname==='/learning/words/hsk4_3_0.json'&&u.searchParams.get('v')==='20261213-6'){const previous=new URL(u.href);for(const v of ['20261213-5','20261213-2']){previous.searchParams.set('v',v);const saved=await c.match(previous.href);if(saved)return saved}}};
  try{const resp=await fetch(r);if(resp.ok&&resp.status===200){await c.put(key,resp.clone()).catch(()=>{});return resp}
   if(resp.status>=500){const saved=await savedText();if(saved)return saved}return resp
  }catch(e){const saved=await savedText();if(saved)return saved;return new Response('Offline content unavailable',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}})}
 })())
});
