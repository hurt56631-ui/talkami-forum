/* Built-in LibreTTS study speech; no API key or custom server is required.
 * LibreTTS documents GET /api/tts?t=...&v=...&r=...&p=...&o=mp3.
 * Use the same-origin worker for cacheable MP3s; direct media is a compatibility fallback.
 * Only call for explicitly requested Chinese learning audio.
 */
(function(w){
  'use strict';
  const endpoint='https://libretts.is-an.org/api/tts';
  const key='talkami_builtin_libretts_v1';
  const LOCAL='shuotts-local-v3.1.0';
  const voices=Object.freeze([
    Object.freeze({id:'zh-CN-XiaoyouNeural',label:'晓悠 · 童声'}),
    Object.freeze({id:'zh-CN-XiaoshuangNeural',label:'晓双 · 童声'}),
    Object.freeze({id:'zh-CN-Xiaoyou:DragonHDFlashLatestNeural',label:'晓悠 · HD Flash'}),
    Object.freeze({id:'zh-TW-HsiaoChenNeural',label:'HsiaoChen · 台湾华语'}),
    Object.freeze({id:'zh-CN-XiaoyanNeural',label:'晓颜'}),
    Object.freeze({id:'zh-CN-XiaoxiaoMultilingualNeural',label:'晓晓多语言'}),
    Object.freeze({id:'zh-CN-Maroonallegro:DragonHDOmniLatestNeural',label:'Maroonallegro HD'}),
    Object.freeze({id:LOCAL,label:'ShuoTTS · 本地离线 / Offline (31 MB)'})
  ]);
  const rates=Object.freeze([-80,-60,-40,-20,0,20]);
  const ONLINE=voices[0].id;
  const defaultConfig=Object.freeze({voice:LOCAL,rate:-20});
  function normalize(v){
    return {voice:voices.some(x=>x.id===v?.voice)?v.voice:defaultConfig.voice,
      rate:typeof v?.rate==='number'&&rates.includes(v.rate)?v.rate:defaultConfig.rate};
  }
  let current=defaultConfig;
  function load(){
    try { const raw=w.localStorage.getItem(key); if(raw)current=normalize(JSON.parse(raw)); } catch(_){}
    return {...current};
  }
  function save(patch){
    current=normalize({...load(),...patch});
    try { w.localStorage.setItem(key,JSON.stringify(current)); } catch(_){}
    return {...current};
  }
  function url(text,config=load()){
    const chinese=String(text||'').replace(/[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]+/g,' ').trim();
    if(!chinese||!/[\u3400-\u9FFF\uF900-\uFAFF]/.test(chinese)||chinese.length>2000)return '';
    const c=normalize(config),u=new URL(endpoint);
    u.searchParams.set('t',chinese);u.searchParams.set('v',c.voice===LOCAL?ONLINE:c.voice);
    u.searchParams.set('r',String(c.rate));u.searchParams.set('p','0');u.searchParams.set('o','mp3');
    return u.href;
  }
  const CACHE='talkami-libretts-audio-v1', MAX_CLIPS=96, MAX_BYTES=2*1024*1024;
  let proxyUnavailable=false;
  async function openCache(){
    try{return await w.caches?.open(CACHE)}catch(_){return null}
  }
  async function validMP3(blob){
    if(!blob||blob.size<4||blob.size>MAX_BYTES)return false;
    const a=new Uint8Array(await blob.slice(0,4).arrayBuffer());
    return (a[0]===73&&a[1]===68&&a[2]===51)||(a[0]===255&&(a[1]&224)===224);
  }
  async function remember(cache,link,blob){
    if(!cache)return;
    try{
      await cache.put(link,new Response(blob,{headers:{'Content-Type':'audio/mpeg'}}));
      const keys=await cache.keys();
      for(const k of keys.slice(0,Math.max(0,keys.length-MAX_CLIPS)))await cache.delete(k);
    }catch(_){}
  }
  function playOnline(text,media,config){
    let audio=null,timer=0,settled=false,resolve,objectURL='';
    const controller=typeof AbortController==='function'?new AbortController():null;
    const done=new Promise(r=>{resolve=r});
    function finish(ok){
      if(settled)return;settled=true;clearTimeout(timer);controller?.abort();
      if(audio){audio.onplaying=null;audio.onended=null;audio.onerror=null;try{audio.pause();audio.removeAttribute('src');audio.load();}catch(_){}}
      if(objectURL)URL.revokeObjectURL(objectURL);
      resolve(ok);
    }
    function start(link){
      if(settled)return;
      try{
        // Ignore completion of the silent gesture primer while fetching speech.
        audio.onended=()=>finish(true);audio.onerror=()=>finish(false);
        audio.onplaying=()=>{clearTimeout(timer);timer=setTimeout(()=>finish(false),180000)};
        audio.src=link;const started=audio.play();
        if(started&&typeof started.catch==='function')started.catch(()=>finish(false));
      }catch(_){finish(false)}
    }
    function startBlob(blob){
      if(settled)return;
      objectURL=URL.createObjectURL(blob);
      start(objectURL);
    }
    async function onDemand(link){
      const cache=await openCache();if(settled)return;
      if(cache){
        try{
          const hit=await cache.match(link);
          if(hit){const blob=await hit.blob();if(await validMP3(blob)){startBlob(blob);return}await cache.delete(link)}
        }catch(_){}
      }
      if(settled)return;
      if(w.navigator?.onLine===false){finish(false);return}
      if(proxyUnavailable||!w.fetch||!URL.createObjectURL){start(link);return}
      const proxy=w.location?.protocol==='https:'||w.location?.protocol==='http:'?new URL('/api/libretts',w.location.href):null;
      if(proxy)proxy.search=new URL(link).search;
      try{
        const r=await w.fetch(proxy?.href||link,{mode:proxy?'same-origin':'cors',signal:controller?.signal});
        if(settled)return;
        if(!r.ok){if(proxy&&[404,405,503].includes(r.status))proxyUnavailable=true;throw Error('TTS HTTP '+r.status);}
        const blob=await r.blob();
        if(settled)return;
        if(!await validMP3(blob)){if(proxy)proxyUnavailable=true;start(link);return}
        startBlob(blob);
        void remember(cache,link,blob);
      }catch(e){
        if(settled)return;
        // A static-only deployment can still play directly. Do not cache error responses.
        if(!proxy&&e?.name==='TypeError')proxyUnavailable=true;
        start(link);
      }
    }
    try{
      const link=url(text,config);
      if(!link||!w.Audio)throw Error('Unavailable');
      audio=media||new w.Audio();audio.preload='none';audio.setAttribute('playsinline','true');audio.playbackRate=1;

      audio.onended=null;audio.onerror=null;
      timer=setTimeout(()=>finish(false),12000);
      if(!w.caches&&!w.fetch){if(w.navigator?.onLine===false)finish(false);else start(link)}else void onDemand(link).catch(()=>{if(w.navigator?.onLine===false)finish(false);else start(link)});
    }catch(_){finish(false);}
    return {done,cancel:()=>finish(false)};
  }

  const localSelected=()=>load().voice===LOCAL;
  const workerURL=w.document?.currentScript?.src
    ? new URL('shuotts-worker.js',w.document.currentScript.src).href : '/shuotts-worker.js';
  let localWorker=null,initPromise=null,initReject=null,initTimer=0,job=null,nextID=0,context=null;
  let state={phase:'idle',loaded:0,total:31392412,persisted:false};
  let progressBox=null;
  function showProgress(){
    const d=w.document;if(!d?.body)return;
    if(state.phase!=='downloading'){progressBox?.remove();progressBox=null;return;}
    if(!progressBox){
      const box=d.createElement('aside');box.setAttribute('role','status');box.setAttribute('aria-live','polite');
      box.style.cssText='position:fixed;z-index:2147483646;left:12px;right:12px;bottom:calc(72px + env(safe-area-inset-bottom,0px));max-width:420px;margin:auto;background:#fff;color:#18443a;border:1px solid #cfe3dc;border-radius:14px;padding:14px;box-shadow:0 4px 24px #0002;font:14px/1.65 system-ui,sans-serif;pointer-events:none';
      const title=d.createElement('strong');title.textContent='အသံဖတ်စနစ် ဒေါင်းလုဒ်လုပ်နေပါတယ်…';
      const desc=d.createElement('div');desc.textContent='ပထမဆုံးအသုံးပြုတဲ့အခါ တစ်ကြိမ်ပဲ ဒေါင်းလုဒ်လုပ်ဖို့ လိုပါတယ်။';
      const bar=d.createElement('progress');bar.style.cssText='width:100%;accent-color:#20866b';bar.max=state.total;
      const count=d.createElement('div');count.style.cssText='font-variant-numeric:tabular-nums';
      const hint=d.createElement('small');hint.textContent='ဒေါင်းလုဒ်ပြီးတာနဲ့ အသံဖတ်ပေးပါမယ်။';
      box.append(title,desc,bar,count,hint);d.body.append(box);progressBox=box;
    }
    progressBox.querySelector('progress').value=state.loaded;
    progressBox.children[3].textContent=(state.loaded/1e6).toFixed(1)+' / '+(state.total/1e6).toFixed(1)+' MB · '+Math.floor(100*state.loaded/state.total)+'%';
  }
  const status=()=>({...state});
  function update(patch){
    state={...state,...patch};showProgress();
    try{w.dispatchEvent(new w.CustomEvent('talkami-shuotts-status',{detail:status()}))}catch(_){}
  }
  function resetWorker(reason='ShuoTTS stopped'){
    const worker=localWorker;localWorker=null;worker?.terminate();
    clearTimeout(initTimer);initReject?.(Error(reason));initReject=null;initPromise=null;
    const old=job;job=null;if(old){clearTimeout(old.timer);old.reject(Error(reason))}
  }
  function available(){return !!(w.Worker&&w.WebAssembly&&(w.AudioContext||w.webkitAudioContext)&&w.isSecureContext)}
  function unlock(){
    if(!localSelected()||!available())return;
    try{context ||= new (w.AudioContext||w.webkitAudioContext)();if(context.state==='suspended')void context.resume().catch(()=>{})}catch(_){}
  }
  function prepare(){
    if(initPromise)return initPromise;
    if(!available()){update({phase:'error',message:'WebAssembly, Web Worker or secure audio unavailable'});return Promise.reject(Error(state.message))}
    update({phase:'loading',loaded:0,persisted:false,message:''});
    try{localWorker=new w.Worker(workerURL)}catch(e){update({phase:'error',message:String(e.message||e)});return Promise.reject(e)}
    const worker=localWorker;
    try{void w.navigator?.storage?.persist?.()?.catch(()=>{})}catch(_){}
    initPromise=new Promise((resolve,reject)=>{
      initReject=reject;
      const fail=message=>{update({phase:'error',message});resetWorker(message)};
      initTimer=setTimeout(()=>fail('ShuoTTS model download timed out'),180000);
      worker.onerror=e=>fail(e.message||'ShuoTTS worker failed');
      worker.onmessage=({data:m})=>{
        if(localWorker!==worker)return;
        if(m.type==='progress')update({phase:m.downloading?'downloading':'loading',loaded:m.loaded,total:m.total});
        if(m.type==='ready'){clearTimeout(initTimer);initReject=null;update({phase:'ready',loaded:state.total,persisted:m.persisted,loadMs:m.loadMs});resolve(status())}
        if(m.type==='error'){
          if(m.id==null){fail(m.message);return}
          if(job?.id===m.id){const old=job;job=null;clearTimeout(old.timer);old.reject(Error(m.message))}
        }
        if(m.type==='result'&&job?.id===m.id){const old=job;job=null;clearTimeout(old.timer);update({synthMs:m.synthMs,duration:m.pcm.length/m.sampleRate});old.resolve(m)}
      };
      worker.postMessage({type:'init'});
    });
    return initPromise;
  }
  async function synthesize(text,rate,isStopped){
    await prepare();
    while(job)await job.promise.catch(()=>{});
    if(isStopped())throw Error('Speech cancelled');
    if(!localWorker)throw Error('ShuoTTS unavailable');
    const id=++nextID;
    // Preserve the existing percentage controls. ShuoTTS's engine changes duration,
    // not playback pitch. Its very slow range is capped at 0.5x to avoid broken output.
    const speed=Math.max(.5,Math.min(1.5,1+rate/100));
    let resolve,reject;
    const promise=new Promise((r,j)=>{resolve=r;reject=j});
    const timer=setTimeout(()=>{update({phase:'error',message:'ShuoTTS synthesis timed out'});resetWorker(state.message)},120000);
    job={id,resolve,reject,timer,promise};
    try{localWorker.postMessage({type:'synth',id,text,speed})}catch(e){resetWorker(String(e.message||e))}
    return promise;
  }

  // Only cache actually requested short clips. 32 x 512 KiB maximum on disk,
  // 8 x 512 KiB in memory; exact model/rate/text key, no plaintext URL.
  const PCM_CACHE='talkami-shuotts-pcm-v3.1.0', PCM_LIMIT=512*1024;
  const memoryPCM=new Map();
  async function pcmKey(text,rate){
    if(!w.crypto?.subtle||!w.TextEncoder||!w.location?.origin||text.length>100)return null;
    const hash=await w.crypto.subtle.digest('SHA-256',new w.TextEncoder().encode(JSON.stringify([text,rate])));
    return new URL('/shuotts-pcm/v3.1.0/'+Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join(''),w.location.origin).href;
  }
  function memoryPut(key,pcm){
    if(!key||!pcm.length||pcm.byteLength>PCM_LIMIT)return;
    memoryPCM.delete(key);memoryPCM.set(key,pcm);
    while(memoryPCM.size>8)memoryPCM.delete(memoryPCM.keys().next().value);
  }
  async function cachedPCM(key){
    if(!key)return null;
    const mem=memoryPCM.get(key);if(mem){memoryPut(key,mem);return {pcm:mem,sampleRate:24000}}
    try{
      const cache=await w.caches?.open(PCM_CACHE),r=await cache?.match(key);
      if(!r)return null;
      const bytes=await r.arrayBuffer();
      if(!bytes.byteLength||bytes.byteLength>PCM_LIMIT||bytes.byteLength%4){await cache.delete(key);return null}
      const pcm=new Float32Array(bytes);if(!pcm.every(Number.isFinite)){await cache.delete(key);return null}
      memoryPut(key,pcm);return {pcm,sampleRate:24000};
    }catch(_){return null}
  }
  async function rememberPCM(key,result){
    const pcm=result.pcm;if(!key||!pcm.length||pcm.byteLength>PCM_LIMIT)return;
    memoryPut(key,pcm);
    try{const cache=await w.caches?.open(PCM_CACHE);if(!cache)return;
      await cache.put(key,new Response(pcm,{headers:{'Content-Type':'application/octet-stream'}}));
      const keys=await cache.keys();for(const k of keys.slice(0,Math.max(0,keys.length-32)))await cache.delete(k);
    }catch(_){}
  }

  let cancelPreviousLocal=null;
  function playLocal(text,media,config){
    cancelPreviousLocal?.();
    unlock();
    let stopped=false,source=null,online=null,resolve,timer=0;
    const done=new Promise(r=>{resolve=r});
    function finish(ok){
      if(stopped)return;stopped=true;clearTimeout(timer);
      if(source){source.onended=null;try{source.stop();source.disconnect()}catch(_){}}
      online?.cancel();
      if(cancelPreviousLocal===cancel)cancelPreviousLocal=null;
      resolve(ok);
    }
    function cancel(){
      if(stopped)return;
      // Let an already started download/inference complete; reuse the same engine.
      // Cancel only playback; a newer request waits for the outstanding synthesis.
      finish(false);
    }
    cancelPreviousLocal=cancel;
    const value=String(text||'').replace(/[\u1000-\u109F\uA9E0-\uA9FF\uAA60-\uAA7F]+/g,' ').trim();
    async function run(){
      if(!value||!/[A-Za-z\u3400-\u9FFF\uF900-\uFAFF]/.test(value)||value.length>2000){finish(false);return}
      try{
        if(!context)throw Error('AudioContext unavailable');
        const rate=config.rate,key=await pcmKey(value,rate).catch(()=>null);
        let result=await cachedPCM(key);
        if(stopped)return;
        if(!result){result=await synthesize(value,rate,()=>stopped);void rememberPCM(key,result)}
        if(stopped)return;
        if(context.state==='suspended')await Promise.race([context.resume(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Audio requires a user gesture')),2000)})]);
        clearTimeout(timer);
        if(stopped)return;
        if(context.state!=='running')throw Error('Audio requires a user gesture');
        const buffer=context.createBuffer(1,result.pcm.length,result.sampleRate);
        buffer.getChannelData(0).set(result.pcm);
        source=context.createBufferSource();source.buffer=buffer;source.connect(context.destination);
        source.onended=()=>finish(true);
        timer=setTimeout(()=>finish(false),Math.ceil(buffer.duration*1000)+10000);
        source.start();
      }catch(e){
        if(stopped)return;
        update({message:String(e?.message||e)});
        // The selected engine stays local; only this failed utterance falls back.
        online=playOnline(text,media,config);online.done.then(finish);
      }
    }
    void run();
    return {done,cancel};
  }
  let gestureMedia=null;
  function play(text,recording,media,rateOverride){
    // Older pages and Folio call this entry directly from a tap. Prime a reusable
    // HTML audio player before any asynchronous recording/online fallback work.
    if(!media&&w.navigator?.userActivation?.isActive&&w.Audio){
      try{gestureMedia ||= new w.Audio();media=gestureMedia;media.src='data:audio/wav;base64,UklGRsQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YaAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';media.volume=1;media.play()?.catch(()=>{})}catch(_){}
    }
    const candidate=typeof recording==='string'&&/^\/api\/word-audio\/practical_v5_(?:0[1-9]|1[0-6])\/100\d{4}\.mp3$/.test(recording)?recording:'';
    const config=load();
    const settings=rates.includes(rateOverride)?{...config,rate:rateOverride}:config;
    const tts=()=>settings.voice===LOCAL?playLocal(text,media,settings):playOnline(text,media,settings);
    if(!candidate||!w.Audio)return tts();
    // Legacy practical cards have exact pack/word IDs. The React word module
    // independently handles installed audio, matching IDs and revised clips.
    unlock();
    let stopped=false,resolve,active,blobURL='',timer=0,audio;
    const done=new Promise(r=>{resolve=r});
    function clean(){
      clearTimeout(timer);
      if(audio){audio.onended=null;audio.onerror=null;audio.onplaying=null;try{audio.pause();audio.removeAttribute('src');audio.load()}catch(_){}audio=null}
      if(blobURL){URL.revokeObjectURL(blobURL);blobURL=''}
    }
    function finish(ok){if(stopped)return;stopped=true;clean();active?.cancel();resolve(ok)}
    function fallback(){if(stopped||active)return;clean();active=tts();active.done.then(finish)}
    async function run(){
      try{
        let link=candidate;
        let hit;
        try{const cache=await w.caches?.open('talkami-hsk3-same-origin-audio-v1');hit=await cache?.match(candidate)}catch(_){}
        if(stopped)return;
        if(hit){const blob=await hit.blob();if(stopped)return;if(blob.size){blobURL=URL.createObjectURL(blob);link=blobURL}}
        if(w.navigator?.onLine===false&&!blobURL){fallback();return}
        audio=media||new w.Audio();audio.preload='none';audio.setAttribute('playsinline','true');
        audio.onended=()=>finish(true);audio.onerror=fallback;
        audio.onplaying=()=>{clearTimeout(timer);timer=setTimeout(fallback,60000)};
        audio.src=link;audio.playbackRate=Math.max(.5,1+load().rate/100);
        timer=setTimeout(fallback,6000);
        await audio.play();
      }catch(_){fallback()}
    }
    void run();
    return {done,cancel:()=>finish(false)};
  }
  async function downloadLocal(){
    try{await w.navigator?.storage?.persist?.()}catch(_){}
    return prepare();
  }

  w.TalkamiLibreTTS=Object.freeze({voices,rates,load,save,url,play,localSelected,unlock,downloadLocal,status});
})(window);
