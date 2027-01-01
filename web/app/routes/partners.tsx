import * as React from "react"
import { Link } from "react-router"
import { ArrowLeft, MessageCircle, SlidersHorizontal, SquarePen, Languages, X } from "lucide-react"
import { usePortalText, useI18n, setPortalLanguage } from "@/lib/i18n/provider"
import { useCurrentUser } from "@/components/app/app-provider"
import { usePresenceTick } from "@/components/direct-badge"
import { usePortal } from "@/components/layout/portal-nav"
import { applyPresence, presenceLabel, partnerWindow, type Presence } from "@/components/partner-presence"
import { apiFetch } from "@/lib/api/client"
import { requireUser, requireUserClient } from "../route-helpers/auth"

export async function loader(args:{request:Request}) {await requireUser(args);return null}
export async function clientLoader(args:{request:Request}) {await requireUserClient(args);return null}
export const meta=()=>[{title:"语伴 · Talkami"},{name:"robots",content:"noindex,nofollow"}]
type Profile={visible:boolean;native:string;learning:string;hsk:number;intro:string;country:string;rejectStrangers:boolean;showPresence:boolean}
type Person={id:string;name:string;avatar:string}
type Entry={user:Person;profile:Pick<Profile,"native"|"learning"|"hsk"|"intro"|"country">;presence?:Presence}
type Page={rows:Entry[];cursor:string;more:boolean}
type Filters={native:string;learning:string;hsk:string;online:boolean}
const empty:Profile={visible:false,native:"",learning:"",hsk:0,intro:"",country:"",rejectStrangers:false,showPresence:false}
const defaultFilters:Filters={native:"",learning:"",hsk:"0",online:false}
const languages=[["zh","中文"],["my","缅甸语"],["en","英语"],["th","泰语"],["vi","越南语"],["ja","日语"],["ko","韩语"],["id","印尼语"],["other","其他"]]
const countries=[["MM","缅甸"],["CN","中国"],["TH","泰国"],["SG","新加坡"],["MY","马来西亚"],["JP","日本"],["KR","韩国"],["VN","越南"],["ID","印度尼西亚"],["LA","老挝"],["KH","柬埔寨"],["US","美国"],["IN","印度"],["BD","孟加拉国"],["GB","英国"],["AU","澳大利亚"]]
const name=(id:string)=>languages.find(l=>l[0]===id)?.[1]||"未设置"
const localFlagCN="data:image/png;base64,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"
const localFlagMM="data:image/png;base64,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"
function flag(country?:string){return country&&countries.some(([c])=>c===country)?String.fromCodePoint(...Array.from(country,c=>127397+c.charCodeAt(0))):""}
const field="w-full rounded-xl border bg-background px-3 py-2.5 text-sm text-foreground"
const button="rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
const rowHeight=124
// Never persist directory data to localStorage. One account, one filter, short TTL.
let snapshot:{owner:string;filters:Filters;page:Page;scroll:number;at:number}|undefined
function Language({value,onChange,placeholder}:{value:string;onChange:(s:string)=>void;placeholder:string}) {
 const tr=usePortalText()
 return <select aria-label={placeholder} className={field} value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{languages.map(([id,label])=><option value={id} key={id}>{tr(label)}</option>)}</select>
}
const PartnerRow=React.memo(function PartnerRow({entry}:{entry:Entry;clock:number}) {
 const tr=usePortalText()
 const {locale}=useI18n()
 const {user,profile:p,presence}=entry
 return <article style={{height:rowHeight}} className="flex items-center gap-3 border-b border-border/60 px-4 py-3">
  <Link to={"/user/"+user.id} className="relative grid size-14 shrink-0 place-items-center rounded-full bg-indigo-100 text-lg font-bold text-indigo-700">
    {user.avatar?<img loading="lazy" decoding="async" width={56} height={56} className="size-full rounded-full object-cover" alt="" src={user.avatar}/>:user.name.slice(0,1)}
    {presence?.online&&<span aria-label={tr("在线")} className="absolute top-0 right-0 size-3.5 rounded-full border-2 border-background bg-emerald-500"/>}
    {flag(p.country)&&<span className="absolute -bottom-1 -right-1 grid size-6 place-items-center overflow-hidden rounded-full border-2 border-background bg-background shadow-sm" role="img" aria-label={tr(countries.find(([id])=>id===p.country)?.[1]||"")}><img src={p.country==="CN"?localFlagCN:p.country==="MM"?localFlagMM:"https://flagcdn.com/w40/"+p.country.toLowerCase()+".png"} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover"/></span>}
  </Link>
  <div className="min-w-0 flex-1">
   <Link to={"/user/"+user.id} className="block truncate font-semibold">{user.name}</Link>
   <p className="truncate text-xs leading-[1.8] text-muted-foreground">{tr(name(p.native))} → {tr(name(p.learning))}{p.hsk>0?" · HSK "+p.hsk:""}</p>
   <p className="truncate text-xs leading-[1.8] text-muted-foreground">{p.intro||tr("期待一起练习语言")}</p>
   {presence&&<p className={"truncate text-[11px] leading-[1.8] "+(presence.online?"text-emerald-600":"text-muted-foreground")}>{presenceLabel(presence,Date.now(),locale)}</p>}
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
 const tick=usePresenceTick()
 const initial=React.useRef(owner&&snapshot?.owner===owner&&Date.now()-snapshot.at<30000?snapshot:undefined).current
 const [filters,setFilters]=React.useState(initial?.filters||defaultFilters)
 const [profile,setProfile]=React.useState<Profile>()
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
 const active=React.useRef<Page|undefined>(initial?.page)
 const position=React.useRef(initial?.scroll||0)
 const fetchedAt=React.useRef(initial?.at||0)
 const filterRef=React.useRef(filters);filterRef.current=filters
 const key=JSON.stringify(filters)
 const loadedKey=React.useRef(initial?JSON.stringify(initial.filters):"")
 const [revision,refresh]=React.useReducer(n=>n+1,0)
 const busyRef=React.useRef(false)
 React.useEffect(()=>{
  if(snapshot?.owner!==owner)snapshot=undefined
  return()=>{request.current?.abort();if(owner&&active.current&&active.current.rows.length<=480)snapshot={owner,filters:filterRef.current,page:active.current,scroll:position.current,at:fetchedAt.current}}
 },[owner])
 React.useEffect(()=>{
  const ctrl=new AbortController()
  apiFetch<Profile>("/api/direct/partner",{signal:ctrl.signal}).then(p=>{if(!ctrl.signal.aborted){setProfile(p);setDraft(p)}}).catch(()=>{})
  return ()=>ctrl.abort()
 },[revision])
 const load=React.useCallback(async(cursor?:string)=>{
  if(!owner||busyRef.current)return
  const ctrl=new AbortController();request.current=ctrl;busyRef.current=true;setBusy(true);setError("")
  try {
   const p=await apiFetch<Page>("/api/direct/partners",{params:{native:filters.native,learning:filters.learning,hsk:filters.hsk,online:filters.online?"1":"0",before:cursor||""},signal:ctrl.signal})
   if(ctrl.signal.aborted)return
   const old=active.current
   if(cursor&&p.more&&p.cursor===cursor)throw Error("cursor")
   const next=cursor&&old?{...p,rows:[...new Map([...old.rows,...p.rows].map(row=>[row.user.id,row])).values()]}:p
   active.current=next;fetchedAt.current=Date.now();setList(next)
  }catch{if(!ctrl.signal.aborted)setError(tr("语伴加载失败，请重试"))}
  finally{if(request.current===ctrl){busyRef.current=false;setBusy(false);request.current=null}}
 },[owner,key])
 React.useEffect(()=>{
  if(loadedKey.current===key&&active.current){if(box.current)box.current.scrollTop=position.current;return}
  loadedKey.current=key
  request.current?.abort();request.current=null;busyRef.current=false
  active.current=undefined;setList(undefined);position.current=0;setScroll(0)
  if(box.current)box.current.scrollTop=0
  void load()
 },[key,owner,load])
 React.useEffect(()=>{
  const el=box.current;if(!el)return
  const update=()=>{setHeight(el.clientHeight)}
  update()
  const observer=new ResizeObserver(update);observer.observe(el);return()=>observer.disconnect()
 },[])
 const {start,end}=partnerWindow(list?.rows.length||0,scroll,height,rowHeight)
 const visible=(list?.rows||[]).slice(start,end)
 const windowRef=React.useRef({start,visible})
 windowRef.current={start,visible}
 const handledTick=React.useRef(0)
 React.useEffect(()=>{
  if(!tick||tick===handledTick.current)return
  handledTick.current=tick
  const ctrl=new AbortController()
  const timer=window.setTimeout(()=>{
   if(document.hidden||busyRef.current||!active.current||Date.now()-fetchedAt.current<5000)return
   // An empty online-only result must be able to discover the next login.
   if(!active.current.rows.length&&filterRef.current.online){void load();return}
   const {start,visible}=windowRef.current
   const ids=visible.slice(0,24).map(r=>r.user.id)
   if(!ids.length)return
   apiFetch<Record<string,Presence>>("/api/direct/presence",{params:{ids:ids.join(",")},signal:ctrl.signal}).then(data=>{
    if(ctrl.signal.aborted||!active.current||JSON.stringify(filterRef.current)!==key)return
    const rows=applyPresence(active.current.rows,start,ids,data,filterRef.current.online)
    if(rows===active.current.rows)return
    const page={...active.current,rows}
    active.current=page;setList(page)
   }).catch(()=>{})
  },400)
  return()=>{window.clearTimeout(timer);ctrl.abort()}
 },[tick,key,load])
 React.useEffect(()=>{
  if(list?.more&&!!list.cursor&&!busy&&!error&&end>=list.rows.length-4)void load(list.cursor)
 },[list?.cursor,list?.more,busy,error,end,load])
 async function save(e:React.FormEvent) {
  e.preventDefault();setSaving(true);setError("")
  try {
   const p=await apiFetch<Profile>("/api/direct/partner",{method:"POST",headers:{"X-Direct":"1"},body:draft})
   setProfile(p);setEditing(false)
  }catch(e){setError(e instanceof Error?tr(e.message):tr("保存失败"))}finally{setSaving(false)}
 }
 function reload(){request.current?.abort();request.current=null;busyRef.current=false;active.current=undefined;setList(undefined);position.current=0;setScroll(0);if(box.current)box.current.scrollTop=0;void load();refresh()}
 return <main className={"fixed inset-x-0 top-0 z-40 flex flex-col bg-background text-foreground font-sans leading-[1.8] "+(portal?"h-dvh":"h-dvh")}>
  <header className="shrink-0 border-b px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))]">
   <div className="mx-auto flex max-w-xl items-center gap-3">
    {!portal&&<Link to="/direct" aria-label={tr("返回消息")}><ArrowLeft size={22}/></Link>}
    <h1 className="text-xl font-bold">{tr("语伴")}</h1>
    <button type="button" className="ml-auto rounded-full bg-muted p-2.5" aria-label="中文 / မြန်မာ" onClick={()=>setPortalLanguage(locale==="my-MM"?"zh":"my")}><Languages size={19}/></button>
    <button type="button" className="rounded-full bg-muted p-2.5" aria-label={tr("编辑语伴资料")} onClick={()=>{if(profile){setDraft(profile);setEditing(true)}else refresh()}}><SquarePen size={19}/></button>
    <button type="button" className="rounded-full bg-muted p-2.5" aria-label={tr("筛选")} aria-expanded={filter} onClick={()=>setFilter(!filter)}><SlidersHorizontal size={19}/></button>
   </div>
   <div className="mx-auto flex max-w-xl gap-2 pt-3 text-xs">
    {[[false,tr("全部")],[true,tr("在线")]].map(([on,label])=><button key={String(on)} className={"rounded-full px-3 py-2 "+(filters.online===on?"bg-indigo-100 text-indigo-700":"bg-muted")} onClick={()=>setFilters(f=>({...f,online:Boolean(on)}))}>{String(label)}</button>)}
    <button className="rounded-full bg-muted px-3 py-2" onClick={reload}>{tr("刷新")}</button>
   </div>
   {filter&&<div className="mx-auto mt-2 grid max-w-xl grid-cols-2 gap-2"><Language value={filters.native} onChange={native=>setFilters(f=>({...f,native}))} placeholder={tr("对方母语 · 全部")}/><Language value={filters.learning} onChange={learning=>setFilters(f=>({...f,learning}))} placeholder={tr("对方学习 · 全部")}/><select aria-label={tr("HSK筛选")} className={field} value={filters.hsk} onChange={e=>setFilters(f=>({...f,hsk:e.target.value}))}><option value="0">{tr("全部 HSK")}</option>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>HSK {i+1}</option>)}</select></div>}
  </header>
  <div ref={box} className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[calc(80px+env(safe-area-inset-bottom))]" onScroll={e=>{position.current=e.currentTarget.scrollTop;setScroll(Math.floor(position.current/rowHeight)*rowHeight)}}>
   <div className="mx-auto max-w-xl">
    <div aria-hidden style={{height:start*rowHeight}}/>
    {visible.map(row=><PartnerRow key={row.user.id} entry={row} clock={row.presence?.lastActive?tick:0}/>)}
    <div aria-hidden style={{height:Math.max(0,(list?.rows.length||0)-end)*rowHeight}}/>
    {error&&!editing?<button className="w-full p-4 text-sm text-rose-600" onClick={()=>void load(list?.cursor)}>{error}</button>:busy?<p className="p-4 text-center text-sm text-muted-foreground">{tr("正在寻找语伴…")}</p>:list&&!list.rows.length&&!list.more?<p className="p-8 text-center text-sm text-muted-foreground">{tr("暂无符合条件的语伴")}</p>:list?.more?<button onClick={()=>void load(list.cursor)} className="w-full p-4 text-sm text-indigo-600">{tr("查看更多")}</button>:null}
   </div>
  </div>
  {editing&&<div className="absolute inset-0 z-10 flex items-end justify-center bg-black/40 sm:items-center">
   <form onSubmit={save} className="max-h-[90%] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-background p-5 sm:rounded-3xl">
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{tr("编辑语伴资料")}</h2><button type="button" aria-label={tr("关闭")} onClick={()=>setEditing(false)}><X size={22}/></button></div>
    <div className="space-y-4">
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.visible} onChange={e=>setDraft({...draft,visible:e.target.checked})}/>{tr("公开我的语伴资料")}</label>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.showPresence} onChange={e=>setDraft({...draft,showPresence:e.target.checked})}/>{tr("公开在线及最近活跃状态")}</label>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.rejectStrangers} onChange={e=>setDraft({...draft,rejectStrangers:e.target.checked})}/>{tr("拒收陌生人发来的新消息")}</label>
     <Language value={draft.native} onChange={native=>setDraft({...draft,native})} placeholder={tr("选择母语")}/>
     <Language value={draft.learning} onChange={learning=>setDraft({...draft,learning})} placeholder={tr("选择学习语言")}/>
     <select aria-label={tr("HSK水平")} value={draft.hsk} onChange={e=>setDraft({...draft,hsk:Number(e.target.value)})} className={field}><option value={0}>{tr("HSK 未设置")}</option>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>HSK {i+1}</option>)}</select>
     <label className="block text-sm">{tr("国家或地区（可选）")}<select className={field} value={draft.country||""} onChange={e=>setDraft({...draft,country:e.target.value})}><option value="">{tr("不显示国旗")}</option>{countries.map(([id,label])=><option key={id} value={id}>{flag(id)} {tr(label)}</option>)}</select></label>
     <textarea maxLength={280} rows={3} placeholder={tr("介绍自己的学习目标和兴趣")} className={field} value={draft.intro} onChange={e=>setDraft({...draft,intro:e.target.value})}/>
     {error&&<p className="text-sm text-rose-600">{error}</p>}
     <button className={button+" w-full"} disabled={saving}>{saving?tr("保存中…"):tr("保存资料")}</button>
    </div>
   </form>
  </div>}
 </main>
}
