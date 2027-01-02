import * as React from "react"
import { X } from "lucide-react"
import { languages, preferredTarget, translateText } from "@/components/translation"
import { usePortalText } from "@/lib/i18n/provider"
import type { Topic } from "@/lib/api/types"

type Translatable = Pick<Topic,"title"|"content">

function visibleText(topic:Translatable) {
  const template=document.createElement("template")
  template.innerHTML=topic.content||""
  template.content.querySelectorAll("script,style,template,[hidden]").forEach(el=>el.remove())
  template.content.querySelectorAll("br,p,div,li,h1,h2,h3,tr").forEach(el=>el.after("\n"))
  return [topic.title,template.content.textContent?.trim()].filter(Boolean).join("\n\n")
}

// Keep each encoded request short enough for the translation gateway.
function chunks(text:string) {
  const result:string[]=[]
  let part="",size=0
  for (const char of text) {
    const bytes=encodeURIComponent(char).length
    if (size+bytes>6000 || part.length>=1900 || (size>3500 && /[。！？.!?\n]/.test(char))) {
      if (part.trim()) result.push(part)
      part=""
      size=0
    }
    part+=char
    size+=bytes
  }
  if (part.trim()) result.push(part)
  return result
}

export function TopicTranslation({topic,owner,close,label}:{label?:string;topic:Translatable;owner:string;close:()=>void}) {
  const tr=usePortalText()
  const dialog=React.useRef<HTMLDialogElement>(null)
  const source=React.useMemo(()=>visibleText(topic),[topic.title,topic.content])
  const [target,setTarget]=React.useState(()=>preferredTarget(source))
  const [retry,setRetry]=React.useState(0)
  const [result,setResult]=React.useState("")
  const [failed,setFailed]=React.useState(false)
  const [busy,setBusy]=React.useState(true)
  React.useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  React.useEffect(()=>{
    let cancelled=false
    setResult("")
    setFailed(false)
    setBusy(true)
    async function run() {
      try {
        const parts=chunks(source)
        for (let i=0;i<parts.length;i++) {
          if (i) await new Promise(resolve=>setTimeout(resolve,1100))
          if (cancelled) return
          const {text}=await translateText(owner,parts[i],target)
          if (cancelled) return
          setResult(old=>old?old+"\n"+text:text)
        }
      } catch {
        if (!cancelled) setFailed(true)
      } finally {
        if (!cancelled) setBusy(false)
      }
    }
    const timer=setTimeout(run,150)
    return ()=>{cancelled=true;clearTimeout(timer)}
  },[source,target,owner,retry])
  return <dialog ref={dialog} onCancel={close} aria-label={label||tr("翻译帖子")}
    className="fixed inset-0 m-auto w-[min(92vw,520px)] rounded-2xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/40">
    <div className="flex items-center gap-2 border-b px-4 py-3">
      <strong className="flex-1 text-sm">{label||tr("翻译帖子")}</strong>
      <select value={target} aria-label={tr("目标语言")} onChange={e=>setTarget(e.target.value)}
        className="max-w-32 rounded-lg bg-muted p-2 text-sm">
        {languages.map(([code,label])=><option value={code} key={code}>{label}</option>)}
      </select>
      <button type="button" onClick={close} className="p-2" aria-label={tr("关闭")}><X size={19}/></button>
    </div>
    <div className="max-h-[60dvh] overflow-auto whitespace-pre-wrap break-words p-4 leading-8">
      {result}
      {busy && <p role="status" className="text-muted-foreground">{tr("翻译中…")}</p>}
      {failed && <button type="button" className="block text-primary" onClick={()=>setRetry(n=>n+1)}>{tr("翻译暂不可用，请稍后重试")}</button>}
    </div>
  </dialog>
}
