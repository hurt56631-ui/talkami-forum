// TinyASR (Apache-2.0), pinned WASM and matching quantized models.
// https://github.com/dkaraush/tinyasr
const root="https://raw.githubusercontent.com/dkaraush/tinyasr/caecfc07cc1ebc5cc13337642ae7641c56455a6d/"
const files=["web/tinyasr.wasm","models/silero_vad.onnx.gz"]
// Cache Storage is HTTPS-only. IndexedDB also works on plain HTTP sites.
async function storage(){
 if(self.caches)try{return await caches.open("talkami-tinyasr-caecfc07")}catch{}
 const db=await new Promise((resolve,reject)=>{
  const req=indexedDB.open("talkami-tinyasr-caecfc07",1)
  req.onupgradeneeded=()=>req.result.createObjectStore("packs")
  req.onerror=()=>reject(req.error)
  req.onsuccess=()=>resolve(req.result)
 })
 const run=(op,write=false)=>new Promise((resolve,reject)=>{
  const tx=db.transaction("packs",write?"readwrite":"readonly")
  const req=op(tx.objectStore("packs"))
  tx.oncomplete=()=>resolve(req.result)
  tx.onabort=()=>reject(tx.error)
 })
 return {
  match:async k=>{const blob=await run(s=>s.get(k));return blob?new Response(blob):undefined},
  put:async(k,response)=>{const blob=await response.blob();await run(s=>s.put(blob,k),true)},
  delete:k=>run(s=>s.delete(k),true)
 }
}
let store
let loaded
async function download(cache,path){
 const url=root+path
 const cached=await cache.match(url)
 if(cached)return cached
 const bundled=files.includes(path)||["my","vi","zh"].some(id=>path==="models/"+id+".tzf.gz")
 const response=await fetch(bundled?"/tinyasr/caecfc07/"+path:url,{credentials:"omit",referrerPolicy:"no-referrer"})
 if(!response.ok)throw Error("HTTP "+response.status)
 const reader=response.body.getReader(),total=Number(response.headers.get("content-length"))
 let size=0
 const chunks=[]
 while(true){
  const {done,value}=await reader.read()
  if(done)break
  chunks.push(value);size+=value.length
  if(path.endsWith(".tzf.gz"))postMessage({progress:total?Math.floor(100*size/total)+"%":(size/1048576).toFixed(1)+" MB"})
 }
 const data=new Blob(chunks)
 if(path.endsWith(".wasm")&&self.crypto?.subtle){
  const digest=await crypto.subtle.digest("SHA-256",await data.arrayBuffer())
  if([...new Uint8Array(digest)].map(i=>i.toString(16).padStart(2,"0")).join("")!=="feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7")throw Error("WASM")
 }
 await cache.put(url,new Response(data))
 return new Response(data)
}
async function init(cache,path){
 if(loaded?.path===path)return loaded
 loaded=null
 const bytes=await (await download(cache,files[0])).arrayBuffer()
 const {instance}=await WebAssembly.instantiate(bytes,{env:{now:()=>performance.now()/1000}})
 const x=instance.exports
 function put(a){
  const p=x.tinyasr_alloc(a.byteLength)
  new Uint8Array(x.memory.buffer,p,a.byteLength).set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength))
  return [p,a.byteLength]
 }
 function read(p){
  const b=new Uint8Array(x.memory.buffer)
  let end=p
  while(b[end])end++
  return new TextDecoder().decode(b.subarray(p,end))
 }
 async function unpack(name){
  const res=await download(cache,name)
  try{return put(new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()))}
  catch(e){await cache.delete(root+name);throw e}
 }
 const vad=await unpack(files[1]),model=await unpack(path),err=x.tinyasr_alloc(512)
 const m=x.tinyasr_load(...model,...vad,err,512)
 if(!m){await cache.delete(root+path);await cache.delete(root+files[1]);throw Error(read(err))}
 x.tinyasr_dealloc(...model);x.tinyasr_dealloc(...vad)
 loaded={x,m,put,read,err,path}
 return loaded
}
function recognize({x,m,put,read,err},lang,pcm){
 const code=put(new TextEncoder().encode(lang+"\0"))
 const session=x.tinyasr_file_new(m,code[0],1,err,512)
 x.tinyasr_dealloc(...code)
 if(!session)throw Error(read(err))
 let result=""
 function drain(){
  let ptr
  while((ptr=x.tinyasr_file_next(session))){
   result+=JSON.parse(read(ptr)).map(w=>w.text).join("")
  }
 }
 try{
  for(let i=0;i<pcm.length;i+=80000){
   const chunk=put(pcm.subarray(i,i+80000))
   x.tinyasr_file_push(session,chunk[0],chunk[1]/4)
   x.tinyasr_dealloc(...chunk)
   drain()
  }
  x.tinyasr_file_finish(session);drain()
  return result.trim()
 }finally{x.tinyasr_file_free(session)}
}
self.onmessage=async({data})=>{
 try{
  const cache=await (store??=storage())
  const path="models/"+data.file+".tzf.gz"
  if(data.check){
   const hits=await Promise.all([...files,path].map(p=>cache.match(root+p)))
   postMessage({cached:hits.every(Boolean),file:data.file});return
  }
  const engine=await init(cache,path)
  if(!data.pcm){postMessage({ready:true});return}
  postMessage({text:recognize(engine,data.lang,data.pcm)})
 }catch(e){postMessage({error:String(e)})}
}
