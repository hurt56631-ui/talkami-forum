/* Built-in LibreTTS study speech; no API key or custom server is required.
 * LibreTTS documents GET /api/tts?t=...&v=...&r=...&p=...&o=mp3.
 * Use the same-origin worker for cacheable MP3s; direct media is a compatibility fallback.
 * Only call for explicitly requested Chinese learning audio.
 */
(function(w){
  'use strict';
  const endpoint='https://libretts.is-an.org/api/tts';
  const key='talkami_builtin_libretts_v1';
  const voices=Object.freeze([
    Object.freeze({id:'zh-CN-XiaoyouNeural',label:'晓悠 · 童声'}),
    Object.freeze({id:'zh-CN-XiaoshuangNeural',label:'晓双 · 童声'}),
    Object.freeze({id:'zh-CN-Xiaoyou:DragonHDFlashLatestNeural',label:'晓悠 · HD Flash'}),
    Object.freeze({id:'zh-TW-HsiaoChenNeural',label:'HsiaoChen · 台湾华语'}),
    Object.freeze({id:'zh-CN-XiaoyanNeural',label:'晓颜'}),
    Object.freeze({id:'zh-CN-XiaoxiaoMultilingualNeural',label:'晓晓多语言'}),
    Object.freeze({id:'zh-CN-Maroonallegro:DragonHDOmniLatestNeural',label:'Maroonallegro HD'})
  ]);
  const rates=Object.freeze([-80,-60,-40,-20,0,20]);
  const defaultConfig=Object.freeze({voice:voices[0].id,rate:-20});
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
    u.searchParams.set('t',chinese);u.searchParams.set('v',c.voice);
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
  function play(text){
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
      if(proxyUnavailable||!w.fetch||!URL.createObjectURL){start(link);return}
      const proxy=w.location?.protocol==='https:'||w.location?.protocol==='http:'?new URL('/api/libretts',w.location.href):null;
      if(proxy)proxy.search=new URL(link).search;
      try{
        const r=await w.fetch(proxy?.href||link,{mode:proxy?'same-origin':'cors',signal:controller?.signal});
        if(settled)return;
        if(!r.ok){if(proxy&&[404,405].includes(r.status))proxyUnavailable=true;throw Error('TTS HTTP '+r.status);}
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
      const link=url(text);
      if(!link||!w.Audio)throw Error('Unavailable');
      audio=new w.Audio();audio.preload='none';audio.setAttribute('playsinline','true');audio.playbackRate=1;
      audio.onplaying=()=>{clearTimeout(timer);timer=setTimeout(()=>finish(false),180000);};
      audio.onended=()=>finish(true);audio.onerror=()=>finish(false);
      timer=setTimeout(()=>finish(false),12000);
      if(!w.caches&&!w.fetch)start(link);else void onDemand(link).catch(()=>start(link));
    }catch(_){finish(false);}
    return {done,cancel:()=>finish(false)};
  }
  w.TalkamiLibreTTS=Object.freeze({voices,rates,load,save,url,play});
})(window);
