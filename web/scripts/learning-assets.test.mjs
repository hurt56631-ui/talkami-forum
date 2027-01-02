import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { learningOrigin, remoteLearningPath, localLearningPath, serveLearning } from "./learning-assets.mjs"

test("only public learning resources can reach the upstream",()=>{
  assert.equal(localLearningPath("/"),null)
  assert.equal(localLearningPath("/learning-app.html"),"/index.html")
  for(const p of ["/learning/words/catalog.json","/learning/grammar/markdown-my-hsk-7-9.json","/learning/practice/01/01.03.json","/api/libretts","/api/word-audio/hsk1_3_0/3_ex01.mp3","/reader/js/main.js","/audio/strokes/%E6%8D%BA.mp3"])assert.equal(remoteLearningPath(p),true,p)
  for(const p of ["/api/user/current","/api/direct/live","/dashboard","/topics","/learning/practice/01/01.04.json","/content/phrases/chapters/01.json","/reader/%2e%2e/private","/reader/%5cprivate"])assert.equal(remoteLearningPath(p),false,p)
  for(const u of ["http://example.org","https://user:pw@example.org","https://example.org/?x=1","https://localhost"])assert.equal(learningOrigin(u),null,u)
})

test("local learning shell and streaming cloud assets use the same origin with isolated auth",async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),"talkami-learning-"))
 await writeFile(path.join(directory,"index.html"),"LEARNING")
 const origin=learningOrigin("https://learn.example.org")
 const calls=[]
 const server=createServer(async(req,res)=>{
  const handled=await serveLearning(req,res,new URL(req.url,"http://test.local"),{directory,origin,fetcher:async(url,opts)=>{
    calls.push({url:String(url),headers:opts.headers,method:opts.method})
    if(url.pathname==="/reader/redirect")return new Response(null,{status:302,headers:{Location:"https://elsewhere.example.org/secret"}})
    return new Response("abc",{status:206,headers:{"Content-Type":"audio/mpeg","Content-Range":"bytes 0-2/6","Cache-Control":"public, max-age=60","Set-Cookie":"bad=1"}})
  }})
  if(!handled){res.writeHead(200);res.end("FORUM")}
 })
 await new Promise(done=>server.listen(0,"127.0.0.1",done))
 const base="http://127.0.0.1:"+server.address().port
 try {
  assert.equal(await (await fetch(base+"/learning-app.html")).text(),"LEARNING")
  assert.match(await (await fetch(base+"/talkami-portal-config.js")).text(),/TALKAMI_LEARNING_READY=true/)
  assert.equal(await (await fetch(base+"/api/user/current")).text(),"FORUM")
  const result=await fetch(base+"/api/word-pack/hsk1_3_0.zip",{headers:{Cookie:"session=secret",Authorization:"Bearer secret",Range:"bytes=0-2"}})
  assert.equal(result.status,206);assert.equal(result.headers.get("content-range"),"bytes 0-2/6");assert.equal(result.headers.get("set-cookie"),null);assert.equal(await result.text(),"abc")
  assert.equal(calls[0].url,"https://learn.example.org/api/word-pack/hsk1_3_0.zip")
  assert.equal(calls[0].headers.get("cookie"),null);assert.equal(calls[0].headers.get("authorization"),null);assert.equal(calls[0].headers.get("range"),"bytes=0-2")
  assert.equal((await fetch(base+"/api/libretts",{method:"POST"})).status,405)
  assert.equal((await fetch(base+"/reader/redirect",{redirect:"manual"})).status,502)
 }finally{server.closeAllConnections();await new Promise(done=>server.close(done));await rm(directory,{recursive:true,force:true})}
})

test("public snapshot works before a domain exists and range streaming is correct",async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),"talkami-learning-"))
 await mkdir(path.join(directory,"learning/words"),{recursive:true})
 await mkdir(path.join(directory,"reader"),{recursive:true})
 await writeFile(path.join(directory,"learning/words/catalog.json"),'{"public":true}')
 await writeFile(path.join(directory,"reader/index.html"),"Reader")
 await writeFile(path.join(directory,"reader/test.mjs"),"0123456789")
 const server=createServer(async(req,res)=>{
  const handled=await serveLearning(req,res,new URL(req.url,"http://test.local"),{directory,origin:null})
  if(!handled){res.writeHead(404);res.end()}
 })
 await new Promise(done=>server.listen(0,"127.0.0.1",done))
 const base="http://127.0.0.1:"+server.address().port
 try{
  assert.deepEqual(await (await fetch(base+"/learning/words/catalog.json")).json(),{public:true})
  assert.equal(await (await fetch(base+"/reader/")).text(),"Reader")
  const r=await fetch(base+"/reader/test.mjs",{headers:{Range:"bytes=2-4"}})
  assert.equal(r.status,206);assert.equal(await r.text(),"234");assert.equal(r.headers.get("content-range"),"bytes 2-4/10");assert.match(r.headers.get("content-type"),/javascript/)
  assert.equal((await fetch(base+"/learning/words/missing.json")).status,503)
  assert.equal((await fetch(base+"/content/private.json")).status,404)
 }finally{server.closeAllConnections();await new Promise(done=>server.close(done));await rm(directory,{recursive:true,force:true})}
})

test("one persistent portal nav and hidden child navigation", async()=>{
 const {readFile}=await import("node:fs/promises")
 const html=await readFile(new URL("../learning-static/index.html",import.meta.url),"utf8")
 const chrome=await readFile(new URL("../components/layout/layout-chrome.tsx",import.meta.url),"utf8")
 const nav=await readFile(new URL("../components/layout/portal-nav.tsx",import.meta.url),"utf8")
 assert.match(html,/nav.hidden=window.parent!==window/)
 assert.match(html,/source:'talkami-learning'/)
 assert.match(chrome,/learning-app.html/)
 assert.match(html,/portalSyncHash===current/)
 assert.match(html,/action:'ready'/)
 assert.match(chrome,/display:learning&&!teacher&&!translate\?"block":"none"/)
 assert.match(chrome,/event.source!==frame.current\?\.contentWindow/)
 assert.match(nav,/label: "社区"/)
 assert.match(nav,/MessageCircle/)
 assert.match(nav,/label: "语伴"/)
 assert.doesNotMatch(nav,/label: "练习"/)
 assert.match(html,/\['practice','练习题'/)
 assert.match(chrome,/primary&&!immersive&&<PortalNav/)
 assert.doesNotMatch(nav,/reloadDocument/)
 assert.equal(remoteLearningPath("/learning/patterns/catalog.json"),true)
 assert.equal(remoteLearningPath("/shuotts/v3.1.0/model.part0"),true)
 assert.equal(remoteLearningPath("/content/patterns/V2/01.json"),false)
})

test("public projections do not contain locked patterns or private lesson files",async()=>{
 const {readFile}=await import("node:fs/promises")
 const p=JSON.parse(await readFile(new URL("../learning-static/learning/patterns/catalog.json",import.meta.url),"utf8"))
 const rows=p.categories.flatMap(c=>c.items)
 assert.equal(rows.length,3)
 assert.equal(p.release,'free-starter-v1')
 assert.equal(rows.filter(x=>x.access==="free").length,3)
 assert.equal(rows.filter(x=>x.access==="free").flatMap(x=>x.examples).length,15)
 assert.ok(rows.filter(x=>x.access!=="free").every(x=>!x.examples?.length&&!x.usage_my&&!x.pattern))
 for(const id of ["01.01","01.02","01.03"]){const d=JSON.parse(await readFile(new URL("../learning-static/learning/practice/01/"+id+".json",import.meta.url),"utf8"));assert.equal(d.unitId,id);assert.ok(d.questions.length>0)}
})


test("partner virtual list stays bounded and presence labels respect unavailable timestamps",async()=>{
 const {partnerWindow,presenceLabel}=await import("../components/partner-presence.ts")
 assert.deepEqual(partnerWindow(10000,0,600,112),{start:0,end:10})
 const mid=partnerWindow(10000,112000,600,112)
 assert.ok(mid.end-mid.start<=15)
 assert.deepEqual(partnerWindow(0,200,600,112),{start:0,end:0})
 assert.equal(presenceLabel(undefined),"")
 assert.equal(presenceLabel({online:true}),"在线")
 assert.equal(presenceLabel({online:false,lastActive:100000},400000),"5分钟前在线")
 assert.equal(presenceLabel({online:false}),"")
 const stamp=new Date(2026,11,31,10,36).getTime()
 assert.equal(presenceLabel({online:false,lastActive:stamp},stamp+3600000),"上次在线 12-31 10:36")
})

test("IP shell revalidates, model reuses immutable bytes, private routes stay outside caches",async()=>{
 const directory=await mkdtemp(path.join(tmpdir(),"talkami-etag-"))
 const shell=path.join(directory,"index.html")
 await writeFile(shell,"learning")
 await mkdir(path.join(directory,"shuotts/v3.1.0"),{recursive:true})
 const model="/shuotts/v3.1.0/model.part0"
 await writeFile(path.join(directory,model),"0123456789")
 const server=createServer(async(req,res)=>{
  if(!await serveLearning(req,res,new URL(req.url,"http://localhost"),{directory,origin:null})){
   res.writeHead(404);res.end()
  }
 })
 await new Promise(done=>server.listen(0,"127.0.0.1",done))
 const base="http://127.0.0.1:"+server.address().port
 try{
  const r=await fetch(base+"/learning-app.html")
  const tag=r.headers.get("etag")
  assert.ok(tag)
  assert.equal(r.headers.get("cache-control"),"no-cache")
  assert.equal(await r.text(),"learning")
  const headers={"if-none-match":'"stale", '+tag}
  const cached=await fetch(base+"/learning-app.html",{headers})
  assert.equal(cached.status,304)
  assert.equal(await cached.text(),"")
  assert.equal(cached.headers.get("etag"),tag)
  await writeFile(shell,"new release")
  const next=await fetch(base+"/learning-app.html",{headers})
  assert.equal(next.status,200)
  assert.equal(await next.text(),"new release")
  const part=await fetch(base+model,{headers:{Range:"bytes=2-5"}})
  assert.equal(part.status,206)
  assert.match(part.headers.get("cache-control"),/immutable/)
  assert.equal(await part.text(),"2345")
  const full=await fetch(base+model,{headers:{Range:"bytes=2-5","If-Range":'"old"'}})
  assert.equal(full.status,200)
  assert.equal(await full.text(),"0123456789")
  assert.equal((await fetch(base+model,{headers:{Range:"bytes=40-"}})).status,416)
  assert.equal((await fetch(base+"/talkami-portal-config.js",{headers})).headers.get("cache-control"),"no-store")
  assert.equal((await fetch(base+"/api/direct/media/1",{headers})).status,404)
 }finally{server.closeAllConnections();await new Promise(done=>server.close(done));await rm(directory,{recursive:true,force:true})}
})

test("Burmese public dictionary covers every original public key and retains interpolation",async()=>{
 const {default:zh}=await import("../lib/i18n/messages/zh-CN.ts")
 const {default:my}=await import("../lib/i18n/messages/my-MM.ts")
 function verify(a,b,path){
   for(const [key,value] of Object.entries(a)){
     if(path==="pages"&&key==="install")continue
     const where=path+"."+key
     if(typeof value==="string"){
       assert.equal(typeof b?.[key],"string",where)
       const tokens=x=>[...x.matchAll(/\{[^{}]+\}/g)].map(m=>m[0]).sort()
       assert.deepEqual(tokens(value),tokens(b[key]),where)
       if(value!=="微信"&&/[\u4e00-\u9fff]/.test(value))assert.ok(/[\u1000-\u109f]/.test(b[key]),where)
     }else verify(value,b?.[key],where)
   }
 }
 for(const key of ["common","dialog","layout","captcha","composables","component","pages","user","meta"])verify(zh[key],my[key],key)
 const {portalText}=await import("../lib/i18n/portal-text.ts")
 assert.equal(portalText("my-MM","语伴"),"မိတ်ဖက်")
 assert.match(portalText("my-MM","还可发送{n}条，对方回复后可继续",{n:3}),/3/)
 assert.equal(portalText("zh-CN","我的收藏"),"我的收藏")
 const {presenceLabel}=await import("../components/partner-presence.ts")
 assert.equal(presenceLabel({online:true},100000,"my-MM"),"အွန်လိုင်း")
})

test("embedded nav starts hidden; parent has one nav and a recovery handshake",async()=>{
 const {readFile}=await import("node:fs/promises")
 const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8")
 const [html,chrome,nav,partners,comment,worker]=await Promise.all(["learning-static/index.html","components/layout/layout-chrome.tsx","components/layout/portal-nav.tsx","app/routes/partners.tsx","components/comment/index.tsx","learning-static/sw.js"].map(read))
 assert.match(html,/^.*dataset\.portalEmbedded="true"/)
 assert.match(html,/<nav hidden id="bottom-nav"/)
 assert.match(html,/ready-check/)
 assert.match(chrome,/setReady\(true\)/)
 assert.match(chrome,/send\("ready-check"\)/)
 assert.equal([...chrome.matchAll(/<PortalNav /g)].length,1)
 assert.match(nav,/label: "社区".*Icon: Newspaper/)
 assert.match(nav,/label: "语伴".*my:"မိတ်ဖက်".*Icon: UsersRound/)
 assert.doesNotMatch(partners,/FollowButton|onFollow=/)
 assert.doesNotMatch(comment,/direct\?peer=/)
 assert.match(partners,/draft\.country/)
 assert.match(worker,/if\(u\.pathname==='\/talkami-portal-config\.js'\)return/)
})

test("floating portal reserves only scroll-tail space and retry keeps the frame URL stable",async()=>{
 const {readFile}=await import("node:fs/promises")
 const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8")
 const [chrome,direct,partners,html,nav,css]=await Promise.all(["components/layout/layout-chrome.tsx","app/routes/direct.tsx","app/routes/partners.tsx","learning-static/index.html","components/layout/portal-nav.tsx","styles/globals.css"].map(read))
 assert.match(chrome,/attempt\?retryHash\.current:initialHash\.current/)
 assert.doesNotMatch(chrome,/attempt\?wanted:initialHash\.current/)
 assert.doesNotMatch(direct,/100dvh-61px/)
 assert.match(direct,/pb-\[calc\(88px\+env\(safe-area-inset-bottom\)\)\]/)
 assert.match(direct,/inboxSnapshot\?\.owner===owner/)
 assert.match(direct,/paging\.current\?\.abort\(\)/)
 assert.match(partners,/snapshot\?\.owner===owner/)
 assert.match(partners,/editing\?"z-\[70\]":"z-40"/)
 assert.match(html,/scroll-padding-bottom:calc\(88px/)
 assert.doesNotMatch(nav,/whitespace-nowrap/)
 assert.match(css,/Noto Sans Myanmar UI/)
 const flags=await read("components/common/flag-avatar.tsx")
 assert.match(flags,/bottom-0 left-0/)
 assert.match(flags,/maskImage:mask/)
 assert.doesNotMatch(partners,/setPortalLanguage|onClick=\{reload\}/)
 assert.doesNotMatch(direct,/UserPlus|找语伴/)
 assert.match(nav,/useUnreadMessageCount\(\) \+ useDirectUnread\(\)/)
 assert.match(nav,/bg-red-600/)
 assert.match(direct,/bg-red-600/)
 for(const country of ["cn","mm"]){
  assert.ok(flags.includes("/flags/"+country+".png"))
  const bytes=await readFile(new URL("../public/flags/"+country+".png",import.meta.url))
  assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a")
 }
})

test("partner directory keeps filters and online status without a title, offline captions or row dividers",async()=>{
 const {readFile}=await import("node:fs/promises")
 const source=await readFile(new URL("../app/routes/partners.tsx",import.meta.url),"utf8")
 const header=source.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)?.[1]
 const row=source.match(/<article\b[\s\S]*?<\/article>/)?.[0]
 assert.ok(header && row)
 assert.doesNotMatch(header,/<h1\b|tr\("语伴"\)/)
 assert.match(header,/tr\("全部"\)/)
 assert.match(header,/tr\("在线"\)/)
 assert.match(header,/tr\("筛选"\)/)
 assert.doesNotMatch(row,/<hr\b|after:h-px|after:bg-border|border-b\b|divide-y\b/)
 assert.match(row,/p\.intro/)
 assert.match(row,/presence\?\.online\s*&&\s*<p\b[^>]*>\{presenceLabel\(/)
 assert.doesNotMatch(row,/tr\("离线"\)|\{presence\s*&&\s*<p\b/)
})

test("TinyASR local downloads only expose the pinned core files",()=>{
 for(const file of ["web/tinyasr.wasm","models/silero_vad.onnx.gz","models/my.tzf.gz","models/zh.tzf.gz","models/vi.tzf.gz"]){
  const path="/tinyasr/caecfc07/"+file
  assert.equal(localLearningPath(path),path)
 }
 for(const file of ["../../.env","models/unknown.tzf.gz","models/zh.tzf.gz.js"])assert.equal(localLearningPath("/tinyasr/caecfc07/"+file),null)
})

test("site PWA uses same-origin public install resources and a private-safe worker",async()=>{
 const {readFile}=await import("node:fs/promises")
 const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8")
 const [root,manifest,worker,controller,html]=await Promise.all(["app/root.tsx","learning-static/manifest.webmanifest","learning-static/sw.js","learning-static/pwa.js","learning-static/index.html"].map(read))
 assert.match(root,/rel="manifest" href="\/manifest.webmanifest"/)
 const m=JSON.parse(manifest)
 assert.equal(m.start_url,"/");assert.equal(m.scope,"/");assert.equal(m.id,"/");assert.equal(m.display,"standalone")
 for(const i of m.icons){
  assert.equal(localLearningPath(i.src),i.src)
  const b=await readFile(new URL("../learning-static"+i.src,import.meta.url))
  const [w,h]=i.sizes.split("x").map(Number)
  assert.equal(b.readUInt32BE(16),w);assert.equal(b.readUInt32BE(20),h)
 }
 for(const p of ["/sw.js","/pwa.js","/offline.html","/manifest.webmanifest"])assert.equal(localLearningPath(p),p)
 assert.doesNotMatch(worker,/cache\.put\(|c\.put\(/)
 assert.match(worker,/credentials:'omit'/)
 assert.match(worker,/talkami-forum-learning-/)
 assert.match(controller,/window\.parent!==window/)
 assert.match(controller,/register\('\/sw.js',\{scope:'\/'/)
 assert.match(controller,/if\(requestedReload\)location\.reload/)
 assert.match(html,/profilePage\(\);attachPortalAccount\(\);addInstallPanel\(\)/)
})

test("learning home renders both collections and preserves resume and tool actions",async()=>{
 const {readFile}=await import("node:fs/promises")
 const source=await readFile(new URL("../learning-static/index.html",import.meta.url),"utf8")
 const profile=source.slice(source.indexOf("function profilePage()"),source.indexOf("function portalLearningHome()"))
 assert.doesNotMatch(profile,/data-favorite-kind|booksEntryLink\(/)
 const render=source.slice(source.indexOf("function portalLearningHome()"),source.indexOf("function attachPortalAccount()"))
 const actions=[],buttons=[]
 const viewport={querySelectorAll:()=>buttons}
 const build=Function("viewport","navigate","window","location","history","T",`
  const labels={learn:["学习","လေ့လာရန်"]},saved=new Set([7]),byId=new Map([[7,{kind:"phrases"}]])
  const legacyWordFavoriteCount=()=>3,groupBy=()=>({title:"test"}),titleFor=g=>g.title,escapeHTML=s=>s,svg=()=>""
  ${render}
  portalLearningHome()`)
 for(const id of ["words","phrases","grammar","pinyin","practice","translate"])buttons.push({dataset:{portalLearn:id},classList:{contains:()=>false}})
 buttons.push({dataset:{portalLearn:"words"},classList:{contains:()=>true}})
 const run=(lang,history)=>build(viewport,(...a)=>actions.push(a),{parent:{postMessage:m=>actions.push([m.action])}},{origin:"https://localhost"},history,(...v)=>v[lang])
 run(0,{})
 for(const label of ["生词","日常高频短句","8000 句","语法与句型","拼音学习","练习题","翻译","收藏的生词","收藏的短句"])assert.ok(viewport.innerHTML.includes(label))
 assert.doesNotMatch(viewport.innerHTML,/Cloudflare|进入学习社区|href="\/topics"/)
 assert.ok(viewport.innerHTML.indexOf('class="home-saves"')<viewport.innerHTML.indexOf('class="home-books"'))
 assert.ok(viewport.innerHTML.indexOf('class="home-books"')<viewport.innerHTML.indexOf('class="home-tools"'))
 assert.match(viewport.innerHTML,/data-favorite-kind="words".*?<b>3<\/b>/)
 assert.match(viewport.innerHTML,/data-favorite-kind="phrases".*?<b>1<\/b>/)
 run(1,{words:{at:3,group:"a"},phrases:{at:5,group:"b"}})
 assert.match(viewport.innerHTML,/ဝါကျ ၈၀၀၀/)
 for(const button of buttons)button.onclick()
 assert.deepEqual(actions,[["words"],["phrases"],["grammar"],["words","pinyin-initials"],["practice"],["translator"],["phrases","b"]])
})

test("primary nav, local speech and compact online marks",async()=>{
 const {showPortalNav}=await import("../lib/portal-navigation.ts")
 for(const [path,hash,search] of [["/","#learn",""],["/","#me",""],["/topics","",""],["/partners","",""],["/direct","",""],["/user/messages","",""]])assert.equal(showPortalNav(path,hash,search),true)
 for(const [path,hash,search] of [["/","#practice",""],["/","#words",""],["/","#grammar",""],["/","#phrases",""],["/","#me/saved-words",""],["/","#learn","?view=teacher"],["/","#learn","?view=translate"],["/direct","","?peer=123"],["/partners","","?edit=1"],["/topic/100","",""],["/user/profile","",""],["/reader/","",""]])assert.equal(showPortalNav(path,hash,search),false)
 const {readFile}=await import("node:fs/promises")
 const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8")
 const [flag,direct,translator,practice,html,background]=await Promise.all(["components/common/flag-avatar.tsx","app/routes/direct.tsx","components/translator.tsx","learning-static/scene-practice.js","learning-static/index.html","components/chat-background.tsx"].map(read))
 assert.match(flag,/online&&<span[^>]*conic-gradient/)
 assert.match(flag,/online&&<span[^>]*bg-emerald-500/)
 assert.match(flag,/online\?"-bottom-0.5 -left-1/)
 assert.match(direct,/<Avatar user=\{user\} active=\{active\}/)
 assert.doesNotMatch(direct,/bg-background\/75/)
 assert.match(direct,/pointer-events-none[^"]*backdrop-blur/)
 assert.doesNotMatch(translator+practice,/webkitSpeechRecognition|Google \/ Web Speech|window\.SpeechRecognition/)
 assert.match(practice,/new Worker\('\/tiny-asr\.worker\.js'/)
 assert.equal(localLearningPath("/tiny-asr.worker.js"),"/tiny-asr.worker.js")
 assert.match(html,/fetch\('\/api\/direct\/partner'/)
 assert.match(background,/localStorage\.setItem/)
 assert.doesNotMatch(background,/fetch\(|apiFetch|FormData/)
 const {portalText}=await import("../lib/i18n/portal-text.ts")
 assert.notEqual(portalText("my-MM","聊天背景"),"聊天背景")
})

test("silent audio unlock cannot complete the real utterance",async()=>{
 const {readFile}=await import("node:fs/promises")
 const source=await readFile("learning-static/libretts.js","utf8")
 let audio,release
 const pending=new Promise(resolve=>{release=resolve})
 const window={navigator:{userActivation:{isActive:true}},location:{protocol:"https:",href:"https://example.org/"},
 Audio:class{constructor(){audio=this}setAttribute(){}play(){return Promise.resolve()}pause(){}removeAttribute(){}load(){}},
 fetch:()=>pending}
 new Function("window",source)(window)
 window.TalkamiLibreTTS.save({voice:"zh-CN-XiaoyouNeural"})
 const playback=window.TalkamiLibreTTS.play("我也想去。")
 try{
   assert.match(audio.src,/^data:audio/)
   assert.equal(audio.onended,null)
   release({ok:false,status:503})
   await new Promise(resolve=>setImmediate(resolve))
   assert.match(audio.src,/^https:/)
   audio.onended()
   assert.equal(await playback.done,true)
 }finally{playback.cancel()}
})

test("teacher voice speed applies to one utterance without changing study settings",async()=>{
 const {readFile}=await import("node:fs/promises")
 const source=await readFile("learning-static/libretts.js","utf8")
 let audio
 const window={navigator:{},location:{protocol:"https:",href:"https://example.org/"},
 Audio:class{constructor(){audio=this}setAttribute(){}play(){return Promise.resolve()}pause(){}removeAttribute(){}load(){}},
 fetch:async()=>({ok:false,status:503})}
 new Function("window",source)(window)
 const engine=window.TalkamiLibreTTS
 engine.save({voice:"zh-CN-XiaoyouNeural",rate:-20})
 for(const speed of [20,undefined]){
   const playback=engine.play("你好。",undefined,undefined,speed)
   try{
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(new URL(audio.src).searchParams.get("r"),String(speed??-20))
    assert.equal(engine.load().rate,-20)
   }finally{playback.cancel()}
 }
})
