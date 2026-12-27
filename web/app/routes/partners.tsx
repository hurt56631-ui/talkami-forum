import * as React from "react"
import { Link } from "react-router"
import { ArrowLeft, ArrowRightLeft, MessageCircle, SlidersHorizontal, Users, X } from "lucide-react"
import { FollowButton } from "@/components/user/follow-button"
import { apiFetch } from "@/lib/api/client"
import { requireUser, requireUserClient } from "../route-helpers/auth"

export async function loader(args:{request:Request}) {await requireUser(args);return null}
export async function clientLoader(args:{request:Request}) {await requireUserClient(args);return null}
export const meta=()=>[{title:"语伴 · Talkami"},{name:"robots",content:"noindex,nofollow"}]
type Profile={visible:boolean;native:string;learning:string;hsk:number;intro:string;rejectStrangers:boolean}
type Person={id:string;name:string;avatar:string}
type Entry={user:Person;profile:Profile;followed:boolean}
type Page={rows:Entry[];cursor:string;more:boolean}
const empty:Profile={visible:false,native:"",learning:"",hsk:0,intro:"",rejectStrangers:false}
const languages=[["zh","中文"],["my","缅甸语"],["en","英语"],["th","泰语"],["vi","越南语"],["ja","日语"],["ko","韩语"],["id","印尼语"],["other","其他"]]
const name=(id:string)=>languages.find(l=>l[0]===id)?.[1]||"未设置"
const field="w-full rounded-xl border bg-background px-3 py-2.5 text-sm text-foreground"
const button="rounded-full bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
const themes=["bg-indigo-50 dark:bg-indigo-950/60","bg-emerald-50 dark:bg-emerald-950/60","bg-rose-50 dark:bg-rose-950/60","bg-sky-50 dark:bg-sky-950/60","bg-amber-50 dark:bg-amber-950/60"]
function Language({value,onChange,placeholder}:{value:string;onChange:(s:string)=>void;placeholder:string}) {
 return <select aria-label={placeholder} className={field} value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{languages.map(([id,label])=><option value={id} key={id}>{label}</option>)}</select>
}
export default function Partners() {
 const [profile,setProfile]=React.useState<Profile>()
 const [draft,setDraft]=React.useState<Profile>(empty)
 const [editing,setEditing]=React.useState(false)
 const [native,setNative]=React.useState("")
 const [learning,setLearning]=React.useState("")
 const [filter,setFilter]=React.useState(false)
 const [list,setList]=React.useState<Page>()
 const [error,setError]=React.useState("")
 const [saving,setSaving]=React.useState(false)
 const [busy,setBusy]=React.useState(false)
 const generation=React.useRef(0)
 const [revision,refresh]=React.useReducer(n=>n+1,0)
 React.useEffect(()=>{
  const ctrl=new AbortController()
  apiFetch<Profile>("/api/direct/partner",{signal:ctrl.signal}).then(p=>{setProfile(p);setDraft(p)}).catch(()=>{})
  return ()=>ctrl.abort()
 },[revision])
 async function load(cursor?:string,signal?:AbortSignal) {
  const seq=++generation.current
  setBusy(true);setError("")
  try {
   const p=await apiFetch<Page>("/api/direct/partners",{params:{native,learning,before:cursor||""},signal})
   if(seq!==generation.current||signal?.aborted)return
   setList(old=>cursor&&old?{...p,rows:[...new Map([...old.rows,...p.rows].map(row=>[row.user.id,row])).values()]}:p)
  } catch {if(seq===generation.current&&!signal?.aborted)setError("语伴加载失败，请重试")}
  finally {if(seq===generation.current&&!signal?.aborted)setBusy(false)}
 }
 React.useEffect(()=>{
  const ctrl=new AbortController();setList(undefined);void load(undefined,ctrl.signal)
  return ()=>{ctrl.abort();generation.current++}
 },[native,learning,revision])
 async function save(e:React.FormEvent) {
  e.preventDefault();setSaving(true);setError("")
  try {
   const p=await apiFetch<Profile>("/api/direct/partner",{method:"POST",headers:{"X-Direct":"1"},body:draft})
   setProfile(p);setEditing(false)
  } catch(e){setError(e instanceof Error?e.message:"保存失败")}finally{setSaving(false)}
 }
 return <main className="fixed inset-0 z-50 flex h-dvh flex-col bg-slate-50 text-foreground dark:bg-slate-950">
  <header className="border-b bg-background px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))]">
   <div className="mx-auto flex max-w-4xl items-center gap-3">
    <Link to="/direct" aria-label="返回消息" className="grid size-10 place-items-center rounded-full hover:bg-muted"><ArrowLeft size={22}/></Link>
    <h1 className="text-2xl font-bold">语伴</h1>
    <Link to="/direct" aria-label="私信" className="ml-auto grid size-10 place-items-center text-indigo-600"><MessageCircle size={22}/></Link>
    <button type="button" className="grid size-10 place-items-center rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200" aria-label="筛选" aria-expanded={filter} onClick={()=>setFilter(!filter)}><SlidersHorizontal size={19}/></button>
   </div>
   {filter && <div className="mx-auto mt-3 grid max-w-4xl grid-cols-2 gap-2"><Language value={native} onChange={setNative} placeholder="对方母语 · 全部"/><Language value={learning} onChange={setLearning} placeholder="对方学习 · 全部"/></div>}
  </header>
  <div className="min-h-0 flex-1 overflow-auto">
   <div className="mx-auto max-w-4xl space-y-4 p-4 pb-24">
    <div className="flex items-center gap-3 rounded-2xl border bg-background p-4">
     <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-indigo-100 text-indigo-700"><Users size={23}/></span>
     <div className="min-w-0 flex-1"><p className="text-sm font-semibold">我的语伴资料</p><p className="text-xs text-muted-foreground">{profile?.visible?"已公开 · 可被其他学习者发现":"未公开 · 自愿加入"}</p></div>
     <button className={button} disabled={!profile} onClick={()=>{setDraft(profile||empty);setEditing(true)}}>{profile?.visible?"编辑":"加入"}</button>
     {!profile && <button className="text-xs text-indigo-600" onClick={refresh}>重试</button>}
    </div>
    {error&&!editing && <button className="w-full rounded-xl border p-3 text-sm text-rose-600" onClick={refresh}>{error} · 重试</button>}
    <div className="grid gap-3 sm:grid-cols-2">
     {list?.rows.map(({user,profile:p,followed},i)=><article key={user.id} className={"rounded-3xl border border-transparent p-4 "+themes[i%themes.length]}>
      <div className="flex gap-3">
       <Link to={"/user/"+user.id} className="grid size-[72px] shrink-0 place-items-center overflow-hidden rounded-full bg-background text-xl font-bold text-indigo-600 ring-2 ring-indigo-300 ring-offset-2 ring-offset-background">{user.avatar?<img loading="lazy" className="size-full object-cover" alt="" src={user.avatar}/>:user.name.slice(0,1)}</Link>
       <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2"><Link to={"/user/"+user.id} className="truncate text-base font-semibold">{user.name}</Link><FollowButton userId={user.id} initialFollowed={followed}/></div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs"><span className="rounded-full bg-emerald-100 px-2 py-1 text-emerald-800">母语 {name(p.native)}</span><ArrowRightLeft size={13}/><span className="rounded-full bg-sky-100 px-2 py-1 text-sky-800">学习 {name(p.learning)}</span></div>
        {p.hsk>0 && <span className="mt-2 inline-block rounded-full bg-indigo-100 px-2 py-1 text-xs font-medium text-indigo-700">HSK {p.hsk}</span>}
       </div>
      </div>
      {p.intro && <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-6">{p.intro}</p>}
      <Link to={"/direct?peer="+user.id} className="mt-4 flex min-h-10 items-center justify-center gap-2 rounded-full bg-background text-sm font-semibold text-indigo-600"><MessageCircle size={17}/>打招呼</Link>
     </article>)}
    </div>
    {busy&&!list && <p className="p-8 text-center text-sm text-muted-foreground">正在寻找语伴…</p>}
    {!busy && list&&!list.rows.length && <p className="p-8 text-center text-sm text-muted-foreground">{list.more?"这一页暂时没有可显示的语伴":"暂无符合条件的语伴，欢迎先完善自己的资料。"}</p>}
    {list?.more && <button disabled={busy} onClick={()=>void load(list.cursor)} className="w-full rounded-xl border bg-background p-3 text-sm">{busy?"加载中…":"查看更多语伴"}</button>}
   </div>
  </div>
  {editing && <div className="absolute inset-0 z-10 flex items-end justify-center bg-black/40 sm:items-center">
   <form onSubmit={save} className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-background p-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:rounded-3xl">
    <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">编辑语伴资料</h2><button type="button" aria-label="关闭" onClick={()=>setEditing(false)}><X size={22}/></button></div>
    <div className="space-y-4">
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.visible} onChange={e=>setDraft({...draft,visible:e.target.checked})}/>在语伴目录公开我的资料</label>
     <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.rejectStrangers} onChange={e=>setDraft({...draft,rejectStrangers:e.target.checked})}/>拒收陌生人发来的新消息</label>
     <Language value={draft.native} onChange={native=>setDraft({...draft,native})} placeholder="选择母语"/>
     <Language value={draft.learning} onChange={learning=>setDraft({...draft,learning})} placeholder="选择学习语言"/>
     <select aria-label="HSK水平" className={field} value={draft.hsk} onChange={e=>setDraft({...draft,hsk:Number(e.target.value)})}><option value={0}>HSK 未设置</option>{Array.from({length:9},(_,i)=><option key={i+1} value={i+1}>HSK {i+1}</option>)}</select>
     <textarea maxLength={280} rows={3} placeholder="介绍自己的学习目标和兴趣" className={field} value={draft.intro} onChange={e=>setDraft({...draft,intro:e.target.value})}/>
     <p className="text-xs text-muted-foreground">公开后登录用户可以看到你的昵称、头像与这些资料，随时可关闭公开。</p>
     {error && <p className="text-sm text-rose-600">{error}</p>}
     <button className={button+" w-full"} disabled={saving}>{saving?"保存中…":"保存资料"}</button>
    </div>
   </form>
  </div>}
 </main>
}
