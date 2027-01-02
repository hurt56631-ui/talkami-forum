import test from "node:test"
import assert from "node:assert/strict"
import { setTopicFeedScope, invalidateTopicFeed, topicFeedTicket, loadCachedTopicFeed, rememberTopicPages, restoreTopicPages } from "../lib/topic-feed-cache.ts"

const page = (ids, cursor="c1", hasMore=true) => ({ results: ids.map(id => ({ id })), cursor, hasMore })
const data = (ids, cursor) => ({ topics: page(ids,cursor), categories: [] })

test("first page cache is short lived and never reused across accounts or mutations", async () => {
  let calls=0
  const load=async()=>{calls++; return data(["a"])}
  setTopicFeedScope("alice")
  const a=await loadCachedTopicFeed(load)
  assert.equal(await loadCachedTopicFeed(load),a)
  assert.equal(calls,1)
  const original=Date.now
  try {
    const at=Date.now()
    Date.now=()=>at+16000
    await loadCachedTopicFeed(load)
    assert.equal(calls,2)
  } finally { Date.now=original }
  invalidateTopicFeed()
  await loadCachedTopicFeed(load)
  assert.equal(calls,3)
  setTopicFeedScope("bob")
  await loadCachedTopicFeed(load)
  assert.equal(calls,4)
  setTopicFeedScope(null)
  await loadCachedTopicFeed(load); await loadCachedTopicFeed(load)
  assert.equal(calls,6)
})

test("return to feed preserves the tail only when the first page still matches",async()=>{
  setTopicFeedScope("alice")
  const ticket=topicFeedTicket("alice")
  const top=page(["a","b"])
  rememberTopicPages(ticket,top,{items:page(["a","b","c","d"]).results,cursor:"c2",hasMore:true})
  const refreshed={...top,results:[{id:"a",liked:true},{id:"b"}]}
  const restored=restoreTopicPages(ticket,refreshed)
  assert.deepEqual(restored.items.map(x=>x.id),["a","b","c","d"])
  assert.equal(restored.items[0].liked,true)
  assert.equal(restored.cursor,"c2")
  assert.deepEqual(restoreTopicPages(ticket,page(["z","a"])).items.map(x=>x.id),["z","a"])
  assert.deepEqual(restoreTopicPages(ticket,page(["a","b"],"new")).items.map(x=>x.id),["a","b"])
  rememberTopicPages(ticket,top,{items:Array.from({length:161},(_,i)=>({id:String(i)})),cursor:"long",hasMore:true})
  assert.equal(restoreTopicPages(ticket,top).items.length,2)
  rememberTopicPages(ticket,top,restored)
  const original=Date.now
  try {
    const at=Date.now()
    Date.now=()=>at+121000
    assert.equal(restoreTopicPages(ticket,top).items.length,2)
  } finally { Date.now=original }
  setTopicFeedScope("bob")
  rememberTopicPages(ticket,top,restored)
  assert.equal(restoreTopicPages(topicFeedTicket("bob"),top).items.length,2)
})

test("in-flight responses cannot refill an invalidated or switched-account cache",async()=>{
  setTopicFeedScope("alice")
  let finish
  const pending=loadCachedTopicFeed(()=>new Promise(resolve=>{finish=resolve}))
  setTopicFeedScope("bob")
  finish(data(["private-old"]))
  await pending
  let calls=0
  const next=await loadCachedTopicFeed(async()=>{calls++;return data(["fresh"])})
  assert.equal(calls,1)
  assert.deepEqual(next.topics.results.map(x=>x.id),["fresh"])
  const ctrl=new AbortController()
  invalidateTopicFeed()
  const cancelled=loadCachedTopicFeed(async()=>{ctrl.abort();return data(["cancelled"])},ctrl.signal)
  await assert.rejects(cancelled,{name:"AbortError"})
  const after=await loadCachedTopicFeed(async()=>data(["not-cancelled"]))
  assert.deepEqual(after.topics.results.map(x=>x.id),["not-cancelled"])
  setTopicFeedScope(null)
})

test("a burst of navigations shares one request, cancelled readers cannot abort the survivors",async()=>{
  setTopicFeedScope("shared")
  let finish,requestSignal,calls=0
  const load=signal=>{calls++;requestSignal=signal;return new Promise(resolve=>{finish=resolve})}
  const a=new AbortController()
  const cancelled=loadCachedTopicFeed(load,a.signal)
  const others=Array.from({length:50},()=>loadCachedTopicFeed(load))
  a.abort()
  await assert.rejects(cancelled,{name:"AbortError"})
  assert.equal(requestSignal.aborted,false)
  finish(data(["live"]))
  const results=await Promise.all(others)
  assert.equal(calls,1)
  assert.ok(results.every(result=>result===results[0]))
  setTopicFeedScope(null)
})

test("last consumer cancellation frees HTTP and late responses cannot replace a newer flight",async()=>{
  setTopicFeedScope("cancel")
  let finish,requestSignal
  const load=signal=>{requestSignal=signal;return new Promise(resolve=>{finish=resolve})}
  const a=new AbortController()
  const cancelled=loadCachedTopicFeed(load,a.signal)
  a.abort()
  await assert.rejects(cancelled,{name:"AbortError"})
  assert.equal(requestSignal.aborted,true)
  const fresh=await loadCachedTopicFeed(async()=>data(["fresh"]))
  finish(data(["late"]))
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(await loadCachedTopicFeed(load),fresh)
  setTopicFeedScope(null)
})

test("failed loads can be retried and an old flight cannot cross an account boundary",async()=>{
  setTopicFeedScope("a")
  await assert.rejects(loadCachedTopicFeed(async()=>{throw Error("offline")}))
  let finish
  const pending=loadCachedTopicFeed(()=>new Promise(resolve=>{finish=resolve}))
  setTopicFeedScope("b")
  const next=await loadCachedTopicFeed(async()=>data(["b"]))
  finish(data(["a"]))
  await pending
  assert.equal(await loadCachedTopicFeed(async()=>data(["unused"])),next)
  setTopicFeedScope(null)
})

test("one storage listener handles 1000 posts and only updates the affected rows",async t=>{
  const {createTopicReadStore}=await import("../lib/topic-read-store.ts")
  let reads=0,added=0,removed=0
  const values=new Map()
  const events=new EventTarget()
  globalThis.window={
    addEventListener(...args){added++;events.addEventListener(...args)},
    removeEventListener(...args){removed++;events.removeEventListener(...args)}
  }
  globalThis.localStorage={getItem:k=>{reads++;return values.get(k)},setItem:(k,v)=>values.set(k,v)}
  t.after(()=>{delete globalThis.window;delete globalThis.localStorage})
  const store=createTopicReadStore()
  const changes=[]
  const stop=Array.from({length:1000},(_,i)=>store.subscribe("me",String(i),()=>changes.push(i)))
  for(let i=0;i<1000;i++)assert.equal(store.has("me",String(i)),false)
  assert.equal(added,1)
  assert.equal(reads,1)
  store.mark("me",6);store.mark("me",6)
  assert.deepEqual(changes,[6])
  values.set("talkami:read-topics:me",'["6","91"]')
  events.dispatchEvent(Object.assign(new Event("storage"),{key:"talkami:read-topics:me"}))
  assert.equal(reads,2)
  assert.deepEqual(changes,[6,91])
  values.clear()
  events.dispatchEvent(Object.assign(new Event("storage"),{key:null}))
  assert.deepEqual(changes,[6,91,6,91])
  stop.forEach(fn=>fn())
  assert.equal(removed,1)
})

test("read markers work in memory with storage disabled and never cross account IDs",async t=>{
  const {createTopicReadStore}=await import("../lib/topic-read-store.ts")
  globalThis.localStorage={getItem(){throw Error("blocked")},setItem(){throw Error("blocked")}}
  t.after(()=>{delete globalThis.localStorage})
  const store=createTopicReadStore()
  store.mark("a",1);store.mark("a",2)
  assert.equal(store.has("a","1"),true)
  assert.equal(store.has("a","2"),true)
  assert.equal(store.has("b","1"),false)
  for(let i=3;i<=1001;i++)store.mark("a",i)
  assert.equal(store.has("a","1"),false)
  assert.equal(store.has("a","2"),true)
})

test("one resize observer preserves individual row heights and releases detached cards",async t=>{
  const {createTopicLayout}=await import("../components/topic/topic-layout.ts")
  const layout=createTopicLayout()
  assert.equal(layout.watch({style:{}}),undefined)
  let observers=0,disconnects=0,measure
  const watched=new Set()
  globalThis.ResizeObserver=class {
    constructor(callback){observers++;measure=callback}
    observe(el){watched.add(el)}
    unobserve(el){watched.delete(el)}
    disconnect(){disconnects++}
  }
  t.after(()=>{delete globalThis.ResizeObserver})
  const rows=Array.from({length:1000},()=>({style:{
    contentVisibility:"",containIntrinsicHeight:"",
    removeProperty(key){this[key==="content-visibility"?"contentVisibility":"containIntrinsicHeight"]=""}
  }}))
  const stop=rows.map(row=>layout.watch(row))
  assert.equal(observers,1)
  assert.equal(watched.size,1000)
  assert.ok(rows.every(r=>!r.style.contentVisibility))
  measure(rows.map((target,i)=>({target,contentRect:{width:368,height:90.5+i%480}})))
  assert.ok(rows.every((r,i)=>r.style.containIntrinsicHeight==="auto "+(90.5+i%480)+"px"))
  const target=rows[0]
  measure([{target,contentRect:{width:720,height:90.5}}])
  assert.equal(target.style.contentVisibility,"")
  measure([{target,contentRect:{width:720,height:54}}])
  assert.equal(target.style.containIntrinsicHeight,"auto 54px")
  assert.equal(rows[1].style.containIntrinsicHeight,"auto 91.5px")
  stop.forEach(fn=>fn())
  assert.equal(watched.size,0)
  assert.equal(disconnects,1)
  measure([{target,contentRect:{width:720,height:87}}])
  assert.equal(target.style.contentVisibility,"")
})

test("feed restoration treats compound zero-time cursors as opaque strings",()=>{
  setTopicFeedScope("viewer")
  const ticket=topicFeedTicket("viewer")
  const first=page(["a","b"],"0:42")
  rememberTopicPages(ticket,first,{items:page(["a","b","c","d"]).results,cursor:"0:40",hasMore:true})
  assert.equal(restoreTopicPages(ticket,first).cursor,"0:40")
  assert.equal(restoreTopicPages(ticket,{...first,cursor:"0:41"}).cursor,"0:41")
  setTopicFeedScope(null)
})

test("read state follows reply timestamps without regressing on stale pages",async t=>{
  const {createTopicReadStore}=await import("../lib/topic-read-store.ts")
  let raw='["old"]'
  globalThis.localStorage={getItem:()=>raw,setItem:(_,v)=>{raw=v}}
  t.after(()=>{delete globalThis.localStorage})
  const store=createTopicReadStore()
  assert.equal(store.legacy("me","old"),true)
  store.mark("me","old",100)
  assert.equal(store.has("me","old",101),false)
  store.mark("me","old",101)
  store.mark("me","old",90)
  assert.equal(createTopicReadStore().has("me","old",101),true)
  assert.equal(createTopicReadStore().has("me","old",102),false)
})
