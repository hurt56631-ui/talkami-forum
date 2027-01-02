// Real Chromium installability test against the production public asset handler.
// The SPA's generated root proves the manifest and registration are present.
import assert from "node:assert/strict"
import {spawn} from "node:child_process"
import {createServer} from "node:http"
import {mkdtemp,readFile,rm} from "node:fs/promises"
import {tmpdir} from "node:os"
import path from "node:path"
import {serveLearning} from "./learning-assets.mjs"

const html=await readFile("build/spa/index.html","utf8")
const manifest=html.match(/<link\s[^>]*rel="manifest"[^>]*>/)?.[0]
assert.match(manifest||"",/href="\/manifest.webmanifest"/)
assert.match(html,/<script[^>]*src="\/pwa.js"/)
let disconnected=false
const server=createServer(async(req,res)=>{
 if(disconnected){req.socket.destroy();return}
 try{
  const url=new URL(req.url,"http://localhost")
  if(await serveLearning(req,res,url,{directory:path.resolve("learning-static"),origin:null}))return
  if(url.pathname==="/api/direct/messages"||url.pathname==="/private-lesson.json"){
   res.writeHead(200,{"Content-Type":"application/json","Cache-Control":"no-store"})
   res.end('{"secret":"fixture-only"}');return
  }
  res.writeHead(200,{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"})
  res.end('<!doctype html><html><head>'+manifest+'<script src="/pwa.js" defer></script></head><body>Online private fixture</body></html>')
 }catch(e){res.writeHead(500).end(String(e))}
})
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve))
const origin="http://127.0.0.1:"+server.address().port
const profile=await mkdtemp(path.join(tmpdir(),"pwa-chromium-"))
const chrome=spawn(process.env.CHROME_BIN||"chromium",["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--disable-background-networking","--no-first-run","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:["ignore","ignore","pipe"]})
let stderr=""
chrome.stderr.on("data",b=>stderr=(stderr+b).slice(-4000))
let socket
async function eventually(fn,ms=20000){
 const until=Date.now()+ms
 let last
 while(Date.now()<until){
  try{const v=await fn();if(v)return v}catch(e){last=e}
  await new Promise(r=>setTimeout(r,200))
 }
 throw Error("Timed out: "+(last||stderr))
}
try{
 const port=await eventually(async()=>Number((await readFile(path.join(profile,"DevToolsActivePort"),"utf8")).split("\n")[0]))
 const targets=await (await fetch("http://127.0.0.1:"+port+"/json/list")).json()
 socket=new WebSocket(targets.find(t=>t.type==="page").webSocketDebuggerUrl)
 await new Promise((resolve,reject)=>{socket.addEventListener("open",resolve,{once:true});socket.addEventListener("error",reject,{once:true})})
 let id=0
 const pending=new Map()
 socket.addEventListener("message",event=>{
  const msg=JSON.parse(event.data),item=pending.get(msg.id)
  if(item){pending.delete(msg.id);msg.error?item.reject(Error(msg.error.message)):item.resolve(msg.result)}
 })
 const cdp=(method,params={})=>new Promise((resolve,reject)=>{
  const call=++id;pending.set(call,{resolve,reject});socket.send(JSON.stringify({id:call,method,params}))
  setTimeout(()=>{if(pending.delete(call))reject(Error("CDP timeout "+method))},15000).unref()
 })
 const evaluate=async expression=>{
  const result=await cdp("Runtime.evaluate",{expression,returnByValue:true,awaitPromise:true})
  if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text)
  return result.result.value
 }
 await cdp("Page.enable")
 await cdp("Network.enable")
 await cdp("Page.navigate",{url:origin+"/"})
 await eventually(()=>evaluate("!!navigator.serviceWorker?.controller && !!window.TalkamiPWA?.state().ready"))
 const errors=await cdp("Page.getInstallabilityErrors")
 assert.deepEqual(errors.installabilityErrors,[])
 console.log("Chrome installability errors: 0")
 await evaluate("Promise.all([fetch('/api/direct/messages'),fetch('/private-lesson.json')]).then(()=>true)")
 const cacheKeys=await evaluate("(async()=>{const cache=await caches.open('talkami-pwa-v1');return (await cache.keys()).map(r=>new URL(r.url).pathname).sort()})()")
 assert.deepEqual(cacheKeys,["/icons/icon-192.png","/icons/icon-512.png","/manifest.webmanifest","/offline.html"])
 // Render the real home template and inline styles without requesting lesson data.
 const shell=await readFile("learning-static/index.html","utf8")
 const styles=[...shell.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(m=>m[1]).join("\n")
 const home=shell.slice(shell.indexOf("function portalLearningHome()"),shell.indexOf("function attachPortalAccount()"))
 const helpers=shell.split("\n").filter(line=>/^(const icons=|Object\.assign\(icons,|const svg=|const labels=|const escapeHTML=)/.test(line)).join("\n")
 for(const width of [320,390,480]){
  await cdp("Emulation.setDeviceMetricsOverride",{width,height:800,deviceScaleFactor:1,mobile:false})
  for(const lang of [0,1]){
   const ok=await evaluate(`(()=>{
    document.body.innerHTML='<main id="app"><div id="viewport" data-page="learn"></div></main>'
    const style=document.createElement("style");style.textContent=${JSON.stringify(styles)};document.head.append(style)
    const viewport=document.querySelector("#viewport"),T=(...v)=>v[${lang}],history={},saved=new Set(),legacyWordFavoriteCount=()=>123
    ${helpers}
    ${home}
    portalLearningHome()
    const controls=[...viewport.querySelectorAll("button,a")]
    const saves=viewport.querySelector(".home-saves"),books=viewport.querySelector(".home-books"),tools=viewport.querySelector(".home-tools")
    return saves.getBoundingClientRect().bottom<=books.getBoundingClientRect().top+1&&books.getBoundingClientRect().bottom<=tools.getBoundingClientRect().top+1&&controls.length===11&&tools.querySelector('[data-portal-learn="teacher"]')&&controls.every(e=>e.getBoundingClientRect().right<=${width}+1&&e.scrollWidth<=e.clientWidth+1)
   })()`)
   assert.ok(ok,"Home overflow at "+width+" language "+lang)
  }
 }
 console.log("Learning home mobile widths 320/390/480 in zh/my: passed")
 disconnected=true
 server.closeAllConnections()
 const nav=await cdp("Page.navigate",{url:origin+"/direct?peer=fixture"})
 try{await eventually(()=>evaluate("document.body?.textContent.includes('暂时离线')"))}
 catch(e){console.error("Offline navigation",nav,await evaluate("({url:location.href,body:document.body?.textContent.slice(0,300),controller:!!navigator.serviceWorker?.controller})"));throw e}
 console.log("Chrome offline navigation and private response cache isolation: passed")
}catch(e){console.error(stderr);throw e}
finally{
 socket?.close();chrome.kill("SIGTERM");await new Promise(r=>{if(chrome.exitCode!==null||chrome.signalCode!==null)r();else chrome.once("exit",r)})
 server.closeAllConnections();await new Promise(r=>server.close(r));await rm(profile,{recursive:true,force:true})
}
