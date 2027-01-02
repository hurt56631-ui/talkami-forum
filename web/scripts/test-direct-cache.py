"""Run from web/ with Python Playwright, Chromium, and installed web dependencies."""
import os
import subprocess
from playwright.sync_api import sync_playwright
source = subprocess.check_output(["node","-e", """
const ts = require("typescript")
process.stdout.write(ts.transpile(require("fs").readFileSync("lib/direct-cache.ts","utf8"), {
 target:ts.ScriptTarget.ES2022, module:ts.ModuleKind.ESNext
}))
"""],text=True)
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
 a=b.new_page()
 a.route('**/*',lambda r:r.fulfill(content_type='text/javascript',body=source) if r.request.url.endswith('.js') else r.fulfill(content_type='text/html',body='test'))
 a.goto('https://test.example')
 print(a.evaluate("""async()=>{
 const {usedCacheBytes,cached,cacheToken,activateCache,persist,clearDirectCache}=await import('/idb.js')
 const wait=ms=>new Promise(ok=>setTimeout(ok,ms))
 const check=(v,k)=>{if(!v)throw Error(k)}
 activateCache('123')
 const token=cacheToken()
 const end=Date.now()+300000
 const blob=new Blob([new Uint8Array(51000000)])
 await persist('123','1','a',blob,end,token)
 check((await cached('123','a')).size===51000000,'blob')
 await persist('123','2','b',blob,end,token)
 check(!await cached('123','a')&&await cached('123','b'),'quota')
 check(await usedCacheBytes()===51000000,'usage after eviction')
 await persist('123','2','c','expires',Date.now()+100,token)
 await wait(200)
 check(!await cached('123','c'),'expiry')
 activateCache('456')
 await persist('456','2','d','yes',end,cacheToken())
 check(!await cached('456','b')&&!await cached('123','b')&&await cached('456','d')==='yes','account')
 await clearDirectCache()
 check(await usedCacheBytes()===0,'usage after clear')
 check(!await cached('456','d'),'manual clear')
 await persist('456','2','d','again',end,cacheToken())
 check((await cached('456','d'))==='again','write after clear')
 const late=cacheToken()
 await clearDirectCache(true)
 await persist('456','2','e','late',end,late)
 activateCache('456')
 check(!await cached('456','e')&&!await cached('456','d'),'logout')
 return 'quota expiry account logout late-write OK'
 }"""))
