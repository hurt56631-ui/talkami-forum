"use client"
import * as React from "react"
import { Link, useLocation, useNavigate } from "react-router"
import { useCurrentUser } from "@/components/app/app-provider"
import { useDirectConnection } from "@/components/direct-badge"
import { Search, SquarePen } from "lucide-react"
import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { PortalNav, usePortal } from "@/components/layout/portal-nav"

const LEARNING_HASH = /^#(?:learn|words|phrases|grammar|pinyin|practice|me)(?:\/[^#]*)?$/
const FORUM_PATH = /^\/(?:topics(?:[/.]|$)|topic\/|user\/|direct(?:\/|$)|partners(?:\/|$)|search(?:\/|$)|article\/|dashboard(?:\/|$)|reader(?:\/|$))/
function PortalHeader({language}: {language:string}) {
  return <header className="sticky top-0 z-30 border-b border-[#e9e8f0] bg-white/95 px-4 py-3 backdrop-blur dark:border-neutral-700 dark:bg-neutral-900/95">
    <div className="mx-auto flex max-w-[480px] items-center justify-between gap-3">
      <div><div className="text-[11px] font-bold tracking-[.2em] text-[#5855cc]">TALKAMI</div><h1 className="text-xl font-bold">{language==="my"?"အသိုင်းအဝိုင်း":"社区"}</h1></div>
      <div className="flex gap-2"><Link to="/search" aria-label="搜索" className="grid size-10 place-items-center rounded-xl bg-[#f2f1fb] text-[#5855cc]"><Search size={21}/></Link><Link to="/topic/create" aria-label="发布帖子" className="grid size-10 place-items-center rounded-xl bg-[#f2f1fb] text-[#5855cc]"><SquarePen size={21}/></Link></div>
    </div>
  </header>
}
function PortalConnection(){useDirectConnection();return null}
function PersistentPortal({children}: {children:React.ReactNode}) {
  const {pathname,search,hash}=useLocation()
  const navigate=useNavigate()
  const currentUser=useCurrentUser()
  const learning=pathname==="/"
  const wanted=LEARNING_HASH.test(hash)?hash:"#learn"
  const frame=React.useRef<HTMLIFrameElement>(null)
  const loaded=React.useRef(false)
  const [visited,setVisited]=React.useState(learning)
  const [language,setLanguage]=React.useState("zh")
  const initialHash=React.useRef("#learn")
  const mounted=visited||learning
  const state=React.useRef({learning,wanted})
  state.current={learning,wanted}
  const send=React.useCallback((action:string,extra:Record<string,string>={})=>{
    frame.current?.contentWindow?.postMessage({source:"talkami-portal",action,...extra},window.location.origin)
  },[])
  React.useEffect(()=>{if(learning)setVisited(true);if(loaded.current){if(learning){send("navigate",{hash:wanted});if(wanted==="#me")send("refresh-account")}else send("pause")}},[learning,wanted,send])
  React.useEffect(()=>{
    function receive(event:MessageEvent){
      if(event.origin!==window.location.origin||event.source!==frame.current?.contentWindow||event.data?.source!=="talkami-learning")return
      const data=event.data
      if(data.lang==="zh"||data.lang==="my")setLanguage(data.lang)
      if(!state.current.learning||!loaded.current)return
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
  },[navigate])
  const system=pathname==="/install"||pathname.startsWith("/dashboard")
  const immersive=system||(pathname==="/direct"&&!!new URLSearchParams(search).get("peer"))||/^\/topic\/[^/]+$/.test(pathname)||pathname.startsWith("/topic/edit/")||pathname.startsWith("/article/")||pathname.startsWith("/user/signin")||pathname==="/user/signup"
  return <>
    {currentUser&&<PortalConnection key={currentUser.id}/>}
    {mounted && <iframe ref={frame} title="Talkami 学习" allow="microphone; autoplay" src={"/learning-app.html"+initialHash.current} onLoad={()=>{loaded.current=true;if(state.current.learning)send("navigate",{hash:state.current.wanted});else send("pause")}} style={{display:learning?"block":"none",position:"fixed",inset:"0 0 auto",width:"100%",height:"calc(100dvh - 76px - env(safe-area-inset-bottom, 0px))",border:0,background:"#f3f5f8"}}/>}
    {!learning && (immersive?children:<div className="min-h-[100dvh] bg-[#f4f5f9] pb-[calc(80px+env(safe-area-inset-bottom))] dark:bg-neutral-950">{pathname!=="/direct"&&pathname!=="/partners"&&<PortalHeader language={language}/>}<div className="mx-auto max-w-[960px]">{children}</div></div>)}
    {!immersive&&<PortalNav language={language}/>}
  </>
}
export function LayoutChrome({children}: {children:React.ReactNode}) {
  const {pathname}=useLocation()
  const portal=usePortal()
  if(portal)return <PersistentPortal>{children}</PersistentPortal>
  if(pathname==="/install"||pathname.startsWith("/dashboard"))return <>{children}</>
  return <><SiteHeader/>{children}<SiteFooter/></>
}

