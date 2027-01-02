import test from "node:test"
import assert from "node:assert/strict"
import {endpoint,request,gateway,model} from "../components/teacher-chat.ts"

test("teacher works without course globals and handles fragmented SSE",async t=>{
 const bytes=new TextEncoder().encode('data: {"choices":[{"delta":{"content":"<think>hidden</think>你好"}}]}\r\n\r\ndata: [DONE]\n\n')
 t.mock.method(globalThis,"fetch",(url,init)=>{
 assert.equal(url,gateway+"/chat/completions")
 assert.equal(init.headers.has("authorization"),false)
 return new Response(new ReadableStream({start(c){for(const b of bytes)c.enqueue(Uint8Array.of(b));c.close()}}),{headers:{"content-type":"text/event-stream"}})
 })
 const result=await request({base:gateway,model,key:"unused",custom:false,stream:true},[],new AbortController().signal,v=>assert.equal(v,"你好"))
 assert.equal(result.text,"你好")
})
test("custom URL is HTTPS only, normalized and credential-free",()=>{
 assert.equal(endpoint("http://example.com"),"")
 assert.equal(endpoint("https://a:b@example.com"),"")
 assert.equal(endpoint("https://example.com/v1/chat/completions/"),"https://example.com/v1")
})

test("catalog never passes API credentials and filters paid or non-text models",async t=>{
 const {freeModels}=await import("../components/teacher-chat.ts")
 t.mock.method(globalThis,"fetch",(url,opts)=>{
 assert.equal(url,gateway+"/models")
 assert.equal(opts.credentials,"omit")
 assert.equal(opts.headers,undefined)
 return Response.json({data:[{id:"base"},{id:"foo/a:free"},{id:"foo/a:free"},{id:"foo/b:free",pricing:{prompt:"0.02"}},{id:"images:free",architecture:{output_modalities:["image"]}}]})
 })
 assert.deepEqual(await freeModels(new AbortController().signal),["foo/a:free"])
})
test("rate limit is surfaced without an automatic second request",async t=>{
 const fn=t.mock.method(globalThis,"fetch",()=>new Response("",{status:429}))
 await assert.rejects(request({base:gateway,model,key:"",custom:false,stream:true},[],new AbortController().signal,()=>{}),{status:429})
 assert.equal(fn.mock.callCount(),1)
})
