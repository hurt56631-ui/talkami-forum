import { FlagAvatar, countries } from "@/components/common/flag-avatar"
import * as React from "react"
import { Link, useLocation, useNavigate, useSearchParams } from "react-router"
import { ArrowLeft, MessageCircle, SlidersHorizontal, X } from "lucide-react"
import { usePortalText, useI18n } from "@/lib/i18n/provider"
import { useCurrentUser } from "@/components/app/app-provider"
import { useDirectOnline, usePresenceTick } from "@/components/direct-badge"
import { usePortal } from "@/components/layout/portal-nav"
import { createPartnerViews, mergePartnerPage, presenceDelay, applyPresence, presenceLabel, partnerWindow, type Presence } from "@/components/partner-presence"
import { directRequest } from "@/components/direct-api"
import { requireUser, requireUserClient } from "../route-helpers/auth"

export async function loader(args:{request:Request}) {await requireUser(args);return null}
export async function clientLoader(args:{request:Request}) {await requireUserClient(args);return null}
export const meta=()=>[{title:"语伴 · Talkami"},{name:"robots",content:"noindex,nofollow"}]
type Profile={identity?:{username:string;nickname:string;gender:string;description:string};visible:boolean;native:string;learning:string;hsk:number;intro:string;country:string;rejectStrangers:boolean;showPresence:boolean}
type Person={id:string;name:string;avatar:string}
type Entry={user:Person;profile:Pick<Profile,"native"|"learning"|"hsk"|"intro"|"country">;presence?:Presence}
type Page={rows:Entry[];cursor:string;more:boolean}
type Filters={native:string;learning:string;hsk:string;online:boolean}
const empty:Profile={visible:false,native:"",learning:"",hsk:0,intro:"",country:"",rejectStrangers:false,showPresence:false}
const defaultFilters:Filters={native:"",learning:"",hsk:"0",online:false}
const languages=[["zh","中文"],["my","缅甸语"],["en","英语"],["th","泰语"],["vi","越南语"],["ja","日语"],["ko","韩语"],["id","印尼语"],["other","其他"]]
const name=(id:string)=>languages.find(l=>l[0]===id)?.[1]||"未设置"
function flag(country?:string){return country&&countries.some(([c])=>c===country)?String.fromCodePoint(...Array.from(country,c=>127397+c.charCodeAt(0))):""}
const field="w-full rounded-xl border bg-background px-3 py-2.5 text-sm text-foreground"
const button="rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
const rowHeight=92
// Only the active filter survives route changes. Keep this directory in tab memory.
let snapshot:{owner:string;filters:Filters;page:Page;scroll:number;at:number}|undefined
function Language({value,onChange,placeholder}:{value:string;onChange:(s:string)=>void;placeholder:string}) {
 const tr=usePortalText()
 return <select aria-label={placeholder} className={field} value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{languages.map(([id,label])=><option value={id} key={id}>{tr(label)}</option>)}</select>
}
const PartnerRow=React.memo(function PartnerRow({entry,connected}:{entry:Entry;clock:number;connected:boolean}) {
 const tr=usePortalText()
 const {locale}=useI18n()
 const {user,profile:p}=entry
 const presence=connected?entry.presence:undefined
 return <article style={{height:rowHeight}} className="relative flex items-center gap-3 px-4 py-1">
  <Link to={"/user/"+user.id} aria-label={user.name} className={"relative flex size-14 shrink-0 rounded-full "+(presence?.online?"ring-2 ring-teal-400 ring-offset-2 ring-offset-background":"")}>
    <FlagAvatar size={56} country={p.country} label={tr(countries.find(([id])=>id===p.country)?.[1]||"")}>
    <span className="grid size-14 place-items-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700">
    {user.avatar?<img loading="lazy" decoding="async" width={56} height={56} className="size-full rounded-full object-cover" alt="" src={user.avatar}/>:user.name.slice(0,1)}
    </span></FlagAvatar>

  </Link>
  <div className="min-w-0 flex-1">
   <div className="flex items-center gap-2"><Link to={"/user/"+user.id} className="truncate font-semibold">{user.name}</Link>{presence?.online&&<p className="truncate text-[11px] leading-[1.8] text-emerald-600">{presenceLabel(presence,Date.now(),locale)}</p>}</div>
   <div className="my-0.5 flex min-w-0 items-center gap-[5px] text-[10.5px] leading-[1.8] font-extrabold">
    <span className="min-w-0 truncate rounded-lg bg-[rgba(194,245,222,.82)] px-[7px] py-[2px] text-[#24795b] dark:bg-emerald-950 dark:text-emerald-200">{tr(name(p.native))}</span>
    <b className="shrink-0 text-xs text-[#9da4ab]">⇋</b>
    <span className="min-w-0 truncate rounded-lg bg-[rgba(210,234,255,.84)] px-[7px] py-[2px] text-[#2676ae] dark:bg-sky-950 dark:text-sky-200">{tr(name(p.learning))}</span>
    {p.hsk>0&&<span className="shrink-0 font-medium text-muted-foreground">HSK {p.hsk}</span>}
   </div>
   <p className="truncate text-xs leading-[1.8] text-muted-foreground">{p.intro||tr("期待一起练习语言")}</p>

  </div>
  <div className="flex shrink-0 flex-col items-end gap-2">
   <Link to={"/direct?peer="+user.id} className="flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200"><MessageCircle size={14}/>{tr("打招呼")}</Link>
  </div>
 </article>
})
export default function Partners(){
 const me=useCurrentUser()
 return <PartnersContent key={me?.id||""} owner={me?.id||""}/>
}
function PartnersContent({owner}:{owner:string}) {
 const tr=usePortalText()
 const {locale}=useI18n()
 const portal=usePortal()
 const profileOnly=useLocation().pathname==="/user/edit-profile"
 const tick=usePresenceTick()
 const refreshTick=React.useRef(0)
 const connected=useDirectOnline()
 const initial=React.useRef(!profileOnly&&owner&&snapshot?.owner===owner&&Date.now()-snapshot.at<(snapshot.filters.online?45000:120000)?snapshot:undefined).current
 const [filters,setFilters]=React.useState(initial?.filters||defaultFilters)
 const [profile,setProfile]=React.useState<Profile>()
 const [profileLoading,setProfileLoading]=React.useState(false)
 const [profileError,setProfileError]=React.useState("")
 const profileRequest=React.useRef<AbortController|null>(null)
 const [draft,setDraft]=React.useState<Profile>(empty)
 const [editing,setEditing]=React.useState(false)
 const [filter,setFilter]=React.useState(false)
 const [list,setList]=React.useState<Page|undefined>(initial?.page)
 const [error,setError]=React.useState("")
 const [saving,setSaving]=React.useState(false)
 const [busy,setBusy]=React.useState(false)
 const [scroll,setScroll]=React.useState(initial?.scroll||0)
 const [height,setHeight]=React.useState(600)
 const box=React.useRef<HTMLDivElement>(null)
 const request=React.useRef<AbortController|null>(null)
 const failedCursor=React.useRef<string|undefined>(undefined)
 const active=React.useRef<Page|undefined>(initial?.page)
 const position=React.useRef(initial?.scroll||0)
 const fetchedAt=React.useRef(initial?.at||0)
 const filterRef=React.useRef(filters);filterRef.current=filters
 const key=JSON.stringify(filters)
 const loadedKey=React.useRef(initial?JSON.stringify(initial.filters):"")
 const busyRef=React.useRef(false)
 const [views]=React.useState(()=>createPartnerViews<Page>())
 const restoreScroll=React.useRef<number|undefined>(initial?.scroll)
 const recentPresence=React.useRef({key:"",at:0,ids:new Set<string>()})
 const refreshingRef=React.useRef(false)
 React.useEffect(()=>{
  if(!profileOnly)snapshot=undefined
  return()=>{request.current?.abort();profileRequest.current?.abort();profileRequest.current=null;if(owner&&active.current&&loadedKey.current===JSON.stringify(filterRef.current)&&active.current.rows.length<=480)snapshot={owner,filters:filterRef.current,page:active.current,scroll:position.current,at:fetchedAt.current}}
 },[owner])
 async function openEditor(){
  if(!owner||profileRequest.current)return
  setProfileError("")
  if(profile){setDraft(profile);setEditing(true);return}
  const ctrl=new AbortController();profileRequest.current=ctrl;setProfileLoading(true)
  try {
   const p=await directRequest<Profile>(owner,"/api/direct/partner",{signal:ctrl.signal})
   if(!ctrl.signal.aborted){setProfile(p);setDraft(p);setEditing(true)}
  }catch{if(!ctrl.signal.aborted)setProfileError(tr("加载失败，请重试"))}
  finally{if(profileRequest.current===ctrl){profileRequest.current=null;if(!ctrl.signal.aborted)setProfileLoading(false)}}
 }
 const [params,setParams]=useSearchParams()
 const navigate=useNavigate()
 const fromMe=React.useRef(profileOnly||params.get("from")==="me")
 function closeEditor(){setEditing(false);if(fromMe.current)navigate("/#me",{replace:true})}
 const info=draft.identity
 function identity(key:string,value:string){if(info)setDraft({...draft,identity:{...info,[key]:value}})}
 React.useEffect(()=>{
  if(profileOnly){if(owner&&!editing)void openEditor();return}
  if(owner && params.get("edit")==="1"){
   const next=new URLSearchParams(params)
   next.delete("edit")
   setParams(next,{replace:true})
   void openEditor()
  }
 },[owner,params,setParams])
 const [collapsed,setCollapsed]=React.useState(false)
 const pivot=React.useRef(0)
 React.useEffect(()=>{setCollapsed(false);pivot.current=position.current},[key,editing,filter])
 function scrollDirectory(e:React.UIEvent<HTMLDivElement>){
  const el=e.currentTarget
  const top=Math.max(0,Math.min(el.scrollTop,el.scrollHeight-el.clientHeight))
  const delta=top-pivot.current
  if(!filter&&!editing&&!profileLoading){
   if(top<12 || delta < -10){setCollapsed(false);pivot.current=top}
   else if(delta>24 && top>64 && el.scrollHeight-el.clientHeight>260){setCollapsed(true);pivot.current=top}
   else if((!collapsed&&delta<0)||(collapsed&&delta>0))pivot.current=top
  }
  position.current=top
  setScroll(Math.floor(top/rowHeight)*rowHeight)
 }
 const load=React.useCallback(async(cursor?:string,quiet=false)=>{
  if(profileOnly||!owner||busyRef.current||key!==loadedKey.current)return
  const ctrl=new AbortController();request.current=ctrl;busyRef.current=true;setBusy(true);setError("")
  try {
   const p=await directRequest<Page>(owner,"/api/direct/partners",{params:{native:filters.native,learning:filters.learning,hsk:filters.hsk,online:filters.online?"1":"0",before:cursor||""},signal:ctrl.signal})
   if(ctrl.signal.aborted)return
   const old=active.current
   if(p.more&&(!p.cursor||p.cursor===cursor))throw Error("cursor")
   const next=cursor&&old?{...p,rows:mergePartnerPage(old.rows,p.rows)}:p
   if(!cursor){
    // The reader may have started scrolling during an automatic refresh.
    if(old && position.current>0 && !refreshingRef.current)return
    restoreScroll.current=0
    position.current=0
    setScroll(0)
   }
   failedCursor.current=undefined
   active.current=next;fetchedAt.current=Date.now();setList(next)
   // The page response already contains presence for the returned rows.
   recentPresence.current={key,at:fetchedAt.current,ids:new Set(p.rows.map(row=>row.user.id))}
  }catch{if(!ctrl.signal.aborted){if(quiet&&active.current)return;failedCursor.current=cursor;setError(tr("语伴加载失败，请重试"))}}
  finally{if(request.current===ctrl){refreshingRef.current=false;busyRef.current=false;setBusy(false);request.current=null}}
 },[owner,key])
 React.useLayoutEffect(()=>{
  if(loadedKey.current===key&&active.current){
   if(position.current<1&&Date.now()-fetchedAt.current>=30000)void load()
   return
  }
  if(active.current)views.save(loadedKey.current,active.current,position.current,fetchedAt.current)
  request.current?.abort();request.current=null;busyRef.current=false;refreshingRef.current=false
  failedCursor.current=undefined;setBusy(false);setError("")
  loadedKey.current=key
  const cached=views.restore(key,Date.now(),filters.online)
  active.current=cached?.page
  fetchedAt.current=cached?.at||0
  position.current=cached?.scroll||0
  restoreScroll.current=position.current
  setList(active.current);setScroll(position.current)
  if(!cached||(position.current<1&&Date.now()-cached.at>=30000))void load()
 },[key,owner,load,views,filters.online])
 React.useLayoutEffect(()=>{
  if(box.current&&restoreScroll.current!==undefined&&list===active.current){
   box.current.scrollTop=restoreScroll.current
   restoreScroll.current=undefined
  }
 },[key,list])
 React.useEffect(()=>{
  const el=box.current;if(!el)return
  const update=()=>{setHeight(el.clientHeight)}
  update()
  const observer=new ResizeObserver(update);observer.observe(el);return()=>observer.disconnect()
 },[])
 // Revalidate the visible range on reconnect, even if the previous
 // response is still inside the normal presence throttle window.
 const reconnect=React.useRef(false)
 const [resumed,recheck]=React.useReducer((v:number)=>v+1,0)
 React.useEffect(()=>{
  if(!connected){
   reconnect.current=true
   recentPresence.current={key:"",at:0,ids:new Set()}
   return
  }
  function resume(){
   if(!reconnect.current||editing||busy||document.hidden)return
   reconnect.current=false
   if(error)void load(failedCursor.current)
   else if(filters.online && position.current<1)void load()
   else recheck()
  }
  resume()
  document.addEventListener("visibilitychange",resume)
  return()=>document.removeEventListener("visibilitychange",resume)
 },[connected,editing,busy,error,load,filters.online])
 const {start,end}=partnerWindow(list?.rows.length||0,scroll,height,rowHeight)
 const visible=(list?.rows||[]).slice(start,end)
 const windowRef=React.useRef({start,visible})
 windowRef.current={start,visible}
 React.useEffect(()=>{
  if(profileOnly||!connected||busy||error||editing)return
  const ctrl=new AbortController()
  const timer=window.setTimeout(()=>{
   if(window.navigator.onLine===false||document.hidden||busyRef.current||!active.current||key!==loadedKey.current)return
   // An online-only directory must discover new logins, not just remove
   // disconnected users. Refresh at the top without jumping a scrolled list.
   const now=Date.now()
   const interval=filterRef.current.online?45000:110000
   if(tick!==refreshTick.current && position.current<1 && now-fetchedAt.current>=interval){refreshTick.current=tick;void load(undefined,true);return}
   const {start,visible}=windowRef.current
   const ids=visible.slice(0,24).map(r=>r.user.id)
   if(!ids.length)return
   const recent=recentPresence.current
   if(recent.key===key&&(now-recent.at<5000||(now-recent.at<55000&&ids.every(id=>recent.ids.has(id)))))return
   directRequest<Record<string,Presence>>(owner,"/api/direct/presence",{params:{ids:ids.join(",")},signal:ctrl.signal}).then(data=>{
    if(ctrl.signal.aborted||!active.current||JSON.stringify(filterRef.current)!==key)return
    recentPresence.current={key,at:Date.now(),ids:new Set(ids)}
    const previous=active.current.rows
    const rows=applyPresence(previous,start,ids,data,filterRef.current.online)
    if(rows===active.current.rows)return
    if(rows.length<previous.length){
     const anchor=previous[Math.floor(position.current/rowHeight)]
     if(anchor){
      const index=rows.findIndex(row=>row.user.id===anchor.user.id)
      if(index>=0){
       const adjusted=index*rowHeight+position.current%rowHeight
       restoreScroll.current=adjusted;position.current=adjusted;setScroll(adjusted)
      }
     }
    }
    const page={...active.current,rows}
    active.current=page;setList(page)
   }).catch(()=>{})
  },presenceDelay(Date.now(),fetchedAt.current,recentPresence.current.at))
  return()=>{window.clearTimeout(timer);ctrl.abort()}
 },[tick,key,load,start,end,busy,error,editing,connected,resumed])
 React.useEffect(()=>{
  if(connected&&list===active.current&&list?.more&&!!list.cursor&&!busy&&!error&&!editing&&end>=list.rows.length-4)void load(list.cursor)
 },[list,busy,error,end,load,editing,connected])
 async function save(e:React.FormEvent) {
  e.preventDefault()
  if(info&&info.username.trim()!==profile?.identity?.username&&!window.confirm(tr("修改后请使用新用户名登录，确认修改？")))return
  setSaving(true);setError("")
  try {
   const p=await directRequest<Profile>(owner,"/api/direct/partner",{method:"POST",headers:{"X-Direct":"1"},body:draft})
   setProfile(p);closeEditor()
  }catch(e){setError(e instanceof Error?tr(e.message):tr("保存失败"))}finally{setSaving(false)}
 }
 function reload(){
  if(refreshingRef.current)return
  request.current?.abort();request.current=null;busyRef.current=false
  refreshingRef.current=true;views.clear()
  void load()
 }
 return <main className={"fixed inset-x-0 top-0 flex h-dvh flex-col bg-background text-foreground font-sans leading-[1.8] "+(editing?"z-[70]":"z-40")}>
  {profileOnly?<div className="m-auto text-center"><p>{profileError||tr("正在加载…")}</p><button onClick={closeEditor}>{tr("关闭")}</button></div>:<>
  <div className={"grid shrink-0 transition-[grid-template-rows] duration-200 motion-reduce:transition-none "+(collapsed?"grid-rows-[0fr]":"grid-rows-[1fr]")} onFocus={()=>setCollapsed(false)}>
  <div className="min-h-0 overflow-hidden">
  <header className="shrink-0 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
   <div className="mx-auto flex max-w-xl items-center gap-2">
    {!portal&&<Link to="/direct" aria-label={tr("返回消息")}><ArrowLeft size={22}/></Link>}
    {[[false,tr("全部")],[true,tr("在线")]].map(([on,label])=><button key={String(on)} className={"rounded-full px-3 py-2 text-xs "+(filters.online===on?"bg-indigo-100 text-indigo-700":"bg-muted")} aria-pressed={filters.online===on} onClick={()=>setFilters(f=>f.online===on?f:{...f,online:Boolean(on)})}>{String(label)}</button>)}
    <button type="button" className="ml-auto rounded-full bg-muted p-2.5" aria-label={tr("筛选")} aria-expanded={filter} onClick={()=>setFilter(!filter)}><SlidersHorizontal size={19}/></button>
   </div>
   {(profileLoading||profileError)&&<p role="status" className="mx-auto max-w-xl pt-2 text-xs text-muted-foreground">{profileError||tr("正在加载…")}</p>}
   {filter&&<div className="mx-auto mt-2 grid max-w-xl grid-cols-2 gap-2"><Language value={filters.native} onChange={native=>setFilters(f=>({...f,native}))} placeholder={tr("对方母语 · 全部")}/><Language value={filters.learning} onChange={learning=>setFilters(f=>({...f,learning}))} placeholder={tr("对方学习 · 全部")}/><select aria-label={tr("HSK筛选")} className={field} value={filters.hsk} onChange={e=>setFilters(f=>({...f,hsk:e.target.value}))}><option value="0">{tr("全部 HSK")}</option>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>HSK {i+1}</option>)}</select></div>}
  </header></div></div>
  <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(88px+env(safe-area-inset-bottom))]" onScroll={scrollDirectory}>
   <div className="mx-auto max-w-xl">
    <div aria-hidden style={{height:start*rowHeight}}/>
    {visible.map(row=><PartnerRow key={row.user.id} entry={row} connected={connected} clock={row.presence?.lastActive?tick:0}/>)}
    <div aria-hidden style={{height:Math.max(0,(list?.rows.length||0)-end)*rowHeight}}/>
    {error&&!editing?<button className="w-full p-4 text-sm text-rose-600" onClick={()=>failedCursor.current?void load(failedCursor.current):reload()}>{error}</button>:busy&&!list?.rows.length?<p className="p-4 text-center text-sm text-muted-foreground">{tr("正在寻找语伴…")}</p>:list&&!list.rows.length&&!list.more?<p className="p-8 text-center text-sm text-muted-foreground">{tr("暂无符合条件的语伴")}</p>:list?.more?<button disabled={busy} onClick={()=>void load(list.cursor)} className="w-full p-4 text-sm text-indigo-600">{tr("查看更多")}</button>:null}
   </div>
  </div>
  </>}
  {editing&&<div className="absolute inset-0 z-10 flex justify-center bg-background">
   <form onSubmit={save} className="h-full w-full max-w-lg overflow-y-auto rounded-t-3xl bg-background p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-3xl">
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{locale==="my-MM"?"ကိုယ်ရေးအချက်အလက်":"编辑资料"}</h2><button type="button" aria-label={tr("关闭")} onClick={closeEditor}><X size={22}/></button></div>
    <div className="space-y-4">
     {info&&<>
      <label className="block text-sm">{tr("昵称")}<small className="ml-2 text-muted-foreground">{locale==="my-MM"?"အများမြင်ရမယ့်အမည်":"聊天和论坛显示的名字"}</small><input className={field} required maxLength={16} value={info.nickname} onChange={e=>identity("nickname",e.target.value)}/></label>
      <label className="block text-sm">{tr("登录用户名")}<small className="ml-2 text-muted-foreground">{locale==="my-MM"?"အကောင့်ဝင်ဖို့ သုံးပါ":"用于登录账号"}</small><input className={field} autoCapitalize="none" maxLength={32} value={info.username} onChange={e=>identity("username",e.target.value)}/></label>
      <label className="block text-sm">{tr("性别")}<select className={field} value={info.gender} onChange={e=>identity("gender",e.target.value)}><option value="">{tr("未设置")}</option><option value="m">{tr("男")}</option><option value="f">{tr("女")}</option></select></label>
      <label className="block text-sm">{tr("个人简介")}<textarea rows={2} maxLength={280} className={field} value={info.description} onChange={e=>identity("description",e.target.value)}/></label>
     </>}
     <p className="text-xs leading-loose text-muted-foreground">{tr("公开资料后才能主动打招呼，每24小时最多联系10位新语伴。")}</p>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.visible} onChange={e=>setDraft({...draft,visible:e.target.checked})}/>{tr("公开我的语伴资料")}</label>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.showPresence} onChange={e=>setDraft({...draft,showPresence:e.target.checked})}/>{tr("公开在线及最近活跃状态")}</label>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.rejectStrangers} onChange={e=>setDraft({...draft,rejectStrangers:e.target.checked})}/>{tr("拒收陌生人发来的新消息")}</label>
     <Language value={draft.native} onChange={native=>setDraft({...draft,native})} placeholder={tr("选择母语")}/>
     <Language value={draft.learning} onChange={learning=>setDraft({...draft,learning})} placeholder={tr("选择学习语言")}/>
     <select aria-label={tr("HSK水平")} value={draft.hsk} onChange={e=>setDraft({...draft,hsk:Number(e.target.value)})} className={field}><option value={0}>{tr("HSK 未设置")}</option>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>HSK {i+1}</option>)}</select>
     <label className="block text-sm">{tr("国籍（必填）")}<select required className={field} value={draft.country||""} onChange={e=>setDraft({...draft,country:e.target.value})}><option disabled value="">{tr("请选择国籍")}</option>{countries.map(([id,label])=><option key={id} value={id}>{flag(id)} {tr(label)}</option>)}</select></label>
     <textarea maxLength={280} rows={3} placeholder={tr("介绍自己的学习目标和兴趣")} className={field} value={draft.intro} onChange={e=>setDraft({...draft,intro:e.target.value})}/>
     {error&&<p className="text-sm text-rose-600">{error}</p>}
     <button className={button+" w-full"} disabled={saving}>{saving?tr("保存中…"):tr("保存资料")}</button>
    </div>
   </form>
  </div>}
 </main>
}
