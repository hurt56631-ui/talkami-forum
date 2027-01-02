import * as React from "react"
import { Languages, Send, X } from "lucide-react"
import { usePortalText } from "@/lib/i18n/provider"
import { TranslationSettings, preferredTarget, translateText } from "./translation"
import { AudioInput, type Clip } from "./topic/lesson-audio"

const icon = "grid size-10 shrink-0 place-items-center rounded-full hover:bg-teal-500/10 disabled:opacity-40"

export function useHold(open:()=>void){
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

export function ReplyStrip({label,cancel,disabled}:{label:string;cancel:()=>void;disabled?:boolean}) {
  const tr=usePortalText()
  return <div className="mb-1 flex items-center gap-2 rounded-xl border-l-4 border-indigo-500 bg-background px-3 text-sm">
    <span className="flex-1 truncate">{tr("回复：")}{label}</span>
    <button type="button" aria-label={tr("取消回复")} className={icon} disabled={disabled} onClick={cancel}><X size={16}/></button>
  </div>
}

type BarProps = {
  owner:string
  text:string
  onText:(text:string)=>void
  onSend:()=>void
  onLocal?:(file:Blob)=>void
  onVoice?:(voice?:Clip)=>void
  recording:boolean
  onRecording:(busy:boolean)=>void
  hasAttachment:boolean
  disabled:boolean
  pending:boolean
  offline?:boolean
  extras?:React.ReactNode
  attachmentPreview?:React.ReactNode
  maxLength?:number
}

export function MessageBar({owner,text,onText,onSend,onLocal,onVoice,recording,onRecording,
  hasAttachment,disabled,pending,offline,extras,attachmentPreview,maxLength=2000}:BarProps) {
  const tr=usePortalText()
  const input=React.useRef<HTMLTextAreaElement>(null)
  const [settings,setSettings]=React.useState(false)
  const [translating,setTranslating]=React.useState(false)
  const [error,setError]=React.useState("")
  const hold=useHold(()=>setSettings(true))
  const latest=React.useRef({text,owner})
  React.useLayoutEffect(()=>{
    latest.current={text,owner}
    const el=input.current
    if(el) {
      el.style.height="auto"
      el.style.height=Math.min(el.scrollHeight,112)+"px"
    }
    setError("")
  },[text,owner])
  async function translate(){
    if(!text.trim()||translating||disabled)return
    setTranslating(true)
    setError("")
    const snapshot=latest.current
    try {
      const result=await translateText(owner,text.trim(),preferredTarget(text))
      if(latest.current===snapshot) onText(result.text)
    } catch {
      if(latest.current===snapshot) setError(tr("翻译暂不可用，请稍后重试"))
    } finally {setTranslating(false)}
  }
  const ready=Boolean(text.trim()||hasAttachment)
  const locked=disabled||pending||recording||translating
  return <>
    {error && <p role="alert" className="mb-1 rounded-lg bg-background/90 p-1 text-sm text-rose-600">{error}</p>}
    <div className="flex flex-wrap items-end gap-1 rounded-[26px] border border-border/60 chat-glass shadow-md p-1 text-indigo-700 dark:border-indigo-900 dark:text-indigo-300">
      {attachmentPreview&&<div className="w-full px-1">{attachmentPreview}</div>}
      <textarea ref={input} rows={1} disabled={disabled} maxLength={maxLength} placeholder={tr("写消息…")} aria-label={tr("消息内容")} value={text}
        className={"min-h-10 min-w-[72px] flex-1 resize-none rounded-2xl bg-transparent px-2 py-2 text-base text-foreground outline-none "+(recording?"hidden":"")}
        onChange={e=>onText(e.target.value)}
        onKeyDown={e=>{
          if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer:fine)").matches){
            e.preventDefault()
            if(ready&&!locked)onSend()
          }
        }}/>
      {!recording&&extras}
      {settings && <TranslationSettings owner={owner} close={()=>setSettings(false)}/>}
      <button {...hold} type="button" aria-label={tr("翻译草稿")} className={icon+(recording?" hidden":"")} disabled={disabled||translating||recording} onClick={translate}><Languages size={19}/></button>
      {(!ready||recording) ? <AudioInput compact recordOnly disabled={disabled||pending||translating}
        onChange={onVoice||(()=>{})} onBusy={onRecording} onLocal={onLocal}/> :
        <button type="button" aria-label={tr("发送")} onClick={onSend} disabled={locked||offline}
          className="ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-indigo-600 text-white disabled:opacity-40"><Send size={18}/></button>}
    </div>
  </>
}
