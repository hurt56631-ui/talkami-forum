import path from "node:path"
import { createReadStream, statSync } from "node:fs"
import { pipeline } from "node:stream/promises"
import { Readable } from "node:stream"

const localFiles = new Set(["/tiny-asr.worker.js","/pwa.js","/offline.html","/icons/icon-192.png","/icons/icon-512.png","/index.html","/patterns-v2.js","/patterns-v2.css","/shuotts-worker.js","/app-v7.js","/app-v7.css","/grammar-v10.js","/libretts.js","/phrase-data-v3.js","/practical-sync-v1.js","/scene-practice.css","/scene-practice.js","/study.css","/study.js","/tutor-chat.js","/tutor.css","/tutor.js","/manifest.webmanifest","/word-learning.html","/sw.js","/learning-ui/word-app.js","/learning-ui/word-app.css"])

export function learningOrigin(value) {
  if (!value) return null
  try {
    const url = new URL(value)
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || !url.hostname.includes(".") || url.hostname.endsWith(".local")) return null
    if (!url.pathname.endsWith("/")) url.pathname += "/"
    return url
  } catch { return null }
}
export function remoteLearningPath(raw) {
  let pathname
  try { pathname=decodeURIComponent(raw) } catch { return false }
  if (pathname.includes("\\")||pathname.includes("\0")||pathname.split("/").some(part=>part==="."||part==="..")) return false
  return /^\/shuotts\/v3\.1\.0\/(?:shuotts\.wasm|model\.part[01]|LICENSE|NOTICE|THIRD_PARTY_LICENSES\.md|Vocos-MIT\.txt)$/.test(pathname) || /^\/learning\/(?:words\/[\w./%-]+\.json|patterns\/catalog\.json|grammar\/markdown-(?:my-)?hsk-(?:[1-6]|7-9)\.json|practice\/01\/01\.0[1-3]\.json|hanzi\/[\w./%-]+)$/.test(pathname) ||
    /^\/(?:reader|vendor|icons|audio)(?:\/|$)/.test(pathname) ||
    /^\/api\/(?:word-audio\/[\w/-]+\.mp3|word-pack\/[\w-]+\.zip|libretts)$/.test(pathname)
}
export function localLearningPath(pathname) {
  if(/^\/tinyasr\/caecfc07\/(?:LICENSE|web\/tinyasr\.wasm|models\/(?:silero_vad\.onnx|(?:my|zh|vi)\.tzf)\.gz)$/.test(pathname))return pathname
  if(pathname === "/learning-app.html") return "/index.html"
  return localFiles.has(pathname) ? pathname : null
}
function type(file) {
  const ext=path.extname(file)
  return ({".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".webmanifest":"application/manifest+json",".json":"application/json",".png":"image/png",".mjs":"text/javascript; charset=utf-8",".svg":"image/svg+xml",".webp":"image/webp",".jpg":"image/jpeg",".jpeg":"image/jpeg",".woff2":"font/woff2",".woff":"font/woff",".ttf":"font/ttf",".pdf":"application/pdf",".mp3":"audio/mpeg",".wav":"audio/wav",".txt":"text/plain; charset=utf-8",".md":"text/plain; charset=utf-8",".wasm":"application/wasm"})[ext]||"application/octet-stream"
}
function fail(res,status,message) {
  res.writeHead(status,{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"});res.end(message)
}
// Local public snapshot works on a plain IP before Cloudflare is configured.
async function serveSnapshot(req,res,pathname,directory) {
  if(pathname.startsWith("/api/"))return false
  if(pathname==="/reader"){res.writeHead(308,{Location:"/reader/"});res.end();return true}
  const decoded=decodeURIComponent(pathname)
  let file=path.resolve(directory,"."+decoded)
  const root=path.resolve(directory)+path.sep
  if(!file.startsWith(root))return false
  let stat
  try{stat=statSync(file);if(stat.isDirectory()){file=path.join(file,"index.html");stat=statSync(file)}if(!stat.isFile())return false}catch{return false}
  return servePublicFile(req,res,file,stat,decoded)
}

// Only reachable from the public shell and local snapshot allowlists above.
// Metadata validators avoid hashing large audio/model files on every request.
async function servePublicFile(req,res,file,stat,pathname) {
  const tag='"'+stat.size.toString(16)+'-'+stat.mtimeMs.toString(16)+'-'+stat.ctimeMs.toString(16)+'"'
  const immutable=pathname.startsWith("/tinyasr/")||/^\/shuotts\/v3\.1\.0\/model\.part[01]$/.test(pathname)
  const cache={"ETag":"W/"+tag,"Cache-Control":immutable?"public, max-age=31536000, immutable":"no-cache"}
  if(req.headers["if-none-match"]?.split(",").some(v=>v.trim()==="*"||v.trim().replace(/^W\//,"")===tag)){
    res.writeHead(304,cache)
    res.end()
    return true
  }
  let start=0,end=stat.size-1,status=200
  const headers={"Content-Type":type(file),"Accept-Ranges":"bytes",...cache,"X-Content-Type-Options":"nosniff"}
  if(pathname==="/sw.js")headers["Service-Worker-Allowed"]="/";
  // A weak validator cannot satisfy If-Range. Send a fresh full response.
  const range=req.headers["if-range"]?undefined:req.headers.range
  if(range){
    const m=/^bytes=(\d*)-(\d*)$/.exec(range)
    if(!m||(!m[1]&&!m[2])){res.writeHead(416,{"Content-Range":"bytes */"+stat.size});res.end();return true}
    if(!m[1])start=Math.max(0,stat.size-Number(m[2]));else {start=Number(m[1]);if(m[2])end=Math.min(end,Number(m[2]))}
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=stat.size){res.writeHead(416,{"Content-Range":"bytes */"+stat.size});res.end();return true}
    status=206;headers["Content-Range"]="bytes "+start+"-"+end+"/"+stat.size
  }
  headers["Content-Length"]=stat.size===0?0:end-start+1
  res.writeHead(status,headers)
  if(req.method==="HEAD"||stat.size===0)res.end()
  else try{await pipeline(createReadStream(file,{start,end}),res)}catch{res.destroy()}
  return true
}
export async function serveLearning(req,res,url,{directory,origin,fetcher=fetch}) {
  const pathname=url.pathname
  if (pathname==="/talkami-portal-config.js") {
    res.writeHead(200,{"Content-Type":"text/javascript; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"})
    res.end("window.TALKAMI_PORTAL=true;window.TALKAMI_LEARNING_READY="+Boolean(origin)+";")
    return true
  }
  const local=localLearningPath(pathname)
  if (local) {
    if (!["GET","HEAD"].includes(req.method)) {fail(res,405,"Method not allowed");return true}
    const file=path.join(directory,local.slice(1))
    try {
      const stat=statSync(file)
      if (!stat.isFile()) throw Error("missing")
      return await servePublicFile(req,res,file,stat,local)
    } catch {
      if (!res.headersSent) fail(res,503,"Learning module not built");else res.destroy()
    }
    return true
  }
  if (!remoteLearningPath(pathname)) return false
  if (!["GET","HEAD"].includes(req.method)) {fail(res,405,"Method not allowed");return true}
  if ((!origin || pathname.startsWith("/reader/") || pathname.startsWith("/shuotts/")) && await serveSnapshot(req,res,pathname,directory))return true
  if (!origin) {fail(res,503,"This resource is not in the local snapshot; configure the Cloudflare resource address");return true}
  // Fixed public resource origin. Never send the BBSGo session, Authorization, or user identifiers.
  const upstream=new URL(pathname.slice(1)+url.search,origin)
  const headers=new Headers()
  for(const key of ["range","if-range","if-none-match","if-modified-since","accept"])if(req.headers[key])headers.set(key,String(req.headers[key]))
  const controller=new AbortController()
  const disconnect=()=>{if(!res.writableEnded)controller.abort()}
  res.once("close",disconnect)
  try {
    const r=await fetcher(upstream,{method:req.method,headers,redirect:"manual",signal:controller.signal})
    if(r.status>=300&&r.status<400&&r.status!==304) {
      const location=r.headers.get("location")
      const target=location?new URL(location,upstream):null
      if(!target||target.origin!==origin.origin||!target.pathname.startsWith(origin.pathname)){await r.body?.cancel();fail(res,502,"Unexpected learning resource redirect");return true}
      const next="/"+target.pathname.slice(origin.pathname.length)
      if(!remoteLearningPath(next)){await r.body?.cancel();fail(res,502,"Unexpected learning resource redirect");return true}
      await r.body?.cancel();res.writeHead(r.status,{"Location":next+target.search,"Cache-Control":"no-cache"});res.end();return true
    }
    const responseHeaders={}
    for(const key of ["content-type","content-range","accept-ranges","etag","last-modified","cache-control"]) {
      const value=r.headers.get(key);if(value)responseHeaders[key]=value
    }
    if(!r.headers.has("content-encoding")&&r.headers.has("content-length"))responseHeaders["content-length"]=r.headers.get("content-length")
    responseHeaders["x-content-type-options"]="nosniff"
    if(!r.ok&&r.status!==304)responseHeaders["cache-control"]="no-store"
    if(pathname.startsWith("/api/"))responseHeaders["cache-control"]="private, no-store"
    res.writeHead(r.status,responseHeaders)
    if(req.method==="HEAD"||!r.body)res.end();else await pipeline(Readable.fromWeb(r.body),res)
  } catch {
    if(!res.headersSent)fail(res,502,"Learning resource temporarily unavailable");else res.destroy()
  } finally {res.off("close",disconnect)}
  return true
}
