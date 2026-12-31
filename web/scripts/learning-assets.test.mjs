import test from "node:test"
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { mkdtemp, writeFile, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"
import { learningOrigin, remoteLearningPath, localLearningPath, serveLearning } from "./learning-assets.mjs"

test("only public learning resources can reach the upstream",()=>{
  assert.equal(localLearningPath("/"),"/index.html")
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
  assert.equal(await (await fetch(base+"/")).text(),"LEARNING")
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

test("bundled home and forum expose all five portal tabs", async () => {
  const { readFile } = await import("node:fs/promises")
  const html = await readFile(new URL("../learning-static/index.html", import.meta.url), "utf8")
  const nav = await readFile(new URL("../components/layout/portal-nav.tsx", import.meta.url), "utf8")
  const root = await readFile(new URL("../app/root.tsx", import.meta.url), "utf8")
  assert.match(html, /id="bottom-nav"/)
  assert.match(html, /src="\/talkami-portal-config\.js"/)
  assert.match(root, /portal: true/)
  for (const [id, label, href] of [["learn","学习","/#learn"],["practice","练习","/#practice"],["classroom","课堂","/topics"],["messages","消息","/direct"],["me","我的","/#me"]]) {
    assert.ok(html.includes("['" + id + "','" + label + "',"), id)
    assert.ok(nav.includes('id: "' + id + '", label: "' + label + '", href: "' + href + '"'), id)
  }
})
