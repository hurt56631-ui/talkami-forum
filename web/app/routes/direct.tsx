import { TranslationSettings, translateText, preferredTarget, translationVersion } from "@/components/translation"
import { ChatBackgroundSettings, useChatBackground } from "@/components/chat-background"
import { FlagAvatar } from "@/components/common/flag-avatar"
import * as React from "react"
import { Link, useSearchParams } from "react-router"
import { Phone, ArrowLeft, MoreHorizontal, Send, X, MessagesSquare, Languages, ChevronLeft, ChevronDown, ChevronUp, Bell } from "lucide-react"
import { usePortalText, useI18n } from "@/lib/i18n/provider"
import { subscribeInbox, useDirectUpdates, refreshPeer, refreshDirect, useDirectOnline, usePresenceTick } from "@/components/direct-badge"
import { useCurrentUser, useUnreadMessageCount } from "@/components/app/app-provider"
import { createInboxChanges, boundedRead, createReadSync } from "@/components/direct-events"
import { createChatGroupObservers } from "@/components/chat-group-observers"
import { createTextOutbox, prepareSend, type SendAttempt } from "@/components/direct-send"
import { CHAT_WINDOW_LIMIT, mergeHistoryRows as mergeNotes, slideHistoryWindow, atLatest, mergeInbox, patchInbox, groupHistory, sameHistoryGroup, type HistoryGroup } from "@/components/chat-history-window"
import { presenceLabel, type Presence } from "@/components/partner-presence"
import { usePortal } from "@/components/layout/portal-nav"
import { AudioInput, VoiceBubble } from "@/components/topic/lesson-audio"
import { UserReportDialog } from "@/components/common/user-report-dialog"
import { ApiError } from "@/lib/api/client"
import { directRequest } from "@/components/direct-api"
import { noindexRouteMeta } from "@/lib/seo"

import { requireUser, requireUserClient } from "../route-helpers/auth"

export async function loader(args: { request: Request }) {
  await requireUser(args)
  return null
}

export async function clientLoader(args: { request: Request }) {
  await requireUserClient(args)
  return null
}

export function meta({
  matches,
}: {
  matches: Array<{ data?: unknown; loaderData?: unknown }>
}) {
  return noindexRouteMeta(matches, "messages")
}


type Person = {country?:string;remark?:string;id:string;name:string;avatar:string}
type Note = {replyId?:number;recalled?:boolean;id:number;clientId?:string;mine:boolean;text:string;mime:string;time:number}
type Thread = {pinned?:boolean;muted?:boolean;user:Person;note:Note;unread:number;blocked:boolean}
type HistoryPage = Omit<Thread,"note"> & {needsProfile?:boolean;revision?:number;rows:Note[];more:boolean;last:number;reset?:boolean;strangerRemaining?:number;strangerRejected?:boolean}
type Inbox = {rows:Thread[];more:boolean}
const icon = "grid size-10 shrink-0 place-items-center rounded-full hover:bg-teal-500/10 disabled:opacity-40"
// Private cache is tab-memory only, bounded and cleared on account change. No plaintext on disk.
const cache = new Map<string,HistoryPage>()
let cacheOwner = ""
const drafts=new Map<string,string>()
// Only text attempts survive a route change; audio blobs stay in the composer.
const outbox=createTextOutbox()
function rememberDraft(owner:string,peer:string,text:string){
  if(!owner||cacheOwner!==owner)return
  drafts.delete(peer)
  if(text)drafts.set(peer,text)
  while(drafts.size>8)drafts.delete(drafts.keys().next().value!)
}
let inboxSnapshot: {owner:string;list:Inbox;scroll:number;query:string;at:number}|undefined
function remember(peer:string,page:HistoryPage) {
  if(!atLatest(page.rows,page.last))return
  const rows=page.rows.slice(-50)
  cache.delete(peer);cache.set(peer,{...page,rows,more:page.more||page.rows.length>rows.length})
  while(cache.size>8)cache.delete(cache.keys().next().value!)
}
const muted = "text-xs text-slate-500 dark:text-slate-400"
function stamp(ms:number) {
  const d = new Date(ms)
  return (d.toDateString()===new Date().toDateString() ? "" : (d.getMonth()+1)+"/"+d.getDate()+" ") +
    d.toLocaleTimeString("zh-CN",{hour:"2-digit",minute:"2-digit",hour12:false})
}
function Avatar({user,small=false,active=false}:{user:Person;small?:boolean;active?:boolean}) {
  const tr=usePortalText()
  return <FlagAvatar size={small?40:48} country={user.country} online={active} onlineLabel={tr("在线")}><span className={"grid shrink-0 place-items-center overflow-hidden rounded-full bg-indigo-100 font-semibold text-indigo-900 "+(small?"size-10":"size-12")}>
    {user.avatar ? <img src={user.avatar} loading="lazy" decoding="async" alt="" className="size-full object-cover"/> : user.name?.slice(0,1) || "友"}
  </span></FlagAvatar>
}
function post<T=unknown>(owner:string,action:string,peer:string,body?:FormData,signal?:AbortSignal,requestID?:string) {
  return directRequest<T>(owner,"/api/direct/"+action+(action.includes("?")?"&":"?")+"peer="+encodeURIComponent(peer),{method:"POST",headers:{"X-Direct":"1",...(requestID?{"X-Direct-Request":requestID}:{})},body,signal})
}
type Tr=ReturnType<typeof usePortalText>
async function manage(owner:string,user:Person,tr:Tr,action:string,value="",id=0){
  if(action==="remark"){
    const next=window.prompt(tr("备注（留空恢复原名）"),user.remark||"")
    if(next===null)return
    value=next.trim()
    if(Array.from(value).length>60){window.alert(tr("备注最多60个字"));return}
  }
  const question:Record<string,string>={clear:"清空我这边的全部消息？",remove:"删除会话并清空我这边的记录？",delete:"仅删除我这边的消息？",recall:"撤回这条消息？双方将看不到原文。"}
  if(question[action]&&!window.confirm(tr(question[action])))return
  const form=new FormData()
  form.set("action",action);form.set("value",value);form.set("id",String(id))
  try{
    await boundedRead(undefined,signal=>post(owner,"manage",user.id,form,signal))
    if(cacheOwner===owner){
      cache.delete(user.id);inboxSnapshot=undefined;translations.clear()
      refreshDirect()
    }
    return true
  }catch{window.alert(tr("操作失败，请重试"))}
}
function useHold(open:()=>void){
  const timer=React.useRef<number|undefined>(undefined)
  const start=React.useRef([0,0])
  const held=React.useRef(false)
  const cancel=()=>window.clearTimeout(timer.current)
  React.useEffect(()=>()=>window.clearTimeout(timer.current),[])
  function show(){cancel();held.current=true;open()}
  return {
    onPointerDown:(e:React.PointerEvent)=>{held.current=false;cancel();if(e.button!==0)return;start.current=[e.clientX,e.clientY];timer.current=window.setTimeout(show,450)},
    onPointerMove:(e:React.PointerEvent)=>{if(Math.hypot(e.clientX-start.current[0],e.clientY-start.current[1])>10)cancel()},
    onPointerUp:cancel,onPointerCancel:cancel,onPointerLeave:cancel,
    onContextMenu:(e:React.MouseEvent)=>{e.preventDefault();show()},
    onClickCapture:(e:React.MouseEvent)=>{if(held.current){held.current=false;e.preventDefault();e.stopPropagation()}},
    onKeyDown:(e:React.KeyboardEvent)=>{if((e.key==="Enter" && e.currentTarget.tagName==="DIV" && e.target===e.currentTarget)||e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10")){e.preventDefault();show()}}
  }
}
function Sheet({close,children}:{close:()=>void;children:React.ReactNode}){
  const ref=React.useRef<HTMLDialogElement>(null)
  const tr=usePortalText()
  React.useEffect(()=>{const el=ref.current!;el.showModal();return()=>el.close()},[])
  return <dialog ref={ref} onCancel={close} onClick={e=>{e.stopPropagation();if(e.target===e.currentTarget)close()}}
    className="fixed inset-0 m-auto w-[min(90vw,320px)] rounded-3xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/35">
    <div className="grid divide-y px-4 py-2 text-center text-base leading-loose [&>button]:min-h-12 [&>button]:py-2">
      {children}<button className="text-muted-foreground" onClick={close}>{tr("取消")}</button>
    </div>
  </dialog>
}
const MessageActions=React.createContext<(action:string,note:Note)=>void>(()=>{})
const InboxItem=React.memo(function InboxItem({owner,row,selected,active}:{active:boolean;owner:string;row:Thread;selected:boolean;day:string}) {
  const {user,note,unread,blocked}=row
  const tr=usePortalText()
  const [open,setOpen]=React.useState(false)
  const hold=useHold(()=>setOpen(true))
  function edit(action:string,value=""){setOpen(false);void manage(owner,user,tr,action,value)}
  return <><Link {...hold} style={{WebkitTouchCallout:"none",userSelect:"none"}} to={"/direct?peer="+user.id}
        className={"flex items-center gap-3 px-4 py-2.5 "+(selected?"bg-indigo-500/10":row.pinned?"bg-muted/70":"hover:bg-muted")}>
        <Avatar user={user} active={active}/>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2"><strong className="truncate text-base">{user.name}</strong>{row.pinned&&<small>{tr("置顶")}</small>}{row.muted&&<small>{tr("免打扰")}</small>}<time className={"ml-auto shrink-0 "+muted}>{stamp(note.time)}</time></div>
          <div className="mt-1 flex items-center gap-2"><span className="truncate text-sm text-muted-foreground">{blocked?tr("已拉黑"):note.recalled?tr("消息已撤回"):(note.mine?tr("我："):"")+(note.mime.startsWith("audio/")?"[语音] ":note.mime?"[图片] ":"")+note.text}</span>
          {unread>0 && <span className="ml-auto min-w-5 shrink-0 rounded-full bg-red-600 px-1.5 text-center text-xs font-semibold leading-5 text-white">{unread>99?"99+":unread}</span>}</div>
        </div>
      </Link>
      {open&&<Sheet close={()=>setOpen(false)}>
        <button onClick={()=>edit("pin",row.pinned?"0":"1")}>{tr(row.pinned?"取消置顶":"置顶")}</button>
        <button onClick={()=>edit("mute",row.muted?"0":"1")}>{tr(row.muted?"取消免打扰":"免打扰")}</button>
        <button onClick={()=>edit("remark")}>{tr("备注")}</button>
        <button className="text-red-600" onClick={()=>edit("remove")}>{tr("删除")}</button>
      </Sheet>}</>
},(a,b)=>{
  if (a.active!==b.active || a.owner!==b.owner || a.selected!==b.selected || a.day!==b.day) return false
  const x=a.row,y=b.row
  return x===y || (x.pinned===y.pinned && x.muted===y.muted && x.note.recalled===y.note.recalled && x.unread===y.unread && x.blocked===y.blocked && samePerson(x.user,y.user) &&
    x.note.id===y.note.id && x.note.mine===y.note.mine && x.note.time===y.note.time &&
    x.note.mime===y.note.mime && x.note.text===y.note.text)
})
function InboxList({peer,owner}:{peer:string;owner:string}) {
  const initial=React.useRef(owner&&inboxSnapshot?.owner===owner&&Date.now()-inboxSnapshot.at<120000?inboxSnapshot:undefined).current
  const tr=usePortalText()
  const [wide,setWide]=React.useState(false)
  React.useEffect(()=>{
    const media=window.matchMedia("(min-width: 48rem)")
    const update=()=>setWide(media.matches)
    update()
    media.addEventListener("change",update)
    return ()=>media.removeEventListener("change",update)
  },[])
  const visible=!peer || wide
  const runner=React.useRef<ReturnType<typeof createReadSync>|null>(null)
  const [extraPins,setExtraPins]=React.useState<Thread[]>([])
  const [list,setList] = React.useState<Inbox|undefined>(initial?.list)
  const box=React.useRef<HTMLDivElement>(null)
  const position=React.useRef(initial?.scroll||0)
  const listRef=React.useRef(list);listRef.current=list
  const paging=React.useRef<AbortController|null>(null)
  const fetchedAt=React.useRef(initial?.at||0)
  const failedBefore=React.useRef(0)
  const [error,setError] = React.useState(false)
  const [busy,setBusy] = React.useState(false)
  const [query,setQuery] = React.useState(initial?.query||"")
  const queryRef=React.useRef(query);queryRef.current=query
  React.useEffect(()=>{
    if(inboxSnapshot?.owner!==owner)inboxSnapshot=undefined
    return ()=>{
      paging.current?.abort()
      if(owner&&listRef.current&&listRef.current.rows.length<=200)inboxSnapshot={owner,list:listRef.current,scroll:position.current,query:queryRef.current,at:fetchedAt.current}
    }
  },[owner])
  React.useEffect(()=>{if(visible&&box.current)box.current.scrollTop=position.current},[visible])
  const notificationCount = useUnreadMessageCount()
  const portal = usePortal()
  async function load(before=0,signal?:AbortSignal,ids?:string[]) {
    setError(false)
    if (!owner) return
    if (before) setBusy(true)
    try {
      const peers=listRef.current ? ids?.join(",") : undefined
      const page = await directRequest<Inbox & {partial?:boolean}>(owner,"/api/direct/inbox",{params:{before,peers},signal})
      if (signal?.aborted) return
      if (page.partial && peers) {
        setExtraPins(old=>old.map(r=>page.rows.find(t=>t.user.id===r.user.id)??r).filter(t=>t.pinned))
        setList(prev=>prev ? patchInbox(prev,page.rows) : prev)
        return
      }
      fetchedAt.current=Date.now()
      if(!before){
        setExtraPins(page.rows.slice(30))
        setList({...page,rows:page.rows.slice(0,30)})
      }else setList(prev=>mergeInbox(prev,page,before))
    } catch (error) {
      if (signal?.aborted) return
      failedBefore.current=before
      if (!before) throw error
      setError(true)
    } finally {if(before&&!signal?.aborted)setBusy(false)}
  }
  React.useEffect(()=>{
    if (!visible) return
    const changes=createInboxChanges()
    const task=createReadSync(async signal=>{
      const ids=changes.take()
      try {await load(0,signal,ids)}
      catch (error) {changes.add(ids);throw error}
    },()=>{changes.add();setError(true)})
    runner.current=task
    const stop=subscribeInbox(owner,ids=>{changes.add(ids);void task.request()})
    void task.request()
    return ()=>{stop?.();task.dispose();runner.current=null}
  },[visible,owner])
  function more(){
    const before=list?.rows.at(-1)?.note.id
    if(!before||paging.current)return
    const ctrl=new AbortController();paging.current=ctrl
    void load(before,ctrl.signal).finally(()=>{if(paging.current===ctrl)paging.current=null})
  }
  const day=new Date().toDateString()
  const needle=query.trim().toLowerCase()
  const rows=React.useMemo(()=>{
    if(!list)return
    const known=new Set(list.rows.map(r=>r.user.id))
    return [...list.rows,...extraPins.filter(r=>!known.has(r.user.id))]
      .filter(r=>!needle||r.user.name.toLowerCase().includes(needle))
      .sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned)||b.note.id-a.note.id)
  },[list,extraPins,needle])
  const tick=usePresenceTick()
  const connected=useDirectOnline()
  const [start,setStart]=React.useState(0)
  const [states,setStates]=React.useState<Record<string,Presence>>({})
  React.useEffect(()=>{
    const el=box.current
    if(!el||!visible)return
    let timer=0
    const measure=()=>{
      const items=el.querySelectorAll(":scope > a")
      let low=0,high=items.length
      const y=el.getBoundingClientRect().top
      while(low<high){const i=(low+high)>>1;if(items[i].getBoundingClientRect().bottom<=y)low=i+1;else high=i}
      setStart(Math.max(0,low-2))
    }
    const update=()=>{clearTimeout(timer);timer=window.setTimeout(measure,130)}
    measure();el.addEventListener("scroll",update)
    return()=>{clearTimeout(timer);el.removeEventListener("scroll",update)}
  },[rows,visible])
  const ids=visible&&connected?rows?.slice(start,start+24).filter(r=>!r.blocked).map(r=>r.user.id).join(","):""
  React.useEffect(()=>{
    if(!ids){setStates({});return}
    const ctrl=new AbortController()
    directRequest<Record<string,Presence>>(owner,"/api/direct/presence",{params:{ids},signal:ctrl.signal})
     .then(r=>{if(!ctrl.signal.aborted)setStates(r)}).catch(()=>{if(!ctrl.signal.aborted)setStates({})})
    return()=>ctrl.abort()
  },[owner,ids,tick])
  return <aside className={(peer?"hidden md:flex":"flex")+" min-h-0 w-full flex-col border-r bg-background md:w-80 md:shrink-0"}>
    <div className="px-3 pb-2 pt-3">
      <div className="mb-2 flex items-center gap-2">{!portal && <Link to="/" aria-label={tr("回首页")} className={icon}><ArrowLeft size={20}/></Link>}<h1 className="text-xl font-semibold tracking-tight">{tr("消息")}</h1>
      </div>
      <input type="search" placeholder={tr("搜索会话")} aria-label={tr("搜索会话")} value={query} onChange={e=>setQuery(e.target.value)} className="w-full rounded-xl bg-muted px-3 py-2 text-sm outline-teal-600"/>
    </div>
    <Link to="/user/messages" className="flex shrink-0 items-center gap-3 px-4 py-3 hover:bg-muted">
      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-100 text-emerald-700"><Bell size={23}/></span>
      <div className="min-w-0 flex-1"><strong className="text-[15px]">{tr("课堂与互动通知")}</strong><p className="mt-0.5 truncate text-xs text-muted-foreground">{tr("回复、点赞与系统通知")}</p></div>
      {notificationCount > 0 && <span className="rounded-full bg-rose-500 px-2 py-0.5 text-xs text-white">{notificationCount}</span>}
    </Link>
    <div ref={box} onScroll={e=>{position.current=e.currentTarget.scrollTop}} className={"min-h-0 flex-1 overflow-y-auto overscroll-contain "+(portal&&!peer?"pb-[calc(88px+env(safe-area-inset-bottom))]":"pb-5")}>
      {rows?.map(row=><InboxItem active={connected&&!row.blocked&&!!states[row.user.id]?.online} owner={owner} key={row.user.id} row={row} selected={peer===row.user.id} day={day}/>)}
      {error ? <button className="w-full p-4" onClick={()=>failedBefore.current&&list?.more?more():void runner.current?.request()}>{tr("加载失败，点此重试")}</button> : !rows?.length && <div className="px-6 py-14 text-center text-sm text-muted-foreground">
        <MessagesSquare className="mx-auto mb-4 text-indigo-600" size={36}/>{!list?tr("正在加载…"):query?tr("没有匹配的会话"):tr("去同学或老师的个人主页，点击「发私信」开始交流。")}
      </div>}
      {list?.more && <button disabled={busy} onClick={more} className="w-full p-3 text-sm text-teal-600">{tr("更多会话")}</button>}
    </div>
  </aside>
}

export default function Direct() {
  const tr=usePortalText()
  const [params] = useSearchParams()
  const peer = params.get("peer") || ""
  const me = useCurrentUser()
  React.useEffect(()=>{if(cacheOwner!==me?.id){cache.clear();translations.clear();drafts.clear();cacheOwner=me?.id||"";outbox.reset(cacheOwner)}},[me?.id])
  const [viewport,setViewport]=React.useState<{height:number;top:number}>()
  React.useEffect(()=>{const v=window.visualViewport; if(!v)return; const update=()=>setViewport({height:v.height,top:v.offsetTop});update();v.addEventListener("resize",update);v.addEventListener("scroll",update);return()=>{v.removeEventListener("resize",update);v.removeEventListener("scroll",update)}},[])
  return <main style={viewport ? {height:"var(--mini-height,"+viewport.height+"px)",top:"calc("+viewport.top+"px + var(--mini-top,0px))",bottom:"auto"} : undefined} key={me?.id} className="fixed inset-0 z-40 flex h-dvh bg-slate-100 text-foreground dark:bg-slate-950 md:p-0">
    <div className="mx-auto flex min-h-0 w-full max-w-6xl overflow-hidden bg-background md:border-x">
      <InboxList key={me?.id||""} peer={peer} owner={me?.id||""}/>
      {peer ? <Conversation key={(me?.id||"")+":"+peer} peer={peer} owner={me?.id||""}/> :
        <div className="hidden flex-1 flex-col items-center justify-center bg-gradient-to-tr from-teal-500/10 to-cyan-500/5 md:flex">
          <div className="mb-5 rounded-3xl bg-teal-700 p-5 text-white shadow-lg shadow-teal-700/20"><MessagesSquare size={32}/></div>
          <h2 className="text-xl font-semibold">{tr("找个语伴，聊两句")}</h2><p className="mt-2 text-sm text-muted-foreground">{tr("选择左侧会话，或从用户主页发起私聊")}</p>
        </div>}
    </div>
  </main>
}

function Conversation({peer,owner}:{peer:string;owner:string}) {
  const tr=usePortalText()
  const version=useDirectUpdates(peer)
  const runner=React.useRef<ReturnType<typeof createReadSync>|null>(null)
  const me=useCurrentUser()
  const {locale}=useI18n()
  const presenceTick=usePresenceTick()
  const [presence,setPresence]=React.useState<Presence>()
  const online=useDirectOnline()
  const [page,setPage] = React.useState<HistoryPage|undefined>(()=>cacheOwner===owner&&owner ? cache.get(peer) : undefined)
  React.useEffect(()=>{
    if(!online || page?.blocked){setPresence(undefined);return}
    const ctrl=new AbortController()
    directRequest<Record<string,Presence>>(owner,"/api/direct/presence",{params:{ids:peer},signal:ctrl.signal}).then(r=>{if(!ctrl.signal.aborted)setPresence(r[peer])}).catch(()=>{if(!ctrl.signal.aborted)setPresence(undefined)})
    return()=>ctrl.abort()
  },[owner,peer,presenceTick,online,!!page?.blocked])
  const pageRef=React.useRef(page)
  const first=React.useRef(true)
  const [reply,setReply]=React.useState<Note>()
  const [settings,setSettings]=React.useState(false)
  const [menu,setMenu] = React.useState(false)
  const [backgroundOpen,setBackgroundOpen]=React.useState(false)
  const background=useChatBackground(owner)
  const [report,setReport] = React.useState(false)
  const [error,setError] = React.useState("")
  const [paging,setPaging] = React.useState<"older"|"newer"|null>(null)
  const pageRequest=React.useRef<AbortController|null>(null)
  const jumpRef=React.useRef(false)
  const [jumping,setJumping]=React.useState(false)
  const anchor=React.useRef<{id:string;offset:number}|null>(null)
  const groupObservers=React.useMemo(createChatGroupObservers,[])
  React.useEffect(()=>()=>pageRequest.current?.abort(),[peer,owner])
  const [pending,setPending] = React.useState(false)
  const box = React.useRef<HTMLDivElement>(null)
  const dock=React.useRef<HTMLDivElement>(null)
  const jumpButton=React.useRef<HTMLButtonElement>(null)
  const hideJump=React.useRef<number | undefined>(undefined)
  function revealJump(el:HTMLDivElement){
    const button=jumpButton.current
    if(!button)return
    window.clearTimeout(hideJump.current)
    button.hidden=!detached && el.scrollHeight-el.clientHeight-el.scrollTop<32
    if(!button.hidden)hideJump.current=window.setTimeout(()=>{button.hidden=true},1000)
  }
  React.useLayoutEffect(()=>{
    const log=box.current, panel=dock.current
    if(!log||!panel)return
    const resize=()=>{
      const pinned=log.scrollHeight-log.scrollTop-log.clientHeight<32
      log.style.paddingBottom=panel.offsetHeight+8+"px"
      if(pinned)log.scrollTop=log.scrollHeight
    }
    resize()
    const observer=new ResizeObserver(resize)
    observer.observe(panel)
    return ()=>{observer.disconnect();window.clearTimeout(hideJump.current)}
  },[])
  const history = (before=0,signal?:AbortSignal,after=0,meta=false,catchup=false)=>directRequest<HistoryPage>(owner,"/api/direct/history",{params:{peer,before,after,revision:pageRef.current?.revision||0,catchup:catchup?"1":"",meta:meta?"1":""},signal})
  const bottom = () => {
    const el=box.current
    if(el) { el.scrollTop=el.scrollHeight; setPending(false) }
  }
  function captureAnchor(){
    anchor.current=null
    const el=box.current
    if(!el)return
    const top=el.getBoundingClientRect().top
    for(const node of el.querySelectorAll<HTMLElement>("[data-note-id]")){
      const rect=node.getBoundingClientRect()
      if(rect.bottom>top && rect.top<top+el.clientHeight){anchor.current={id:node.dataset.noteId!,offset:rect.top-top};return}
    }
  }
  React.useLayoutEffect(()=>{
    const saved=anchor.current;anchor.current=null
    const el=box.current
    if(!saved||!el)return
    const node=el.querySelector<HTMLElement>('[data-note-id="'+saved.id+'"]')
    if(node)el.scrollTop+=node.getBoundingClientRect().top-el.getBoundingClientRect().top-saved.offset
  },[page?.rows])
  React.useEffect(()=>{
    function commit(result:HistoryPage){
      pageRef.current=result;setPage(result)
      if(cacheOwner===owner&&owner)remember(peer,result)
      setError("")
    }
    function preserve(meta:HistoryPage){
      const current=pageRef.current
      if(!current)return
      const result={...meta,last:Math.max(meta.last,current.last),rows:current.rows,more:current.more}
      commit(result)
      setPending(!atLatest(result.rows,result.last)||result.unread>0)
    }
    async function sync(signal:AbortSignal) {
      const previous=pageRef.current
      const force=jumpRef.current
      if(!force&&previous&&!atLatest(previous.rows,previous.last)){
        const meta=await history(0,signal,0,true)
        if(!signal.aborted&&!jumpRef.current){if(meta.reset){commit(meta);setPending(false)}else preserve(meta)}
        return
      }
      let cursor=force?0:previous?.rows.at(-1)?.id||0
      const delta=cursor>0
      const nearBottom=()=>{const el=box.current;return first.current||!el||el.scrollHeight-el.scrollTop-el.clientHeight<100}
      let next=await history(0,signal,cursor,false,delta&&nearBottom())
      let rows=next.rows
      let replaced=next.reset===true
      let batches=1
      while(delta&&!replaced&&next.more&&!signal.aborted&&batches<4&&nearBottom()){
        batches++
        const end=next.rows.at(-1)?.id
        if(!end||end<=cursor)throw Error("cursor")
        cursor=end
        next=await history(0,signal,cursor)
        if(next.reset){rows=next.rows;replaced=true;break}
        rows=mergeNotes(rows,next.rows).slice(-CHAT_WINDOW_LIMIT)
      }
      if(delta&&!replaced&&next.more&&!signal.aborted&&nearBottom()){
        next=await history(0,signal);rows=next.rows;replaced=true
      }
      if(signal.aborted||(!force&&jumpRef.current))return
      const current=pageRef.current
      const stick=force||nearBottom()
      first.current=false
      // Pagination may have moved to an older window while a live request ran.
      // Never splice a disconnected range into the reader's visible history.
      if(current && (next.revision||0)<(current.revision||0))return
      if(!force&&current&&next.revision===current.revision&&(!atLatest(current.rows,current.last)||(replaced&&!stick))){
        preserve(next);return
      }
      const window=delta&&!replaced?slideHistoryWindow(current?.rows||[],rows,stick?"newer":"older"):{rows,trimmed:false}
      const result={...next,rows:window.rows,more:delta&&!replaced?!!current?.more||(stick&&window.trimmed):next.more}
      commit(result)
      if(force){jumpRef.current=false;setJumping(false)}
      const latest=atLatest(result.rows,result.last)
      if(stick&&latest)requestAnimationFrame(bottom)
      else if(rows.length||!latest)setPending(true)
      const seen=result.rows.at(-1)?.id
      if(next.unread&&seen&&seen===next.last&&!document.hidden&&stick&&latest){
        await boundedRead(signal,s=>post(owner,"read?last="+seen,peer,undefined,s))
        if(!signal.aborted&&pageRef.current?.last===seen&&atLatest(pageRef.current.rows,seen)){
          commit({...pageRef.current,unread:0})
        }
      }
    }
    const task=createReadSync(sync,()=>{
      jumpRef.current=false
      setJumping(false)
      setError(tr("会话加载失败，请重试"))
    })
    runner.current=task
    return ()=>{task.dispose();runner.current=null}
  },[peer,owner])
  React.useEffect(()=>{void runner.current?.request()},[peer,owner,version])
  async function move(direction:"older"|"newer"){
    const current=pageRef.current
    const cursor=direction==="older"?current?.rows[0]?.id:current?.rows.at(-1)?.id
    if(!current||!cursor||pageRequest.current||jumpRef.current)return
    const ctrl=new AbortController()
    pageRequest.current=ctrl;setPaging(direction)
    try {
      const next=await history(direction==="older"?cursor:0,ctrl.signal,direction==="newer"?cursor:0)
      if(ctrl.signal.aborted)return
      const prev=pageRef.current
      if(prev && (next.revision||0)!==(prev.revision||0)){refreshPeer(peer);return}
      if(!prev||(direction==="older"?prev.rows[0]?.id:prev.rows.at(-1)?.id)!==cursor)return
      if(next.more&&!next.rows.length)throw Error("cursor")
      captureAnchor()
      const window=slideHistoryWindow(prev.rows,next.rows,direction)
      const result={...next,rows:window.rows,last:Math.max(prev.last,next.last),more:direction==="older"?next.more:prev.more||window.trimmed}
      pageRef.current=result;setPage(result);setError("")
      if(cacheOwner===owner&&owner)remember(peer,result)
      setPending(!atLatest(result.rows,result.last)||result.unread>0)
    }catch{if(!ctrl.signal.aborted)setError(tr("加载失败，请重试"))}
    finally{if(pageRequest.current===ctrl){pageRequest.current=null;if(!ctrl.signal.aborted)setPaging(null)}}
  }
  function jumpLatest(){
    pageRequest.current?.abort();pageRequest.current=null;setPaging(null)
    anchor.current=null;jumpRef.current=true;setJumping(true)
    void runner.current?.request()
  }
  const detached=!!page&&!atLatest(page.rows,page.last)
  const echoes=React.useSyncExternalStore(outbox.subscribe,()=>outbox.get(owner,peer),()=>outbox.get("",""))
  const textBusy=echoes.some(item=>item.state==="sending")
  const [uploading,setUploading]=React.useState(false)
  React.useLayoutEffect(()=>{
    if(page)outbox.reconcile(owner,peer,page.rows)
  },[owner,peer,page?.rows])
  function startText(attempt:SendAttempt,retry=false) {
    if(!page || page.needsProfile || page.blocked || page.strangerRejected || page.strangerRemaining===0 || uploading || !outbox.begin(owner,peer,attempt,retry))return false
    if(detached)jumpLatest()
    else requestAnimationFrame(bottom)
    void submitText(attempt)
    return true
  }
  async function submitText(attempt:SendAttempt) {
    const ctrl=new AbortController()
    const timer=window.setTimeout(()=>ctrl.abort(),30000)
    try {
      const form=new FormData()
      form.append("text",attempt.text)
      if(attempt.replyId)form.append("replyId",String(attempt.replyId))
      const result=await post<{id:number}>(owner,"send",peer,form,ctrl.signal,attempt.id)
      if(!result?.id)throw Error("missing message id")
      if(outbox.settle(owner,peer,attempt,{id:result.id}))refreshPeer(peer)
    } catch(e) {
      const known=e instanceof ApiError && !!e.status && e.status<500 && !ctrl.signal.aborted
      const reason=known ? e.message : "发送结果未确认，可重试同一条消息"
      if(outbox.settle(owner,peer,attempt,{error:reason}) && !known)refreshPeer(peer)
    } finally {window.clearTimeout(timer)}
  }
  async function block(){
    setMenu(false)
    try {
      await post(owner,"block?value="+(page?.blocked?"0":"1"),peer)
      refreshPeer(peer)
    } catch {setError(tr("操作失败，请重试"))}
  }
  const messageAction=React.useCallback((action:string,note:Note)=>{
    const user=pageRef.current?.user
    if(!user)return
    if(action==="reply"){setReply(note);return}
    void manage(owner,user,tr,action,"",note.id)
  },[owner,tr])
  React.useEffect(()=>{setReply(undefined)},[page?.revision])
  const groups=React.useMemo(()=>groupHistory(page?.rows||[]),[page?.rows])
  const self=React.useMemo(()=>({
    id:owner,name:me?.nickname||me?.username||"我",avatar:me?.smallAvatar||me?.avatar||""
  }),[owner,me?.nickname,me?.username,me?.smallAvatar,me?.avatar])
  const partner=page?.user
  const quotes=React.useMemo(()=>new Map(page?.rows.map(n=>[n.id,n] as const)),[page?.rows])
  const historyGroups=React.useMemo(()=>partner && groups.map(group=>
    <VirtualGroup quotes={quotes} key={group.key} group={group} self={self} peer={partner} observers={groupObservers}/>
  ),[groups,groupObservers,partner,self,quotes])
  return <section style={background.style} className="relative isolate flex min-w-0 flex-1 flex-col overflow-hidden bg-[linear-gradient(150deg,#e2f2f3,#edf0fb_55%,#e6f5ed)] dark:bg-[linear-gradient(150deg,#102330,#181d30)]">
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 z-10 h-[calc(max(8px,env(safe-area-inset-top))+86px)] backdrop-blur-[5px] [mask-image:linear-gradient(to_bottom,black_65%,transparent)]"/>
    <div className="absolute inset-x-2 top-[max(8px,env(safe-area-inset-top))] z-20 flex h-[54px] items-center justify-between gap-2">
      <Link to="/direct" className={icon+" !size-11 bg-background shadow-sm ring-1 ring-black/5"} aria-label={tr("返回私信")}><ChevronLeft size={23}/></Link>
      {page && <>
        <Link to={"/user/"+page.user.id} className="flex min-w-0 h-full flex-1 items-center gap-2 rounded-full pl-1.5 pr-2 bg-background shadow-sm ring-1 ring-black/5">
        <Avatar user={page.user} small active={!!(online&&!page.blocked&&presence?.online)}/><div className="min-w-0"><strong className="block truncate leading-5">{page.user.name}</strong>{online&&!page.blocked&&presence&&(presence.online||!!presence.lastActive)&&<span className={"block text-[11px] leading-4 [overflow-wrap:anywhere] "+(presence.online?"text-emerald-600":"text-muted-foreground")}>{presenceLabel(presence,Date.now(),locale)}</span>}</div></Link>
        {!page.blocked && page.strangerRemaining===-1 && <button type="button" aria-label={locale==="my-MM"?"ဖုန်းခေါ်ရန်":"发起通话"} className={icon+" !size-11 bg-background shadow-sm ring-1 ring-black/5"} onClick={()=>window.dispatchEvent(new CustomEvent("rtc-dial",{detail:{owner,peer,name:page.user.name}}))}><Phone size={19}/></button>}
        <button type="button" aria-label={tr("会话选项")} aria-expanded={menu} className={icon+" !size-11 bg-background shadow-sm ring-1 ring-black/5"} onClick={()=>setMenu(!menu)}><MoreHorizontal size={20}/></button>
        {settings&&<TranslationSettings owner={owner} close={()=>setSettings(false)}/>}
        {backgroundOpen&&<ChatBackgroundSettings value={background.value} onChange={background.save} close={()=>setBackgroundOpen(false)}/>}
        {menu && <div className="absolute right-3 top-16 z-10 grid rounded-xl border bg-background p-2 text-sm">
          <button className="rounded-xl px-5 py-3 hover:bg-muted" onClick={()=>{setMenu(false);setSettings(true)}}>{tr("翻译设置")}</button>
          <button className="rounded-xl px-5 py-3 hover:bg-muted" onClick={()=>{setMenu(false);setBackgroundOpen(true)}}>{tr("聊天背景")}</button>
          <button className="rounded-xl px-5 py-3 hover:bg-muted" onClick={()=>{setMenu(false);void manage(owner,page.user,tr,"remark")}}>{tr("备注")}</button>
          <button className="rounded-xl px-5 py-3 text-red-600" onClick={()=>{setMenu(false);void manage(owner,page.user,tr,"clear")}}>{tr("清空消息")}</button>
          <button className="rounded-xl px-5 py-3 hover:bg-muted" onClick={()=>{setMenu(false);setReport(true)}}>{tr("举报用户")}</button>
          <button className="rounded-xl px-5 py-3 text-rose-600 hover:bg-muted" onClick={block}>{page.blocked?tr("解除拉黑"):tr("拉黑用户")}</button>
        </div>}
        <UserReportDialog open={report} onOpenChange={setReport} dataId={page.user.id} dataType="user"/>
      </>}
    </div>
    <div ref={box} role="log" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-[calc(max(8px,env(safe-area-inset-top))+62px)] [overflow-anchor:none] md:px-7" onClick={()=>setMenu(false)}
      onScroll={e=>{const el=e.currentTarget;revealJump(el);if(pending && !detached && el.scrollHeight-el.clientHeight-el.scrollTop<32){setPending(false);refreshPeer(peer)}}}>
      {page?.more && <button className="mx-auto block rounded-full bg-background px-4 py-2 text-xs text-teal-600" disabled={!!paging||jumping} onClick={()=>void move("older")}>{tr("查看更早消息")}</button>}
      {!error && !page && <p className="text-center text-sm">{tr("正在打开会话…")}</p>}
      {page && !echoes.length && !page.rows.length && <div className="mt-14 text-center text-sm text-muted-foreground"><p className="mb-2 text-2xl">👋</p>{tr("和{name}打个招呼吧",{name:page.user.name})}</div>}
      <MessageActions.Provider value={messageAction}>{historyGroups}</MessageActions.Provider>
      {page && !detached && echoes.map(({attempt,state,error:reason})=>
        <div key={attempt.id} className="mb-2 flex flex-col items-end gap-1">
          <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-[#dce8ff] px-3 py-2 text-[15px] leading-relaxed text-[#192b48] [overflow-wrap:anywhere] dark:bg-indigo-800 dark:text-white">{attempt.text}</p>
          {state==="failed" ?
            <div className="flex max-w-full flex-wrap items-center justify-end gap-x-2 text-xs leading-relaxed text-rose-700 dark:text-rose-300">
              <span role="alert">{tr(reason||"发送失败，请重试")}</span>
              <button type="button" className="min-h-10 px-2 font-semibold underline disabled:opacity-50" disabled={!online||textBusy||uploading||page.blocked||page.strangerRejected||page.strangerRemaining===0} onClick={()=>startText(attempt,true)}>{tr("重新发送")}</button>
              <button type="button" className={icon} aria-label={tr("移除本地消息")} onClick={()=>outbox.dismiss(owner,peer,attempt)}><X size={16}/></button>
            </div> :
            <span role="status" className={muted}>{tr(state==="sending"?"发送中...":"已发送")}</span>}
        </div>)}
      {detached && <button className="mx-auto block rounded-full bg-background px-4 py-2 text-xs text-teal-600 disabled:opacity-50" disabled={!!paging||jumping} onClick={()=>void move("newer")}>{tr("查看较新消息")}</button>}
    </div>
    <div ref={dock} className="absolute inset-x-0 bottom-0 z-10 flex flex-col">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-full h-7 backdrop-blur-[5px] [mask-image:linear-gradient(to_top,black,transparent)]"/>
      <button ref={jumpButton} hidden type="button" disabled={jumping} aria-label={tr("返回最新消息")}
        className="absolute bottom-full right-3 mb-2 size-11 rounded-full bg-background shadow-md ring-1 ring-black/5 disabled:opacity-50"
        onClick={()=>{if(jumpButton.current)jumpButton.current.hidden=true;if(detached)jumpLatest();else{bottom();refreshPeer(peer)}}}>
        <ChevronDown className="mx-auto" size={23}/>
      </button>
      {(pending||jumping) && <button disabled={jumping} onClick={()=>{if(detached)jumpLatest();else{bottom();refreshPeer(peer)}}} className="mx-auto rounded-full bg-teal-700 px-4 py-2 text-xs text-white">{tr(jumping?"正在加载…":"新消息 ↓")}</button>}
    {error && <button className="rounded-lg bg-background/90 p-2 text-sm text-rose-600" onClick={()=>refreshPeer(peer)}>{error}</button>}
    {page && (page.blocked ? <button onClick={block} className="bg-background p-5 text-sm">{tr("已拉黑，点击解除")}</button> : page.needsProfile ? <Link className="block bg-background px-5 py-4 text-center text-sm font-medium leading-loose text-indigo-600" to="/partners?edit=1">{tr("请先公开语伴资料并填写国籍、母语和学习语言")} →</Link> : <Composer reply={reply} clearReply={()=>setReply(undefined)} online={online} textBusy={textBusy} startText={startText} setUploading={setUploading} peer={peer} owner={owner} remaining={page.strangerRemaining} rejected={page.strangerRejected} onSent={()=>{const current=pageRef.current;if(current&&!atLatest(current.rows,current.last))jumpLatest();else refreshPeer(peer)}}/>)}
    </div>
  </section>
}

function Composer({reply,clearReply,peer,owner,remaining,rejected,onSent,startText,textBusy,setUploading,online}:{reply?:Note;clearReply:()=>void;online:boolean;startText:(attempt:SendAttempt)=>boolean;textBusy:boolean;setUploading:(value:boolean)=>void;peer:string;owner:string;remaining?:number;rejected?:boolean;onSent:()=>void}) {
  const tr=usePortalText()
  const [text,setText]=React.useState(()=>owner&&cacheOwner===owner?drafts.get(peer)||"":"")
  const [file,setFile]=React.useState<Blob>()
  const [preview,setPreview]=React.useState("")
  const [busy,setBusy]=React.useState(false)
  const [sending,setSending]=React.useState(false)
  const input=React.useRef<HTMLTextAreaElement>(null)
  const sendLock=React.useRef(false)
  const attemptRef=React.useRef<SendAttempt|undefined>(undefined)
  React.useEffect(()=>rememberDraft(owner,peer,text),[owner,peer,text])
  const [translating,setTranslating]=React.useState(false)
  const [error,setError]=React.useState("")
  const restricted = rejected || remaining === 0
  React.useEffect(()=>{
    if(!file){setPreview("");return}
    const url=URL.createObjectURL(file)
    setPreview(url)
    return ()=>URL.revokeObjectURL(url)
  },[file])
  const [settings,setSettings]=React.useState(false)
  const draftHold=useHold(()=>setSettings(true))
  async function translateDraft(){
    const original=text.trim();if(!original||translating||sending)return
    setTranslating(true);setError("")
    try{const data=await translateText(owner,original,preferredTarget(original));setText(current=>current.trim()===original?data.text:current)}catch{setError(tr("翻译暂不可用，请稍后重试"))}finally{setTranslating(false)}
  }
  async function send() {
    if(restricted||textBusy||busy||sendLock.current||translating||(!text.trim()&&!file))return
    if(navigator.onLine===false){setError(tr("网络未连接，草稿已保留"));return}
    if(!file){
      if(!startText({...prepareSend(undefined,text.trim()),replyId:reply?.id})){
        setError(tr("请先处理未发送的消息"))
        return
      }
      clearReply();rememberDraft(owner,peer,"")
      setText("");setError("")
      if(input.current)input.current.style.height="auto"
      return
    }
    sendLock.current=true;setSending(true);setUploading(true);setError("")
    const ctrl=new AbortController()
    const timer=window.setTimeout(()=>ctrl.abort(),120000)
    const original=text
    try {
      const attempt={...prepareSend(attemptRef.current?.replyId===reply?.id?attemptRef.current:undefined,original.trim(),file),replyId:reply?.id}
      attemptRef.current=attempt
      const form=new FormData()
      form.append("text",attempt.text)
      if(attempt.replyId)form.append("replyId",String(attempt.replyId))
      if(attempt.file)form.append("file",attempt.file,"message")
      await post(owner,"send",peer,form,ctrl.signal,attempt.id)
      attemptRef.current=undefined
      if(cacheOwner===owner&&drafts.get(peer)===original)rememberDraft(owner,peer,"")
      clearReply();setText("");setFile(undefined)
      onSent()
    } catch(e) {
      if(e instanceof ApiError&&(e.status||0)<500&&!ctrl.signal.aborted)setError(tr(e.message))
      else {setError(tr("发送结果未确认，可重试同一条消息"));refreshPeer(peer)}
    } finally {window.clearTimeout(timer);sendLock.current=false;setSending(false);setUploading(false)}
  }
  return <div className="bg-transparent px-3 pt-1 pb-[max(10px,env(safe-area-inset-bottom))]">
    {reply&&<div className="mb-1 flex items-center gap-2 rounded-xl border-l-4 border-indigo-500 bg-background px-3 text-sm"><span className="flex-1 truncate">{tr("回复：")}{reply.text||tr("语音消息")}</span><button aria-label={tr("取消回复")} className={icon} onClick={clearReply}><X size={16}/></button></div>}
    {remaining !== undefined && remaining >= 0 && <p className="mx-auto mb-1 w-fit rounded-xl bg-background/90 px-3 text-center text-xs text-muted-foreground">{rejected ? tr("对方不接收陌生人消息") : remaining ? tr("还可发送{n}条，对方回复后可继续",{n:remaining}) : tr("请等待对方回复后继续聊天")}</p>}
    {!online && <p role="status" className="mb-1 rounded-lg bg-background/90 p-1 text-xs text-muted-foreground">{tr("网络未连接，草稿已保留")}</p>}
    {error && <p role="alert" className="mb-1 rounded-lg bg-background/90 p-1 text-sm text-rose-600">{error}</p>}
    {file && preview && <div className="mb-2 flex items-center gap-2">
      <VoiceBubble key={preview} src={preview}/>
      <button aria-label={tr("移除附件")} className={icon} disabled={sending} onClick={()=>setFile(undefined)}><X size={16}/></button>
    </div>}
    <div className="flex flex-wrap items-end gap-1 rounded-[26px] border border-border/60 bg-background shadow-md p-1 text-indigo-700 dark:border-indigo-900 dark:text-indigo-300">
      <textarea ref={input} rows={1} disabled={sending || restricted} maxLength={2000} placeholder={tr("写消息…")} aria-label={tr("消息内容")} value={text}
        className="min-h-10 min-w-[72px] flex-1 resize-none rounded-2xl bg-transparent px-2 py-2 text-base text-foreground outline-none"
        onChange={e=>{setText(e.target.value);rememberDraft(owner,peer,e.target.value);e.target.style.height="auto";e.target.style.height=Math.min(e.target.scrollHeight,112)+"px"}}
        onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer:fine)").matches){e.preventDefault();void send()}}}/>
      {settings&&<TranslationSettings owner={owner} close={()=>setSettings(false)}/>}
      <button {...draftHold} type="button" aria-label={tr("翻译草稿")} className={icon} disabled={sending||translating} onClick={()=>void translateDraft()}><Languages size={19}/></button>
      {(!file&&(!text.trim()||busy))?<AudioInput compact recordOnly disabled={sending || textBusy || restricted} onChange={()=>{}} onBusy={setBusy} onLocal={setFile}/>:<button aria-label={tr("发送")} onClick={send} disabled={!online||restricted||busy||textBusy||sending||translating||(!text.trim()&&!file)} className="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-indigo-600 text-white disabled:opacity-40"><Send size={18}/></button>}
    </div>
  </div>
}

const translations = new Map<string,string>()
const MessageText=React.memo(function MessageText({note,quote,owner,quick=false,lastInRun=false,children}:{note:Note;quote?:Note;owner:string;quick?:boolean;lastInRun?:boolean;children?:React.ReactNode}) {
  const tr=usePortalText()
  const [open,setOpen]=React.useState(false)
  const [result,setResult]=React.useState("")
  const [expanded,setExpanded]=React.useState(false)
  const [error,setError]=React.useState("")
  const [busy,setBusy]=React.useState(false)
  const action=React.useContext(MessageActions)
  const hold=useHold(()=>{setError("");setOpen(true)})
  function choose(key:string){setOpen(false);action(key,note)}
  const [settings,setSettings]=React.useState(false)
  const settingsHold=useHold(()=>{setOpen(false);setSettings(true)})
  async function translate(targetLanguage=preferredTarget(note.text)){
    if(busy)return
    const key=translationVersion()+":"+owner+":"+note.id+":"+targetLanguage+":"+note.text
    const cached=translations.get(key)
    if(cached){setResult(cached);setExpanded(true);setOpen(false);return}
    setBusy(true);setError("")
    try {
      const data=await translateText(owner,note.text,targetLanguage)
      if(cacheOwner===owner){translations.set(key,data.text);while(translations.size>128)translations.delete(translations.keys().next().value!)}
      setResult(data.text);setExpanded(true);setOpen(false)
    }catch{setError(tr("翻译暂不可用，请稍后重试"))}finally{setBusy(false)}
  }
  return <div className="flex min-w-0 max-w-[calc(100%_-_48px)] items-end gap-1 md:max-w-[75%]">
    <div className={"min-w-0 rounded-[16px] px-3 py-2 text-[15px] leading-relaxed "+(note.mine?"bg-[#d2f6df] text-[#17382d] dark:bg-indigo-800 dark:text-white":"bg-background")+(lastInRun?(note.mine?" rounded-br-sm":" rounded-bl-sm"):"")}>
    <div {...hold} tabIndex={0} style={{WebkitTouchCallout:"none",userSelect:"none"}} aria-label={tr("消息，长按或按菜单键操作")}>
    {!!note.replyId&&<div className="mb-1 max-w-64 truncate rounded-lg border-l-2 border-indigo-400 bg-black/5 px-2 py-1 text-xs leading-relaxed">{tr("回复：")}{quote?.recalled?tr("消息已撤回"):quote?(quote.text||tr("语音消息")):tr("原消息不可用")}</div>}
    {children}
    {note.recalled?<p className={muted}>{tr("消息已撤回")}</p>:note.text&&<p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{note.text}</p>}
    </div>
    {!open && error && <p role="alert" className="mt-1 text-xs text-rose-600">{error}</p>}
    {result && <div className="mt-2 border-t border-current/15 pt-1.5 text-sm"><button type="button" aria-label={expanded?tr("折叠译文"):tr("展开译文")} aria-expanded={expanded} className="flex w-full items-center justify-between gap-2 text-xs text-muted-foreground" onClick={()=>setExpanded(v=>!v)}><span>译文</span>{expanded?<ChevronUp size={14}/>:<ChevronDown size={14}/>}</button>{expanded && <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{result}</p>}</div>}
    {settings&&<TranslationSettings owner={owner} close={()=>{setSettings(false);setResult("")}}/>}
    {open&&<Sheet close={()=>setOpen(false)}>
      {!note.mine&&note.text&&<>
        <button {...settingsHold} disabled={busy} onClick={()=>{setOpen(false);void translate()}}>{tr("翻译")}</button>
      </>}
      {!note.mine&&!note.recalled&&<button onClick={()=>choose("reply")}>{tr("回复")}</button>}
      {note.text&&<button onClick={()=>{void navigator.clipboard?.writeText(note.text);setOpen(false)}}>{tr("复制")}</button>}
      {note.mine&&!note.recalled&&<button onClick={()=>choose("recall")}>{tr("撤回")}</button>}
      <button className="text-red-600" onClick={()=>choose("delete")}>{tr("删除")}</button>
    </Sheet>}
    </div>
    {quick && !open && <button {...settingsHold} type="button" aria-label={busy?tr("翻译中"):result?(expanded?tr("折叠译文"):tr("展开译文")):tr("翻译对方最后一条消息")} title={tr("翻译")} className="mb-0.5 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-40" disabled={busy} onClick={()=>{if(result){setExpanded(v=>!v);return}const target=preferredTarget(note.text);void translate(target)}}><Languages size={18}/></button>}
  </div>
})

type GroupProps = {
  quotes:Map<number,Note>
  group:HistoryGroup<Note>
  self:Person
  peer:Person
  observers:ReturnType<typeof createChatGroupObservers>
}
function samePerson(a:Person,b:Person) {
  return a.id===b.id && a.name===b.name && a.avatar===b.avatar && a.country===b.country && a.remark===b.remark
}

// Build bubble elements only for mounted groups. A metadata refresh can
// return a new peer object even when the name and avatar have not changed.
const VirtualGroup=React.memo(function VirtualGroup({quotes,group,self,peer,observers}:GroupProps) {
  const tr=usePortalText()
  const owner=self.id
  const node=React.useRef<HTMLDivElement>(null)
  const height=React.useRef(0)
  const [near,setNear]=React.useState(true)
  const [playing,setPlaying]=React.useState(false)
  const [focused,setFocused]=React.useState(false)
  const visible=near||playing||focused
  React.useEffect(()=>{
    const el=node.current
    if(!el)return
    return observers.watchIntersection(el,near=>{
      if(!near && el.offsetHeight)height.current=el.offsetHeight
      setNear(near)
    })
  },[observers])
  React.useEffect(()=>{
    const el=node.current
    if(!visible||!el)return
    height.current=el.offsetHeight
    return observers.watchResize(el,()=>{if(el.offsetHeight)height.current=el.offsetHeight})
  },[visible,observers])
  return <div ref={node} className="flow-root" style={visible?undefined:{height:height.current}}
    onPlayCapture={()=>setPlaying(true)} onPauseCapture={()=>setPlaying(false)} onEndedCapture={()=>setPlaying(false)}
    onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
    {visible && group.notes.map((n,i)=>{
        const url="/api/direct/media/"+n.id+"?account="+encodeURIComponent(owner)
        const previous=group.notes[i-1]||group.previous
        const next=group.notes[i+1]||group.next
        const lastInRun=!next || next.mine!==n.mine || next.time-n.time>300000
        const sender=n.mine ? self : peer
        return <div key={n.id} data-note-id={n.id} style={{contentVisibility:"auto",containIntrinsicSize:"auto 80px"}}>
          {(!previous || n.time-previous.time>300000) && <p className={"my-2 text-center "+muted}>{stamp(n.time)}</p>}
          <div className={"flex items-end gap-2 "+(lastInRun?"mb-2":"mb-0.5")+" "+(n.mine?"justify-end":"justify-start")}>
            {!n.mine && <span className="size-10 shrink-0">{lastInRun && <Avatar user={sender} small/>}</span>}
            <MessageText key={n.id+":"+!!n.recalled} quote={quotes.get(n.replyId||0)} note={n} owner={owner} quick={n.id===group.quick} lastInRun={lastInRun}>
              {n.mime.startsWith("audio/") ? <VoiceBubble src={url}/> : n.mime && <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={tr("私信图片")} loading="lazy" className="h-44 w-52 max-w-full rounded-xl object-contain"/></a>}
            </MessageText>

          </div>
        </div>
      })}
  </div>
},(a,b)=>a.observers===b.observers && samePerson(a.self,b.self) &&
  samePerson(a.peer,b.peer) && sameHistoryGroup(a.group,b.group) && !a.group.notes.some(n=>n.replyId&&a.quotes.get(n.replyId)!==b.quotes.get(n.replyId)))
