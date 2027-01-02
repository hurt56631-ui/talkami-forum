import * as React from "react"
import { ImagePlus, X } from "lucide-react"
import { uploadCommunityImage } from "@/components/editor/upload"
import type { ImageInfo } from "@/lib/api/types"
import { usePortalText } from "@/lib/i18n/provider"
import { useToastActions } from "@/lib/toast"

export function PlainPostEditor({content,images,allowImages,disabled,placeholder,onText,onImages,onBusy}:{
  content:string
  images:ImageInfo[]
  allowImages:boolean
  disabled:boolean
  placeholder:string
  onText:(value:string)=>void
  onImages:(images:ImageInfo[])=>void
  onBusy:(busy:boolean)=>void
}) {
  const tr=usePortalText()
  const {catchError,msgWarning}=useToastActions()
  const picker=React.useRef<HTMLInputElement>(null)
  const [busy,setBusy]=React.useState(false)
  async function upload(files:File[]) {
    if (!allowImages || busy || disabled) return
    const selected=files.filter(file=>file.type.startsWith("image/"))
    if (selected.length+images.length>9) {
      msgWarning(tr("最多上传9张图片"))
      return
    }
    const next=[...images]
    setBusy(true)
    onBusy(true)
    try {
      for (const file of selected) {
        const image=await uploadCommunityImage(file,true)
        next.push({url:image.url})
        onImages([...next])
      }
    } catch(error) {
      catchError(error)
    } finally {
      setBusy(false)
      onBusy(false)
    }
  }
  return <div className="space-y-3">
    <textarea rows={6} value={content} placeholder={placeholder} aria-label={placeholder}
      disabled={disabled} className="block min-h-[30dvh] w-full resize-y border-t bg-transparent py-4 text-base leading-7 outline-none placeholder:text-muted-foreground"
      onChange={e=>onText(e.target.value)}
      onPaste={e=>{
        const files=Array.from(e.clipboardData.files)
        if (allowImages && files.some(f=>f.type.startsWith("image/"))) {
          e.preventDefault()
          void upload(files)
        }
      }}
      onDragOver={e=>e.preventDefault()}
      onDrop={e=>{e.preventDefault();void upload(Array.from(e.dataTransfer.files))}}/>
    {allowImages && <>
      <input hidden type="file" multiple accept="image/*" ref={picker} onChange={e=>{
        void upload(Array.from(e.target.files || []))
        e.target.value=""
      }}/>
      <div className="flex flex-wrap gap-2">
        {images.map((image,i)=><div key={i} className="relative size-20 overflow-hidden rounded-xl bg-muted">
          <img src={image.url || image.preview} className="size-full object-cover" alt=""/>
          <button type="button" aria-label={tr("移除图片")+" "+(i+1)} disabled={busy||disabled}
            onClick={()=>onImages(images.filter((_,index)=>index!==i))}
            className="absolute right-0 top-0 grid size-8 place-items-center rounded-bl-xl bg-black/60 text-white"><X size={16}/></button>
        </div>)}
        {images.length<9 && <button type="button" disabled={busy||disabled} onClick={()=>picker.current?.click()}
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-muted px-3 text-sm font-medium">
          <ImagePlus size={20}/>{busy?tr("正在上传图片…"):tr("添加图片")} {images.length}/9
        </button>}
      </div>
    </>}
  </div>
}
