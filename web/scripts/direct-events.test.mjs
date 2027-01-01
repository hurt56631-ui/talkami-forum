import test from "node:test"
import assert from "node:assert/strict"
import { boundedRead, createDirectEvents, serialSync } from "../components/direct-events.ts"
import { applyPresence, createPartnerViews, mergePartnerPage, presenceDelay } from "../components/partner-presence.ts"
import { createChatGroupObservers } from "../components/chat-group-observers.ts"
import { CHAT_WINDOW_LIMIT, slideHistoryWindow, atLatest, mergeHistoryRows } from "../components/chat-history-window.ts"
import { createTextOutbox, prepareSend } from "../components/direct-send.ts"

function browser(t) {
  t.mock.timers.enable({apis:["setTimeout","setInterval","Date"], now:100000})
  const streams=[]
  class Source extends EventTarget {
    readyState=1
    constructor(url){super();this.url=url;assert.equal(url.split("?")[0],"/api/direct/live");streams.push(this)}
    close(){this.readyState=2}
    message(data){this.onmessage({data})}
    pulse(){this.dispatchEvent(new Event("presence"))}
  }
  globalThis.window=Object.assign(new EventTarget(),{EventSource:Source,navigator:{onLine:true},setTimeout,clearTimeout,setInterval,clearInterval})
  globalThis.document=Object.assign(new EventTarget(),{hidden:false})
  t.after(()=>{delete globalThis.window;delete globalThis.document})
  return {streams,tick:ms=>t.mock.timers.tick(ms),hide:hidden=>{
    document.hidden=hidden
    document.dispatchEvent(new Event("visibilitychange"))
  }}
}

test("one stream, burst coalescing, scoped messages, read-only inbox invalidation",t=>{
  const {streams,tick}=browser(t)
  const bus=createDirectEvents()
  let a=0,b=0,inbox=0
  const release=[bus.subscribe({}),bus.subscribe({update:()=>inbox++}),
    bus.subscribe({peer:"a",update:()=>a++}),bus.subscribe({peer:"b",update:()=>b++})]
  assert.equal(streams.length,1)
  const s=streams[0]
  for(let i=0;i<100;i++)s.message("thread:a")
  tick(121)
  assert.deepEqual([a,b,inbox],[1,0,1])
  s.message("read");tick(121)
  assert.deepEqual([a,b,inbox],[1,0,2])
  s.message("thread:b");s.message("thread:a");tick(121)
  assert.deepEqual([a,b,inbox],[2,1,3])
  s.message("update");tick(121)
  assert.deepEqual([a,b,inbox],[3,2,4])
  release[0]();assert.equal(s.readyState,1)
  s.message("update");release.slice(1).forEach(f=>f());tick(121)
  assert.deepEqual([a,b,inbox],[3,2,4])
  assert.equal(s.readyState,2)
})

test("healthy stream avoids history polling, background quiet, reconnect after idle",t=>{
  const {streams,tick,hide}=browser(t)
  let queries=0,pulses=0
  const stop=createDirectEvents().subscribe({update:()=>queries++,presence:()=>pulses++})
  for(let i=0;i<12;i++){tick(25000);streams[0].pulse()}
  tick(200)
  assert.equal(queries,0)
  assert.ok(pulses>0&&pulses<=5)
  hide(true);streams[0].message("update");tick(30010);tick(200)
  assert.equal(queries,0)
  assert.equal(streams[0].readyState,2)
  hide(false);window.dispatchEvent(new Event("online"));streams[1].message("update");tick(121)
  assert.equal(queries,1)
  streams[0].message("update");tick(121);assert.equal(queries,1)
  streams[1].close();tick(30000);tick(121)
  assert.equal(streams.length,3);assert.equal(queries,2)
  stop()
})

test("silent connections restart and absent SSE falls back to a single timer",t=>{
  const {streams,tick}=browser(t)
  const bus=createDirectEvents()
  let updates=0
  let stop=bus.subscribe({update:()=>updates++})
  for(let i=0;i<3;i++)tick(30000)
  tick(121)
  assert.equal(streams.length,2)
  assert.equal(updates,1)
  stop()
  window.EventSource=undefined
  stop=bus.subscribe({update:()=>updates++})
  tick(30000);tick(121)
  assert.equal(updates,2)
  stop();tick(30000);tick(121)
  assert.equal(updates,2)
})

test("slow history requests finish before one trailing sync; navigation aborts",async()=>{
  let resolve,signal,started=0
  const task=serialSync(s=>new Promise(done=>{started++;resolve=done;signal=s}))
  const work=task.request()
  for(let i=0;i<100;i++)void task.request()
  assert.equal(started,1)
  resolve();await Promise.resolve()
  assert.equal(started,2)
  void task.request();task.dispose()
  assert.ok(signal.aborted)
  resolve();await work
  assert.equal(started,2)
})

test("10k partner list updates only requested rows, clears hidden states and ignores stale positions",()=>{
  const rows=Array.from({length:10000},(_,i)=>({user:{id:String(i)},presence:{online:true}}))
  const ids=["800","801","802"]
  const data={"800":{online:true},"801":{online:false,lastActive:1234}}
  assert.equal(applyPresence(rows,800,["800"],data,false),rows)
  assert.equal(applyPresence(rows,200,ids,data,false),rows)
  const next=applyPresence(rows,800,ids,data,false)
  assert.equal(next[800],rows[800])
  assert.equal(next[801].presence.lastActive,1234)
  assert.equal(next[802].presence,undefined)
  assert.equal(next[803],rows[803])
  const online=applyPresence(rows,800,ids,data,true)
  assert.equal(online.length,9998)
  assert.equal(online[801],rows[803])
})

test("offline closes the stream and suppresses fallback traffic until reconnect",t=>{
 const {streams,tick}=browser(t)
 let updates=0,pulses=0
 const stop=createDirectEvents().subscribe({update:()=>updates++,presence:()=>pulses++})
 window.navigator.onLine=false
 window.dispatchEvent(new Event("offline"))
 assert.equal(streams[0].readyState,2)
 tick(180000);tick(121)
 assert.equal(streams.length,1)
 assert.deepEqual([updates,pulses],[0,0])
 window.navigator.onLine=true
 window.dispatchEvent(new Event("online"))
 streams[1].message("update");tick(121)
 assert.equal(streams.length,2)
 assert.equal(updates,1)
 stop()
})

test("large chat shares native observers and releases every group",t=>{
 const intersections=[],resizes=[]
 class Observer {
  constructor(callback){this.callback=callback;this.nodes=new Set();this.closed=false}
  observe(el){this.nodes.add(el)}
  unobserve(el){this.nodes.delete(el)}
  disconnect(){this.nodes.clear();this.closed=true}
 }
 globalThis.IntersectionObserver=class extends Observer {constructor(cb){super(cb);intersections.push(this)}}
 globalThis.ResizeObserver=class extends Observer {constructor(cb){super(cb);resizes.push(this)}}
 t.after(()=>{delete globalThis.IntersectionObserver;delete globalThis.ResizeObserver})
 const registry=createChatGroupObservers()
 const nodes=Array.from({length:1000},()=>({}))
 let near=0,changed=0
 const release=nodes.map(el=>registry.watchIntersection(el,visible=>{if(visible)near++}))
 const releaseSizes=nodes.slice(0,25).map(el=>registry.watchResize(el,()=>changed++))
 assert.equal(intersections.length,1)
 assert.equal(resizes.length,1)
 assert.equal(intersections[0].nodes.size,1000)
 intersections[0].callback([{target:nodes[999],isIntersecting:true}])
 resizes[0].callback([{target:nodes[10]}])
 assert.deepEqual([near,changed],[1,1])
 release[999]()
 intersections[0].callback([{target:nodes[999],isIntersecting:true}])
 assert.equal(near,1)
 release.slice(0,999).forEach(fn=>fn())
 releaseSizes.forEach(fn=>fn())
 assert.equal(intersections[0].closed,true)
 assert.equal(resizes[0].closed,true)
})

test("a long conversation slides backwards and forwards without retaining thousands of messages",()=>{
 const all=Array.from({length:10000},(_,i)=>({id:(i+1)*7,text:"message "+i}))
 const last=all.at(-1).id
 let rows=all.slice(-50)
 assert.ok(atLatest(rows,last))
 for(let i=9950;i>0;i-=20){
  const earlier=all.slice(Math.max(0,i-20),i)
  const next=slideHistoryWindow(rows,earlier,"older")
  rows=next.rows
  assert.ok(rows.length<=CHAT_WINDOW_LIMIT)
  assert.equal(rows[0].id,earlier[0].id)
  assert.ok(rows.every((row,j)=>j===0||row.id-rows[j-1].id===7))
 }
 assert.equal(rows[0].id,7)
 assert.equal(atLatest(rows,last),false)
 for(let i=rows.at(-1).id/7;i<all.length;i+=50){
  const newer=all.slice(i,i+50)
  const next=slideHistoryWindow(rows,newer,"newer")
  rows=next.rows
  assert.ok(rows.length<=CHAT_WINDOW_LIMIT)
  assert.equal(rows.at(-1).id,newer.at(-1).id)
  assert.ok(rows.every((row,j)=>j===0||row.id-rows[j-1].id===7))
 }
 assert.ok(atLatest(rows,last))
 assert.equal(rows.length,CHAT_WINDOW_LIMIT)
})
test("live merge can preserve the older reading window without jumping to the tail",()=>{
 const rows=Array.from({length:CHAT_WINDOW_LIMIT},(_,i)=>({id:i+1}))
 const incoming=[{id:300},{id:301},{id:302}]
 const reading=slideHistoryWindow(rows,incoming,"older")
 assert.deepEqual(reading.rows,rows)
 assert.equal(reading.trimmed,true)
 assert.equal(atLatest(reading.rows,302),false)
 const latest=slideHistoryWindow(rows,incoming,"newer")
 assert.equal(latest.rows[0].id,3)
 assert.equal(latest.rows.at(-1).id,302)
 assert.equal(atLatest(latest.rows,302),true)
 assert.equal(mergeHistoryRows(rows,[]),rows)
})
test("chat server metadata mode bypasses the history query and drafts remain tab-memory only",async()=>{
 const {readFile}=await import("node:fs/promises")
 const route=await readFile(new URL("../app/routes/direct.tsx",import.meta.url),"utf8")
 const server=await readFile(new URL("../../internal/handlers/api/direct.go",import.meta.url),"utf8").catch(()=>null)
 assert.match(route,/const drafts=new Map<string,string>/)
 assert.match(route,/cache\.clear\(\);translations\.clear\(\);drafts\.clear\(\)/)
 assert.match(route,/if\(!atLatest\(page\.rows,page\.last\)\)return/)
 assert.match(route,/history\(0,signal,0,true\)/)
 assert.match(route,/sendLock\.current=true/)
 assert.match(route,/发送结果未确认/)
 // The web Docker test runs before the Go source is copied into its stage.
 if(server){const start=server.indexOf('if c.Query("meta")=="1"');assert.ok(start>=0);assert.ok(start<server.indexOf('q:=db.Select("id","sender","body","mime","sent","client_id","reply_id","recalled").Where("pair',start))}
})

test("unchanged retries reuse the request ID while a new payload gets a new ID",()=>{
 let seed=0
 const random=()=>new Uint8Array(16).fill(++seed)
 const first=prepareSend(undefined,"你好",undefined,random)
 assert.match(first.id,/^[0-9a-f]{32}$/)
 assert.equal(prepareSend(first,"你好",undefined,random),first)
 const edited=prepareSend(first,"你好呀",undefined,random)
 assert.notEqual(edited.id,first.id)
 const audio=new Blob(["voice"])
 const withAudio=prepareSend(edited,"你好呀",audio,random)
 assert.notEqual(withAudio.id,edited.id)
 assert.equal(prepareSend(withAudio,"你好呀",audio,random),withAudio)
 assert.notEqual(prepareSend(withAudio,"你好呀",new Blob(["voice"]),random).id,withAudio.id)
 assert.notEqual(prepareSend(undefined,"你好",undefined,random).id,first.id)
})
test("repeated terminal stream failures back off, fallback remains active",t=>{
 const {streams,tick}=browser(t)
 let count=0
 const stop=createDirectEvents(()=>0.99).subscribe({update:()=>count++})
 streams[0].close();tick(30000);tick(121)
 assert.equal(streams.length,2)
 streams[1].close();tick(30000);tick(121)
 assert.equal(streams.length,2)
 tick(30000);tick(121)
 assert.equal(streams.length,3)
 streams[2].close();tick(30000);tick(121)
 assert.equal(streams.length,3)
 tick(30000);tick(121)
 assert.equal(streams.length,3)
 tick(30000);tick(121)
 assert.equal(streams.length,4)
 assert.ok(count>=4)
 streams[3].message("update");tick(121)
 streams[3].close();tick(30000);tick(121)
 assert.equal(streams.length,5)
 stop()
})

function textSession() {
  const outbox=createTextOutbox()
  outbox.reset("alice")
  const attempt=prepareSend(undefined,"你好，မင်္ဂလာပါ")
  assert.equal(outbox.begin("alice","bob",attempt),true)
  return {outbox,attempt,rows:()=>outbox.get("alice","bob")}
}

test("history before POST resolves the echo and late timeout cannot resurrect it",()=>{
  const {outbox,attempt,rows}=textSession()
  assert.equal(rows()[0].state,"sending")
  assert.equal(outbox.begin("alice","bob",attempt),false)
  outbox.reconcile("alice","bob",[{id:77,mine:false,clientId:attempt.id}])
  outbox.reconcile("alice","eve",[{id:77,mine:true,clientId:attempt.id}])
  assert.equal(rows().length,1)
  outbox.reconcile("alice","bob",[{id:77,mine:true,clientId:attempt.id}])
  assert.equal(rows().length,0)
  assert.equal(outbox.settle("alice","bob",attempt,{error:"timeout"}),false)
  assert.equal(outbox.settle("alice","bob",attempt,{id:77}),false)
  assert.equal(rows().length,0)
})

test("ACK first: two intentionally identical sends survive until their own history rows arrive",()=>{
  const {outbox,attempt,rows}=textSession()
  const repeat=prepareSend(undefined,attempt.text)
  assert.equal(outbox.begin("alice","bob",repeat),false)
  assert.ok(outbox.settle("alice","bob",attempt,{id:101}))
  assert.equal(rows()[0].state,"accepted")
  assert.ok(outbox.begin("alice","bob",repeat))
  outbox.reconcile("alice","bob",[{id:101,mine:true}])
  assert.deepEqual(rows().map(row=>row.attempt),[repeat])
  outbox.reconcile("alice","bob",[{id:500,mine:true,clientId:repeat.id}])
  assert.equal(rows().length,0)
})

test("timeout retains immutable attempt for manual retry, including across resubscription",()=>{
  const {outbox,attempt,rows}=textSession()
  let calls=0
  const stop=outbox.subscribe(()=>calls++)
  outbox.settle("alice","bob",attempt,{error:"timeout"})
  assert.equal(calls,1)
  stop()
  assert.equal(rows()[0].state,"failed")
  assert.equal(rows()[0].attempt,attempt)
  assert.equal(outbox.begin("alice","bob",prepareSend(undefined,attempt.text),true),false)
  assert.ok(outbox.begin("alice","bob",attempt,true))
  assert.equal(outbox.begin("alice","bob",attempt,true),false)
  assert.equal(rows()[0].attempt.id,attempt.id)
  outbox.dismiss("alice","bob",attempt)
  assert.equal(rows().length,1)
  outbox.settle("alice","bob",attempt,{error:"timeout again"})
  outbox.reconcile("alice","bob",[{id:23,mine:true,clientId:attempt.id}])
  assert.equal(rows().length,0)
  assert.equal(calls,1)
})

test("outbox does not retain blobs or expose other accounts' text after switches",()=>{
  const {outbox,attempt,rows}=textSession()
  assert.equal(outbox.get("other","bob").length,0)
  assert.equal(outbox.begin("alice","eve",prepareSend(undefined,"text",new Blob(["voice"]))),false)
  outbox.reset("other")
  assert.equal(rows().length,0)
  assert.equal(outbox.settle("alice","bob",attempt,{error:"late"}),false)
  outbox.reset("alice")
  assert.equal(rows().length,0)
})

test("bounded text outbox never evicts a failed or in-flight message",()=>{
  const {outbox,attempt,rows}=textSession()
  outbox.settle("alice","bob",attempt,{error:"offline"})
  for(let i=1;i<8;i++){
    const next=prepareSend(undefined,"test"+i)
    assert.ok(outbox.begin("alice","bob",next))
    outbox.settle("alice","bob",next,{error:"offline"})
  }
  assert.equal(outbox.begin("alice","bob",prepareSend(undefined,"overflow")),false)
  assert.equal(rows()[0].attempt,attempt)
  outbox.dismiss("alice","bob",attempt)
  assert.ok(outbox.begin("alice","bob",prepareSend(undefined,"replacement")))
  for(let i=1;i<16;i++)assert.ok(outbox.begin("alice","peer"+i,prepareSend(undefined,"new")))
  assert.equal(outbox.begin("alice","too-many",prepareSend(undefined,"extra")),false)
  assert.equal(rows().length,8)
})

test("a confirmed echo older than a reopened history window does not reappear at the bottom",()=>{
  const {outbox,attempt,rows}=textSession()
  outbox.settle("alice","bob",attempt,{id:17})
  const missing=prepareSend(undefined,"another")
  outbox.begin("alice","bob",missing)
  outbox.reconcile("alice","bob",[{id:210,mine:false}])
  assert.deepEqual(rows().map(row=>row.attempt),[missing])
})

// Deterministic Web Locks and BroadcastChannel for lifecycle, packet loss and failover.
function sharedBrowser(t) {
  const env=browser(t)
  const rooms=new Map(), locks=new Map(), frames=[]
  class Channel {
    constructor(name) {
      this.name=name
      if(!rooms.has(name))rooms.set(name,new Set())
      rooms.get(name).add(this)
    }
    postMessage(data) {
      frames.push(data)
      if(this.drop)return
      for(const other of rooms.get(this.name))if(other!==this)other.onmessage?.({data})
    }
    close(){rooms.get(this.name).delete(this)}
  }
  window.isSecureContext=true
  window.BroadcastChannel=Channel
  window.navigator.locks={
    request(name,{signal},callback) {
      const previous=locks.get(name)||Promise.resolve()
      const run=previous.then(()=>signal.aborted ? undefined : callback({name}))
      locks.set(name,run)
      return run
    }
  }
  return {...env,frames,rooms,settle:()=>new Promise(resolve=>setImmediate(resolve))}
}

test("same account shares one stream, peers stay scoped and tab exit promotes one successor",async t=>{
  const {streams,tick,settle,rooms,frames}=sharedBrowser(t)
  const counts=Array(8).fill(0)
  const releases=counts.map((_,i)=>createDirectEvents(Math.random,"one").subscribe({peer:i%2?"a":"b",update:()=>counts[i]++}))
  let other=0
  const stopOther=createDirectEvents(Math.random,"two").subscribe({update:()=>other++})
  await settle()
  assert.deepEqual(streams.map(s=>s.url),["/api/direct/live?account=one","/api/direct/live?account=two"])
  streams[0].message("thread:a");tick(121)
  assert.deepEqual(counts,[0,1,0,1,0,1,0,1])
  assert.equal(other,0)
  assert.deepEqual(Object.keys(frames[0]).sort(),["epoch","offset","scope"])
  streams[0].message("unexpected private payload")
  assert.equal(frames.length,1)
  releases[1]() // pending lock request is cancelled
  releases[0]()
  await settle()
  assert.equal(streams[0].readyState,2)
  assert.equal(streams.length,3)
  streams[0].message("update");tick(121)
  assert.deepEqual(counts,[0,1,0,1,0,1,0,1])
  streams[2].message("update");tick(121)
  assert.deepEqual(counts,[0,1,1,2,1,2,1,2])
  assert.equal(other,0)
  releases.slice(2).forEach(stop=>stop());stopOther()
  await settle()
  assert.ok(streams.every(s=>s.readyState===2))
  assert.ok([...rooms.values()].every(room=>!room.size))
})

test("missing relay frame triggers one catch-up even on a heartbeat; stale duplicates do not",async t=>{
  const {streams,rooms,frames,tick,settle}=sharedBrowser(t)
  let queries=0
  const stop=createDirectEvents(Math.random,"one").subscribe({})
  const release=createDirectEvents(Math.random,"one").subscribe({peer:"a",update:()=>queries++})
  await settle()
  const [leader,follower]=[...rooms.values()][0]
  for(let i=0;i<6;i++){tick(25000);streams[0].pulse()}
  tick(121)
  assert.equal(queries,0)
  assert.equal(streams.length,1)
  leader.drop=true
  streams[0].message("thread:a")
  leader.drop=false
  streams[0].pulse();tick(121)
  assert.equal(queries,1)
  follower.onmessage({data:frames.at(-2)})
  follower.onmessage({data:{epoch:"fake",offset:25,scope:"not a scope"}})
  tick(121)
  assert.equal(queries,1)
  stop();release()
})

test("offline, page cache and visibility cycles release locks and coalesce reconnects",async t=>{
  const {streams,tick,hide,settle}=sharedBrowser(t)
  let updates=0
  const stops=[0,1].map(()=>createDirectEvents(Math.random,"one").subscribe({update:()=>updates++}))
  await settle()
  window.navigator.onLine=false
  window.dispatchEvent(new Event("offline"))
  await settle()
  assert.equal(streams[0].readyState,2)
  window.navigator.onLine=true
  window.dispatchEvent(new Event("online"))
  await settle();streams[1].message("update");tick(121)
  assert.equal(updates,2)
  window.dispatchEvent(new Event("pagehide"))
  window.dispatchEvent(new Event("online"))
  await settle();tick(30000)
  assert.equal(streams.length,2)
  window.dispatchEvent(Object.assign(new Event("pageshow"),{persisted:true}))
  await settle();tick(121)
  assert.equal(streams.length,3)
  hide(true);tick(30001);await settle()
  assert.equal(streams[2].readyState,2)
  hide(false);await settle();tick(121)
  assert.equal(streams.length,4)
  assert.equal(updates,6)
  stops.forEach(stop=>stop())
})

test("denied lock and insecure origins preserve the standalone connection",async t=>{
  const {streams,settle}=sharedBrowser(t)
  window.navigator.locks.request=()=>Promise.reject(new Error("denied"))
  const stop=createDirectEvents(Math.random,"one").subscribe({})
  await settle()
  assert.equal(streams.length,1)
  stop()
  window.isSecureContext=false
  const release=createDirectEvents(Math.random,"two").subscribe({})
  assert.equal(streams.length,2)
  release()
})

test("a stalled leader cannot suppress fallback sync indefinitely",async t=>{
  const {streams,tick,settle}=sharedBrowser(t)
  window.navigator.locks.request=()=>new Promise(()=>{})
  let count=0
  const stop=createDirectEvents(Math.random,"one").subscribe({update:()=>count++})
  await settle()
  assert.equal(streams.length,0)
  tick(90000);tick(121)
  assert.equal(streams.length,1)
  assert.equal(count,1)
  stop()
})

test("a hung read expires and releases one queued sync without cancelling the route",async t=>{
  const {tick}=browser(t)
  let starts=0,expired=0
  const sync=serialSync(async parent=>{
    starts++
    if(starts>1){assert.equal(parent.aborted,false);return}
    await boundedRead(parent,signal=>new Promise(resolve=>{
      signal.addEventListener("abort",()=>{expired++;resolve()},{once:true})
    }))
  })
  const inFlight=sync.request()
  for(let i=0;i<100;i++)void sync.request()
  tick(19999)
  assert.equal(expired,0)
  tick(1)
  await inFlight
  assert.deepEqual([starts,expired],[2,1])
  sync.dispose()
})

test("route cancellation promptly aborts reads and completed reads leave no deadline behind",async t=>{
  const {tick}=browser(t)
  const parent=new AbortController()
  const success=await boundedRead(parent.signal,async s=>s)
  const waiting=boundedRead(parent.signal,s=>new Promise(resolve=>s.addEventListener("abort",()=>resolve(s))))
  parent.abort()
  assert.ok((await waiting).aborted)
  tick(30000)
  assert.equal(success.aborted,false)
})

test("switching partner filters restores the right list, cursor and scroll without extending TTL",()=>{
  const views=createPartnerViews()
  const all={rows:[{user:{id:"1"}}],cursor:"a:5",more:true}
  const online={rows:[{user:{id:"2"}}],cursor:"o:8",more:true}
  views.save("all",all,326,1000)
  views.save("online",online,124,1000)
  const saved=views.restore("all",60000,false)
  assert.equal(saved.page,all)
  assert.equal(saved.page.cursor,"a:5")
  assert.equal(saved.scroll,326)
  views.save("all",saved.page,saved.scroll,saved.at)
  assert.equal(views.restore("online",60000,true),undefined)
  assert.equal(views.restore("all",121000,false),undefined)
})

test("partner filter buffers are bounded and manual refresh discards stale views",()=>{
  const views=createPartnerViews()
  for(let i=0;i<5;i++)views.save(String(i),{rows:[]},0,1000)
  assert.equal(views.restore("0",1100,false),undefined)
  assert.ok(views.restore("1",1100,false))
  views.save("long",{rows:new Array(481)},400,1000)
  assert.equal(views.restore("long",1100,false),undefined)
  views.clear()
  assert.equal(views.restore("2",1100,false),undefined)
})

test("online-to-offline duplicates retain their position and update only affected partner cards",()=>{
  const row=id=>({user:{id},presence:{online:true}})
  const rows=[row("1"),row("2"),row("3")]
  const changed={...rows[1],presence:{online:false}}
  const next=mergePartnerPage(rows,[changed,row("4"),row("4")])
  assert.deepEqual(next.map(r=>r.user.id),["1","2","3","4"])
  assert.equal(next[0],rows[0])
  assert.equal(next[1],changed)
  assert.equal(rows[1].presence.online,true)
  assert.equal(mergePartnerPage(next,[]),next)
})

test("an early partner scroll delays the status lookup instead of skipping it",()=>{
  assert.equal(presenceDelay(10100,10000,0),4900)
  assert.equal(presenceDelay(18500,10000,18000),4500)
  assert.equal(presenceDelay(28000,10000,18000),400)
})

test("offline inbox gaps restart pagination even when the same peers sent newer notes",async()=>{
  const {mergeInbox}=await import("../components/chat-history-window.ts")
  const row=(id,peer=id)=>({user:{id:String(peer)},note:{id}})
  const old={rows:[row(11),row(9),row(5)],more:false}
  const live=Array.from({length:77},(_,i)=>row(1000-i*3,i===1?11:100+i)).concat(old.rows.slice(1))
  let list=mergeInbox(old,{rows:live.slice(0,30),more:true})
  assert.equal(list.more,true)
  assert.equal(list.rows.length,30)
  const stale=mergeInbox(list,{rows:[row(3)],more:false},5)
  assert.equal(stale,list)
  while(list.more) {
    const before=list.rows.at(-1).note.id
    const remaining=live.filter(t=>t.note.id<before)
    list=mergeInbox(list,{rows:remaining.slice(0,30),more:remaining.length>30},before)
  }
  assert.deepEqual(list.rows,live)
})

test("routine inbox updates retain loaded pages without reintroducing stale rows",async()=>{
  const {mergeInbox}=await import("../components/chat-history-window.ts")
  const row=(id,peer=id)=>({user:{id:String(peer)},note:{id}})
  const old={rows:[row(80),row(65),row(60),row(55),row(50)],more:true}
  const page=mergeInbox(old,{rows:[row(95,60),row(80),row(65)],more:true})
  assert.deepEqual(page.rows.map(r=>r.note.id),[95,80,65,55,50])
  assert.equal(page.rows.at(-1),old.rows.at(-1))
  const next=mergeInbox(page,{rows:[row(45,60),row(35)],more:false},50)
  assert.deepEqual(next.rows.map(r=>r.note.id),[95,80,65,55,50,35])
  assert.equal(next.more,false)
  assert.deepEqual(mergeInbox(next,{rows:[],more:false}),{rows:[],more:false})
})

test("appending to 300 messages only invalidates changed groups and their boundaries",async()=>{
  const {groupHistory,sameHistoryGroup}=await import("../components/chat-history-window.ts")
  const note=id=>({id,text:"မင်္ဂလာပါ",mine:id%3===0})
  const rows=Array.from({length:300},(_,i)=>note(i+1))
  const old=groupHistory(rows)
  const window=[...rows.slice(1),note(301)]
  const shifted=groupHistory(window)
  assert.equal(shifted.filter((g,i)=>!sameHistoryGroup(old[i],g)).length,2)
  assert.equal(shifted.at(-1).quick,301)
  assert.equal(shifted[0].next,rows[15])
  assert.equal(shifted[1].previous,rows[14])
  const unchanged=groupHistory(window.slice())
  assert.ok(shifted.every((g,i)=>sameHistoryGroup(g,unchanged[i])))
  const changed=rows.slice()
  changed[80]={...changed[80],text:"edited"}
  assert.equal(sameHistoryGroup(old[5],groupHistory(changed)[5]),false)
  const sparse=[note(1),note(99),{...note(1000),text:""}]
  const end=groupHistory([...sparse,note(1111)])
  assert.deepEqual(end.map(g=>g.quick),[undefined,undefined,undefined,1111])
  assert.equal(sameHistoryGroup(groupHistory(sparse)[0],end[0]),false)
})

test("a failed sync recovers without waiting for another event; a live update supersedes a retry",async t=>{
  const {createReadSync}=await import("../components/direct-events.ts")
  const {tick}=browser(t)
  let reads=0,failed=0
  const task=createReadSync(async()=>{if(++reads===1||reads===3)throw new TypeError("network")},()=>failed++,()=>0)
  await task.request()
  tick(1499);assert.equal(reads,1)
  tick(1);await new Promise(resolve=>setImmediate(resolve))
  assert.equal(reads,2)
  await task.request()
  await task.request()
  tick(30000)
  assert.deepEqual([reads,failed],[4,0])
  task.dispose()
})

test("sync retries are bounded and skip account failures, hidden tabs and disposed routes",async t=>{
  const {createReadSync}=await import("../components/direct-events.ts")
  const {tick,hide}=browser(t)
  let reads=0,failed=0
  let status=503
  const task=createReadSync(async()=>{reads++;throw {status}},()=>failed++,()=>0)
  await task.request()
  for(const delay of [1500,4000,10000,60000]){
    tick(delay);await new Promise(resolve=>setImmediate(resolve))
  }
  assert.deepEqual([reads,failed],[4,1])
  for (status of [401,403,429]) {await task.request();tick(60000)}
  assert.deepEqual([reads,failed],[7,4])
  status=500
  await task.request()
  hide(true);tick(60000)
  assert.equal(reads,8)
  hide(false);await task.request()
  window.navigator.onLine=false;tick(60000)
  assert.equal(reads,9)
  window.navigator.onLine=true;await task.request()
  task.dispose();tick(60000)
  assert.equal(reads,10)
})

test("inbox coalesces messages and scoped receipts without reloading the open chat",t=>{
  const {streams,tick}=browser(t)
  const bus=createDirectEvents(),calls=[]
  let chat=0
  const off=bus.subscribe({inbox:ids=>calls.push(ids)})
  const stop=bus.subscribe({peer:"a",update:()=>chat++})
  const event=s=>streams[0].message(s)
  event("read:a");event("thread:b");event("thread:b");tick(121)
  assert.deepEqual(calls,[["a","b"]])
  assert.equal(chat,0)
  event("thread:a");event("update");tick(121)
  assert.equal(chat,1)
  assert.equal(calls[1],undefined)
  for(let i=0;i<13;i++)event("thread:"+i)
  tick(121)
  assert.equal(calls[2],undefined)
  event("read");tick(121)
  assert.equal(calls.length,4)
  assert.equal(calls[3],undefined)
  stop();off()
})

test("queued inbox refresh keeps the failed scope and full refresh takes priority",async()=>{
  const {createInboxChanges}=await import("../components/direct-events.ts")
  const changes=createInboxChanges()
  changes.add(["a"])
  const failed=changes.take()
  changes.add(["b","a"])
  changes.add(failed)
  assert.deepEqual(changes.take(),["b","a"])
  changes.add(["c"]);changes.add();changes.add(["d"])
  assert.equal(changes.take(),undefined)
  changes.add(["e"])
  assert.deepEqual(changes.take(),["e"])
})

test("scoped inbox updates preserve pagination, receipts, ordering and newer versions",async()=>{
  const {patchInbox,mergeInbox}=await import("../components/chat-history-window.ts")
  const row=(id,peer,unread=1)=>({user:{id:peer},note:{id},unread})
  const old={rows:[row(50,"a"),row(40,"b"),row(30,"c")],more:true}
  assert.equal(patchInbox(old,[row(5,"z",0)]),old)
  const next=patchInbox(old,[row(80,"b"),row(70,"d"),row(30,"c",0),row(5,"z",0)])
  assert.deepEqual(next.rows.map(r=>r.note.id),[80,70,50,30])
  assert.equal(next.rows[2],old.rows[0])
  assert.equal(next.rows.at(-1).unread,0)
  assert.equal(next.more,true)
  assert.deepEqual(patchInbox(next,[row(60,"b")]),next)
  const tail=mergeInbox(next,{rows:[row(20,"d"),row(5,"z",0)],more:false},30)
  assert.deepEqual(tail.rows.map(r=>r.note.id),[80,70,50,30,5])
})

test("active peer runs early while bursts retain one trailing sync and one inbox refresh",t=>{
  const {streams,tick}=browser(t)
  const bus=createDirectEvents()
  let chat=0,inbox=0
  const stop=bus.subscribe({peer:"a",update:()=>chat++})
  const release=bus.subscribe({inbox:()=>inbox++})
  for(let i=0;i<100;i++)streams[0].message("thread:a")
  tick(15);assert.equal(chat,0)
  tick(1);assert.deepEqual([chat,inbox],[1,0])
  for(let i=0;i<100;i++)streams[0].message("thread:a")
  tick(100);assert.equal(chat,1)
  tick(5);assert.deepEqual([chat,inbox],[2,1])
  streams[0].message("thread:a")
  tick(16);assert.equal(chat,3)
  tick(105);assert.deepEqual([chat,inbox],[3,2])
  stop();release()
})

test("fast chat timer respects offline, route disposal and a generic resync",t=>{
  const {streams,tick}=browser(t)
  const bus=createDirectEvents()
  let reads=0
  const stop=bus.subscribe({peer:"a",update:()=>reads++})
  streams[0].message("thread:a");streams[0].message("update")
  tick(20);assert.equal(reads,0)
  tick(101);assert.equal(reads,1)
  streams[0].message("thread:a")
  window.navigator.onLine=false;window.dispatchEvent(new Event("offline"))
  tick(200);assert.equal(reads,1)
  window.navigator.onLine=true;bus.invalidate("thread:a")
  stop();tick(200);assert.equal(reads,1)
})

test("call frames reach the signed-in account without refreshing history",t=>{
 const {streams,tick}=browser(t)
 const bus=createDirectEvents(Math.random,"accountA")
 let received,updates=0
 window.addEventListener("rtc-signal",e=>{received=e.detail})
 const stop=bus.subscribe({update:()=>updates++})
 tick(1000)
 const initial=updates
 streams[0].dispatchEvent(new MessageEvent("call",{data:"packet"}))
 tick(1000)
 assert.deepEqual(received,{account:"accountA",raw:"packet"})
 assert.equal(updates,initial)
 stop()
})
