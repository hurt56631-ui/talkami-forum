import test from "node:test"
import assert from "node:assert/strict"
import {speechQueue} from "../components/teacher-speech.ts"

test("stream starts before finish, serializes speech and never repeats a prefix",async()=>{
 const spoken=[]
 let end
 const q=speechQueue({play(s){
   spoken.push(s)
   return {done:new Promise(resolve=>end=resolve),cancel(){}}
 }},new AbortController().signal,()=>{})
 q.push("你好")
 q.push("你好。今天")
 q.push("你好。今天好吗？")
 await new Promise(setImmediate)
 assert.deepEqual(spoken,["你好。"])
 end(true)
 await new Promise(setImmediate)
 assert.deepEqual(spoken,["你好。","今天好吗？"])
 end(true)
 const done=q.finish("你好。今天好吗？再见")
 await new Promise(setImmediate)
 end(true)
 assert.equal(await done,true)
 assert.deepEqual(spoken,["你好。","今天好吗？","再见"])
})

test("interrupt cancels current audio and skips queued sentences",async()=>{
 const ctrl=new AbortController()
 let count=0,stop
 const q=speechQueue({play(){
   count++
   return {done:new Promise(resolve=>stop=resolve),cancel:()=>stop(false)}
 }},ctrl.signal,()=>{})
 const done=q.finish("第一句。第二句。")
 await new Promise(setImmediate)
 ctrl.abort()
 assert.equal(await done,false)
 assert.equal(count,1)
})
