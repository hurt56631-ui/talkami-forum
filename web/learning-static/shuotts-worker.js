/* Talkami adapter for ShuoTTS v3.1.0 (Apache-2.0; Vocos MIT).
 * ABI: green-dalii/shuo-tts, commit 3f17b31ce7b3084890bbfc9a1701347661ddfac1.
 * Model and WASM are same-origin, immutable versioned assets. No text is uploaded.
 */
'use strict';
const base='/shuotts/v3.1.0/';
const cacheName='talkami-shuotts-v3.1.0';
const modelSize=31392412, firstSize=16*1024*1024;
const modelHash='03899e686ebb337793e3832f850baa1e371121f32d32f079e4212ea7ecaf0ef4';
const encoder=new TextEncoder(), decoder=new TextDecoder();
let wasm, boot;
const asset=name=>new URL(base+name,self.location.origin).href;
async function cacheOpen(){try{return await caches.open(cacheName)}catch(_){return null}}
async function getAsset(cache,name,size,offset=null){
 const url=asset(name);let response;
 try{response=await cache?.match(url)}catch(_){}
 if(response){const bytes=new Uint8Array(await response.arrayBuffer());if(!size||bytes.length===size)return {bytes,hit:true};await cache.delete(url).catch(()=>{})}
 if(offset!==null)self.postMessage({type:'progress',loaded:offset,total:modelSize,downloading:true});
 const r=await fetch(url,{credentials:'same-origin'});
 if(!r.ok)throw Error('ShuoTTS HTTP '+r.status+' ('+name+')');
 let bytes;
 if(offset!==null&&r.body?.getReader&&size){
   bytes=new Uint8Array(size);const reader=r.body.getReader();let loaded=0,last=0;
   self.postMessage({type:'progress',loaded:offset,total:modelSize,downloading:true});
   try{for(;;){const {done,value}=await reader.read();if(done)break;
     if(loaded+value.length>size)throw Error('ShuoTTS asset too large: '+name);
     bytes.set(value,loaded);loaded+=value.length;
     const now=performance.now();if(now-last>=100||loaded===size){last=now;self.postMessage({type:'progress',loaded:offset+loaded,total:modelSize,downloading:true})}
   }}finally{try{await reader.cancel()}catch(_){}}
   if(loaded!==size)throw Error('ShuoTTS incomplete model: '+name);
 }else{bytes=new Uint8Array(await r.arrayBuffer());if(offset!==null)self.postMessage({type:'progress',loaded:offset+bytes.length,total:modelSize,downloading:true})}
 if(!bytes.length||(size&&bytes.length!==size))throw Error('ShuoTTS asset size mismatch: '+name);
 return {bytes,hit:false};
}
async function remember(cache,name,bytes){if(!cache)return false;try{await cache.put(asset(name),new Response(bytes));return true}catch(_){return false}}
function errorText(){return decoder.decode(new Uint8Array(wasm.memory.buffer,wasm.shuotts_last_error_ptr(),wasm.shuotts_last_error_len()))||'WASM inference failed'}
async function initialize(){
 const t=performance.now(),cache=await cacheOpen();
 self.postMessage({type:'progress',loaded:0,total:modelSize});
 const engine=await getAsset(cache,'shuotts.wasm');
 let instance;
 try{instance=await WebAssembly.instantiate(engine.bytes,{})}catch(e){await cache?.delete(asset('shuotts.wasm')).catch(()=>{});throw e}
 wasm=instance.instance.exports;
 const a=await getAsset(cache,'model.part0',firstSize,0);
 if(a.hit)self.postMessage({type:'progress',loaded:firstSize,total:modelSize,downloading:false});
 const b=await getAsset(cache,'model.part1',modelSize-firstSize,firstSize);
 self.postMessage({type:'progress',loaded:modelSize,total:modelSize,downloading:!a.hit||!b.hit});
 const bytes=new Uint8Array(modelSize);bytes.set(a.bytes);bytes.set(b.bytes,firstSize);
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
 if(hash!==modelHash){await Promise.all(['model.part0','model.part1'].map(n=>cache?.delete(asset(n)).catch(()=>{})));throw Error('ShuoTTS model checksum mismatch')}
 const ptr=wasm.wasm_alloc(bytes.length);
 try{
  new Uint8Array(wasm.memory.buffer,ptr,bytes.length).set(bytes);
  if(wasm.shuotts_init(ptr,bytes.length)!==0)throw Error(errorText());
 }finally{wasm.wasm_dealloc(ptr,bytes.length)}
 const persisted=!!cache&&(await Promise.all([engine.hit||remember(cache,'shuotts.wasm',engine.bytes),a.hit||remember(cache,'model.part0',a.bytes),b.hit||remember(cache,'model.part1',b.bytes)])).every(Boolean);
 self.postMessage({type:'ready',persisted,loadMs:Math.round(performance.now()-t)});
}
function synth(text,speed){
 const t=encoder.encode(text),v=encoder.encode('zh'),p=wasm.wasm_alloc(t.length),q=wasm.wasm_alloc(v.length);
 const start=performance.now();
 try{
  new Uint8Array(wasm.memory.buffer,p,t.length).set(t);new Uint8Array(wasm.memory.buffer,q,v.length).set(v);
  const count=wasm.shuotts_synth_pcm(p,t.length,q,v.length,speed);
  if(count<=0)throw Error(count<0?errorText():'Empty speech');
  const pcm=new Float32Array(wasm.memory.buffer,wasm.shuotts_pcm_ptr(),wasm.shuotts_pcm_len()).slice();
  const sampleRate=wasm.shuotts_sample_rate();
  if(pcm.length!==count||sampleRate!==24000||!pcm.every(Number.isFinite))throw Error('Invalid ShuoTTS PCM');
  return {pcm,sampleRate,synthMs:performance.now()-start};
 }finally{wasm.wasm_dealloc(p,t.length);wasm.wasm_dealloc(q,v.length)}
}
self.onmessage=async ({data:m})=>{
 try{
  if(m.type==='init'){boot ||= initialize();await boot;return}
  if(m.type!=='synth'||typeof m.text!=='string'||!m.text.trim()||m.text.length>2000)throw Error('Invalid speech request');
  if(!boot)throw Error('ShuoTTS not initialized');await boot;
  const result=synth(m.text,Math.max(.5,Math.min(1.5,Number(m.speed)||1)));
  self.postMessage({type:'result',id:m.id,...result},[result.pcm.buffer]);
 }catch(e){self.postMessage({type:'error',id:m.id,message:String(e?.message||e)})}
};
