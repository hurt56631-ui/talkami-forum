import * as React from "react"
import { Languages, X } from "lucide-react"
import { languages, preferredTarget, translateText } from "@/components/translation"
import { usePortalText } from "@/lib/i18n/provider"

function plain(value:string, html:boolean) {
  if (!html) return value.trim()
  const template = document.createElement("template")
  template.innerHTML = value
  template.content.querySelectorAll("br,p,li,div,h1,h2,h3").forEach(node=>node.after("\n"))
  return template.content.textContent?.trim() || ""
}

export function DraftTranslation({owner,value,html=false,title=false,apply}:{
  owner:string; value:string; html?:boolean; title?:boolean; apply:(next:string)=>void
}) {
  const tr = usePortalText()
  const [target,setTarget] = React.useState("")
  const [result,setResult] = React.useState("")
  const [error,setError] = React.useState("")
  const [busy,setBusy] = React.useState(false)
  const [undo,setUndo] = React.useState<{original:string; applied:string}>()
  React.useEffect(()=>{
    setUndo(old=>old?.applied===value ? old : undefined)
  },[value])
  const request = React.useRef(0)
  function reset() {
    request.current++
    setBusy(false)
    setResult("")
    setError("")
  }
  React.useEffect(()=>{reset()},[value,html,owner])
  async function translate() {
    const text = plain(value,html)
    reset()
    if (!text || Array.from(text).length>2000) {
      setError(tr("请输入 1–2000 个字"))
      return
    }
    const id = request.current
    const language = target || preferredTarget(text)
    setBusy(true)
    try {
      const data = await translateText(owner,text,language)
      if (id===request.current) setResult(data.text)
    } catch {
      if (id===request.current) setError(tr("翻译暂不可用，请稍后重试"))
    } finally {
      if (id===request.current) setBusy(false)
    }
  }
  function insert(append:boolean) {
    const paragraph = document.createElement("p")
    paragraph.textContent = result
    const translated = html ? paragraph.outerHTML.replace(/\n/g,"<br>") : result
    const applied = append ? value+(html?"":"\n\n")+translated : translated
    setUndo({original:value,applied})
    apply(applied)
    reset()
  }
  return <div className="mt-1.5 space-y-2 text-sm">
    <div className="flex flex-wrap items-center justify-end gap-2">
      {undo && undo.applied===value && <button type="button" className="mr-auto text-xs text-primary" onClick={()=>{
        apply(undo.original)
        setUndo(undefined)
      }}>{tr("撤销翻译")}</button>}
      <select aria-label={tr("草稿目标语言")} className="max-w-32 rounded-lg bg-muted px-2 py-1.5 text-xs" value={target}
        onChange={e=>{reset();setTarget(e.target.value)}}>
        <option value="">{tr("自动选择")}</option>
        {languages.map(([code,label])=><option key={code} value={code}>{label}</option>)}
      </select>
      <button type="button" disabled={busy||!value.trim()} onClick={translate} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-indigo-500/10 px-3 font-medium text-indigo-600 disabled:opacity-50 dark:text-indigo-300">
        <Languages size={16}/>{busy?tr("翻译中…"):title?tr("翻译标题"):tr("翻译正文")}
      </button>
    </div>
    {error && <p role="alert" className="text-destructive">{error}</p>}
    {result && <div className="rounded-xl bg-muted p-3">
      {title && Array.from(result).length>128 && <p role="alert" className="text-destructive">{tr("标题最多 128 个字")}</p>}
      <p className="whitespace-pre-wrap break-words">{result}</p>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-primary">
        {!title && <button type="button" onClick={()=>insert(true)}>{tr("追加译文")}</button>}
        {(!html || !/<(img|video|audio|iframe|table|a)\b/i.test(value)) && <button type="button" disabled={title && Array.from(result).length>128} onClick={()=>insert(false)}>{tr("替换原文")}</button>}
        <button type="button" className="ml-auto p-1" aria-label={tr("关闭草稿翻译")} onClick={reset}><X size={18}/></button>
      </div>
    </div>}
  </div>
}
