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
  await cancelled
  const after=await loadCachedTopicFeed(async()=>data(["not-cancelled"]))
  assert.deepEqual(after.topics.results.map(x=>x.id),["not-cancelled"])
  setTopicFeedScope(null)
})
