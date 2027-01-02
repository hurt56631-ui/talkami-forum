import * as React from "react"
import { Copy, Languages, Reply } from "lucide-react"
import { useHold } from "@/components/message-bar"
import { TopicTranslation } from "@/components/topic/topic-translation"
import { usePortalText } from "@/lib/i18n/provider"
import { toast } from "@/lib/toast"

export function CommentActions({owner,onReply,children}:{
  owner?:string
  onReply:()=>void
  children:React.ReactNode
}) {
  const tr=usePortalText()
  const content=React.useRef<HTMLDivElement>(null)
  const dialog=React.useRef<HTMLDialogElement>(null)
  const [selection,setSelection]=React.useState("")
  const [translate,setTranslate]=React.useState(false)
  const hold=useHold(()=>{
    const text=content.current?.innerText.trim()
    if(text) setSelection(text)
  })
  React.useEffect(()=>{
    if (!selection || translate) return
    const node=dialog.current
    node?.showModal()
    return ()=>node?.close()
  },[selection,translate])
  if (!children) return null
  function close() {
    dialog.current?.close()
    setSelection("")
    setTranslate(false)
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(selection)
      toast.success(tr("已复制"))
      close()
    } catch {toast.error(tr("复制失败"))}
  }
  return <>
    <div {...hold} ref={content} tabIndex={0} aria-haspopup="dialog"
      style={{WebkitTouchCallout:"none"}} className="select-none focus-visible:outline-primary">
      {children}
    </div>
    {selection && !translate && <dialog ref={dialog} onCancel={close}
      onClick={e=>{if(e.target===e.currentTarget)close()}} aria-label={tr("更多操作")}
      className="fixed inset-0 m-auto w-[min(88vw,320px)] rounded-3xl bg-background p-0 text-foreground shadow-xl backdrop:bg-black/35">
      <div className="grid divide-y px-4 text-sm [&>button]:flex [&>button]:min-h-12 [&>button]:items-center [&>button]:gap-3">
        {owner && <button type="button" onClick={()=>setTranslate(true)}><Languages size={18}/>{tr("翻译")}</button>}
        <button type="button" onClick={copy}><Copy size={18}/>{tr("复制")}</button>
        <button type="button" onClick={()=>{close();onReply()}}><Reply size={18}/>{tr("回复")}</button>
        <button type="button" className="justify-center text-muted-foreground" onClick={close}>{tr("取消")}</button>
      </div>
    </dialog>}
    {translate && owner && <TopicTranslation topic={{title:selection}} owner={owner} label={tr("翻译评论")} close={close}/>}
  </>
}
