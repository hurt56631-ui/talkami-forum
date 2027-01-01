"use client"
import * as React from "react"
import { Check, X } from "lucide-react"
import { usePortalText } from "@/lib/i18n/provider"

const backgrounds={
 default:"",
 mint:"linear-gradient(150deg,#c9e6d8,#f1f7eb)",
 sky:"linear-gradient(150deg,#c9ddf4,#f0eef9)",
 sand:"#efdfca",
 blue:"#d6e4f3",
 dark:"#293847",
} as const
type Preset=keyof typeof backgrounds
type Background={preset:Preset}|{image:string}
const key=(owner:string)=>"talkami:chat-background:"+owner
export function parseChatBackground(raw:string|null):Background{
 try{
  const v=JSON.parse(raw||"null")
  if(v && typeof v.preset==="string" && Object.hasOwn(backgrounds,v.preset))return {preset:v.preset}
  if(v && typeof v.image==="string" && v.image.length<=600000 && /^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(v.image))return {image:v.image}
 }catch{}
 return {preset:"default"}
}
export function useChatBackground(owner:string){
 const [value,setValue]=React.useState<Background>({preset:"default"})
 React.useEffect(()=>{
  try{setValue(parseChatBackground(localStorage.getItem(key(owner))))}catch{setValue({preset:"default"})}
 },[owner])
 const save=(next:Background)=>{
  try{
   if("preset" in next && next.preset==="default")localStorage.removeItem(key(owner))
   else localStorage.setItem(key(owner),JSON.stringify(next))
   setValue(next)
   return true
  }catch{return false}
 }
 const style:React.CSSProperties="image" in value?{backgroundImage:'url("'+value.image+'")',backgroundSize:"cover",backgroundPosition:"center"}:value.preset==="default"?{}:{background:backgrounds[value.preset]}
 return {value,style,save}
}
async function compress(file:File):Promise<string>{
 if(file.size>15*1024*1024||!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error()
 const bitmap=await createImageBitmap(file)
 try{
  const scale=Math.min(1,1080/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement("canvas")
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
  const context=canvas.getContext("2d");if(!context)throw Error()
  context.drawImage(bitmap,0,0,canvas.width,canvas.height)
  for(const quality of [.78,.62,.45,.3]){
   const data=canvas.toDataURL("image/webp",quality)
   if(data.startsWith("data:image/webp;base64,")&&data.length<=600000)return data
  }
  throw Error()
 }finally{bitmap.close()}
}
const labels:Record<Preset,string>={default:"默认背景",mint:"清新绿",sky:"天空渐变",sand:"暖沙色",blue:"浅蓝色",dark:"深蓝灰"}
export function ChatBackgroundSettings({value,onChange,close,centered=false}:{value:Background;onChange:(v:Background)=>boolean;close:()=>void;centered?:boolean}){
 const tr=usePortalText(),[busy,setBusy]=React.useState(false),[error,setError]=React.useState("")
 const alive=React.useRef(true)
 React.useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[])
 function choose(next:Background){
  setError(onChange(next)?"":tr("背景保存失败，请检查本地存储空间"))
 }
 return <div role="dialog" aria-modal="true" aria-label={tr("聊天背景")} className={"rounded-2xl border bg-background p-4 shadow-lg max-h-[65dvh] overflow-y-auto "+(centered?"w-full max-w-sm":"absolute inset-x-0 top-full mt-2")}>
  <div className="mb-3 flex items-center justify-between"><h2 className="text-base font-semibold">{tr("聊天背景")}</h2><button type="button" disabled={busy} aria-label={tr("关闭")} onClick={close}><X size={20}/></button></div>
  <p className="mb-3 text-xs text-muted-foreground">{tr("仅在此设备生效")}</p>
  <div className="grid grid-cols-3 gap-2">
   {(Object.keys(backgrounds) as Preset[]).map(p=><button type="button" key={p} disabled={busy} aria-pressed={"preset" in value&&value.preset===p} onClick={()=>choose({preset:p})} className="min-w-0 rounded-xl border p-1 text-center text-xs">
    <span className="relative mb-1 block h-14 rounded-lg" style={{background:backgrounds[p]||"linear-gradient(150deg,#e2f2f3,#edf0fb 55%,#e6f5ed)"}}>{"preset" in value&&value.preset===p&&<span className="absolute right-1 top-1 rounded-full bg-white p-0.5 text-teal-700"><Check size={14}/></span>}</span>{tr(labels[p])}
   </button>)}
  </div>
  <label className="mt-3 block rounded-xl bg-muted p-3 text-center text-sm">{tr(busy?"正在处理图片…":"选择自定义图片")}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async e=>{
   const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy(true);setError("")
   try{const image=await compress(file);if(alive.current)choose({image})}catch{if(alive.current)setError(tr("图片无法使用，请选择较小的 JPG、PNG 或 WebP 图片"))}finally{if(alive.current)setBusy(false)}
  }}/></label>
  {error&&<p role="alert" className="mt-2 text-xs text-rose-600">{error}</p>}
 </div>
}

export function ChatBackgroundPanel({owner,close}:{owner:string;close:()=>void}){
 const background=useChatBackground(owner)
 return <div className="fixed inset-0 z-[100] grid place-items-center bg-black/30 p-4"><ChatBackgroundSettings centered value={background.value} onChange={background.save} close={close}/></div>
}
