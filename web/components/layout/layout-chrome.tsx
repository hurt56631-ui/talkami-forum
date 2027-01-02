"use client"
import * as React from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { apiFetch, toFormData } from "@/lib/api/client"
import { useAppState, useCurrentUser } from "@/components/app/app-provider"
import { useDirectConnection } from "@/components/direct-badge"
import { Languages, Search, SquarePen } from "lucide-react"
import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { useI18n, setPortalLanguage } from "@/lib/i18n/provider"
import { showPortalNav } from "@/lib/portal-navigation"
import { PortalNav, usePortal } from "@/components/layout/portal-nav"

const Teacher=React.lazy(()=>import("@/components/ai-teacher"))
const Translator=React.lazy(()=>import("@/components/translator"))
async function changeAvatar(file:File){
  if(file.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error()
  const img=await createImageBitmap(file)
  const side=Math.min(img.width,img.height)
  const canvas=document.createElement("canvas")
  canvas.width=canvas.height=Math.min(512,side)
  try{
    const ctx=canvas.getContext("2d")
    if(!ctx)throw Error()
    ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,canvas.width,canvas.height)
  }finally{img.close()}
  const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/webp",0.82))
  if(blob?.type!=="image/webp")throw Error()
  const body=new FormData()
  body.append("image",blob,"avatar.webp")
  const {url}=await apiFetch<{url:string}>("/api/upload",{method:"POST",body})
  if(!url)throw Error()
  await apiFetch("/api/user/update_avatar",{method:"POST",body:toFormData({avatar:url})})
  return url
}
const LEARNING_HASH = /^#(?:learn|words|phrases|grammar|pinyin|practice|me)(?:\/[^#]*)?$/
const FORUM_PATH = /^\/(?:topics(?:[/.]|$)|topic\/|user\/|direct(?:\/|$)|partners(?:\/|$)|search(?:\/|$)|article\/|dashboard(?:\/|$)|reader(?:\/|$))/
function PortalHeader({language}: {language:string}) {
  return <header className="sticky top-0 z-30 border-b border-[#e9e8f0] bg-white/95 px-4 py-3 backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95">
    <div className="mx-auto flex max-w-[465px] items-center justify-between gap-3">
      <div><div className="text-[11px] font-bold tracking-[.2em] text-[#5855cc]">TALKAMI</div><h1 className="text-xl font-bold">{language==="my"?"အသိုင်းအဝိုင်း":"社区"}</h1></div>
      <div className="flex gap-2"><button type="button" aria-label="中文 / မြန်မာ" onClick={()=>setPortalLanguage(language==="my"?"zh":"my")} className="grid size-10 place-items-center rounded-xl bg-muted"><Languages size={20}/></button><Link to="/search" aria-label={language==="my"?"ရှာရန်":"搜索"} className="grid size-10 place-items-center rounded-xl bg-[#f2f1fb] text-[#5855cc]"><Search size={21}/></Link><Link to="/topic/create" aria-label={language==="my"?"ပို့စ်တင်ရန်":"发布帖子"} className="grid size-10 place-items-center rounded-xl bg-[#f2f1fb] text-[#5855cc]"><SquarePen size={21}/></Link></div>
    </div>
  </header>
}
import { CallPanel } from "../call-panel"
function PortalConnection(){useDirectConnection();return <CallPanel owner={useCurrentUser()?.id||""}/>}
function PersistentPortal({children}: {children:React.ReactNode}) {
  const {pathname,search,hash}=useLocation()
  const navigate=useNavigate()
  const currentUser=useCurrentUser()
  const {setCurrentUser}=useAppState()
  const uploading=React.useRef(false)
  const [upload,setUpload]=React.useState(false)
  const teacher=new URLSearchParams(search).get("view")==="teacher"
  const translate=new URLSearchParams(search).get("view")==="translate"
  const learning=pathname==="/"
  const wanted=LEARNING_HASH.test(hash)?hash:"#learn"
  const frame=React.useRef<HTMLIFrameElement>(null)
  const loaded=React.useRef(false)
  const [ready,setReady]=React.useState(false)
  const [slow,setSlow]=React.useState(false)
  const [attempt,setAttempt]=React.useState(0)
  React.useEffect(()=>{
    if(!learning||ready)return
    const timer=window.setTimeout(()=>setSlow(true),12000)
    return ()=>window.clearTimeout(timer)
  },[learning,ready,attempt])
  const [visited,setVisited]=React.useState(learning)
  const {locale}=useI18n()
  const language=locale==="my-MM"?"my":"zh"
  const initialHash=React.useRef(wanted)
  const retryHash=React.useRef(wanted)
  const mounted=visited||learning
  const state=React.useRef({learning,wanted})
  state.current={learning,wanted}
  const send=React.useCallback((action:string,extra:Record<string,string>={})=>{
    frame.current?.contentWindow?.postMessage({source:"talkami-portal",action,...extra},window.location.origin)
  },[])
  React.useEffect(()=>{const refresh=()=>{if(state.current.learning&&state.current.wanted==="#me")send("refresh-account")};window.addEventListener("mini-authenticated",refresh);return()=>window.removeEventListener("mini-authenticated",refresh)},[send])
  React.useEffect(()=>{const back=()=>send("back");window.addEventListener("mini-learning-back",back);return()=>window.removeEventListener("mini-learning-back",back)},[send])
  React.useEffect(()=>{if(learning)setVisited(true);if(loaded.current){if(learning){send("navigate",{hash:wanted});if(wanted==="#me")send("refresh-account")}else send("pause")}},[learning,wanted,send])
  React.useEffect(()=>{
    function receive(event:MessageEvent){
      if(event.origin!==window.location.origin||event.source!==frame.current?.contentWindow||event.data?.source!=="talkami-learning")return
      const data=event.data
      // Language comes from the shared preferences store, including on direct navigation.
      if(data.action==="ready"){setReady(true);setSlow(false);if(state.current.learning)send("navigate",{hash:state.current.wanted});else send("pause");return}
      if(!state.current.learning||teacher)return
      if(data.action==="teacher"){navigate("/?view=teacher#learn");return}
      if(data.action==="translator"){navigate("/?view=translate#learn");return}
      if(data.action==="avatar"&&state.current.wanted==="#me"&&currentUser&&data.id===currentUser.id&&data.file instanceof File&&!uploading.current){
        uploading.current=true;setUpload(true)
        void changeAvatar(data.file).then(url=>{
          setCurrentUser(u=>u?.id===data.id&&u?{...u,avatar:url,smallAvatar:url}:u)
          send("refresh-account")
        }).catch(()=>alert(language==="my"?"ပုံပြောင်းလို့ မရပါ။ 15 MB အောက်ပုံနဲ့ ပြန်စမ်းပါ။":"更换失败，请选择 15 MB 以内的 JPG、PNG 或 WebP 图片重试")).finally(()=>{uploading.current=false;setUpload(false)})
        return
      }
      if(data.action==="route"&&typeof data.hash==="string"&&LEARNING_HASH.test(data.hash)&&data.hash!==state.current.wanted)navigate("/"+data.hash,{replace:true})
      if(data.action==="open"&&typeof data.href==="string"){
        const url=new URL(data.href,window.location.origin)
        if(url.origin!==window.location.origin||!FORUM_PATH.test(url.pathname))return
        if(url.pathname.startsWith("/reader/")||url.pathname==="/reader"){window.location.assign(url.href);return}
        navigate(url.pathname+url.search+url.hash)
      }
    }
    window.addEventListener("message",receive)
    return ()=>window.removeEventListener("message",receive)
  },[navigate,send,currentUser,language,setCurrentUser,teacher])
  const system=pathname==="/install"||pathname.startsWith("/dashboard")
  const primary=showPortalNav(pathname,wanted,search)
  const immersive=system||teacher||translate||pathname==="/user/edit-profile"||(pathname==="/direct"&&!!new URLSearchParams(search).get("peer"))||/^\/topic\/[^/]+$/.test(pathname)||pathname.startsWith("/topic/edit/")||pathname.startsWith("/article/")||pathname.startsWith("/user/signin")||pathname==="/user/signup"
  return <>
    {upload&&<div role="status" className="fixed inset-x-0 top-5 z-[100] mx-auto w-fit rounded-xl bg-indigo-600 px-5 py-3 text-white">{language==="my"?"ပုံတင်နေတယ်…":"正在更新头像…"}</div>}
    {teacher&&learning&&<React.Suspense fallback={<div className="fixed inset-0 z-[100] grid place-items-center bg-background">…</div>}><Teacher key={currentUser?.id||"guest"} owner={currentUser?.id||""} frame={frame} courseReady={ready} slow={slow} retryCourse={()=>{loaded.current=false;setSlow(false);setAttempt(v=>v+1)}} close={()=>navigate("/#learn",{replace:true})}/></React.Suspense>}
    {translate&&learning&&<React.Suspense fallback={<div className="fixed inset-0 z-[100] grid place-items-center bg-background">…</div>}><Translator owner={currentUser?.id||""} close={()=>navigate("/#learn",{replace:true})}/></React.Suspense>}
    {currentUser&&<PortalConnection key={currentUser.id}/>}
    {mounted && <iframe key={attempt} ref={frame} title={language==="my"?"Talkami လေ့လာရန်":"Talkami 学习"} allow="microphone; autoplay" src={"/learning-app.html"+(attempt?"?retry="+attempt:"")+(attempt?retryHash.current:initialHash.current)} onLoad={()=>{loaded.current=true;send("ready-check");if(state.current.learning)send("navigate",{hash:state.current.wanted});else send("pause")}} style={{display:learning&&!teacher&&!translate?"block":"none",position:"fixed",inset:"var(--mini-top,0px) 0 auto",width:"100%",height:"var(--mini-height,100dvh)",border:0,background:"#f3f5f8"}}/>}
    {learning&&!teacher&&!translate&&!ready&&<div role="status" className="fixed inset-x-0 top-0 bottom-0 z-30 grid place-content-center gap-3 bg-background text-center"><p className="text-sm text-muted-foreground">{slow?(language==="my"?"သင်ခန်းစာ ဖွင့်ရန်ကြာနေသည်":"学习页面加载较慢"):(language==="my"?"သင်ခန်းစာ ဖွင့်နေသည်…":"正在打开学习…")}</p>{slow&&<button type="button" className="rounded-xl bg-muted px-4 py-2 text-sm" onClick={()=>{loaded.current=false;retryHash.current=state.current.wanted;setSlow(false);setAttempt(v=>v+1)}}>{language==="my"?"ထပ်စမ်းရန်":"重新加载"}</button>}</div>}
    {!learning && (immersive?children:<div style={{paddingTop:"var(--mini-top,0px)"}} className={"min-h-[100dvh] bg-[#f4f5f9] dark:bg-neutral-950 "+(primary?"pb-[calc(80px+env(safe-area-inset-bottom))]":"")}>{pathname!=="/direct"&&pathname!=="/partners"&&<PortalHeader language={language}/>}<div className="mx-auto max-w-[960px]">{children}</div></div>)}
    {primary&&!immersive&&<PortalNav language={language}/>}
  </>
}
export function LayoutChrome({children}: {children:React.ReactNode}) {
  const {pathname}=useLocation()
  const portal=usePortal()
  if(portal)return <PersistentPortal>{children}</PersistentPortal>
  if(pathname==="/install"||pathname.startsWith("/dashboard"))return <>{children}</>
  return <><SiteHeader/>{children}<SiteFooter/></>
}
