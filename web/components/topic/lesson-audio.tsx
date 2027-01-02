import { usePortalText } from "@/lib/i18n/provider"
"use client"

import * as React from "react"
import { Play, Pause, Mic, Square, Upload, X } from "lucide-react"
import { apiFetch } from "@/lib/api/client"

export type Clip = { key: string; url: string }
export const TeacherContext = React.createContext("")
export const LessonContext = React.createContext("")
export const TopicVoiceContext = React.createContext(false)

const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium disabled:opacity-50"

export function AudioInput({ lesson = false, value, onChange, onBusy, onLocal, recordOnly = false, compact = false, allowRecording = !lesson, disabled = false }: {
  recordOnly?: boolean
  compact?: boolean
  allowRecording?: boolean
  disabled?: boolean
  onLocal?: (blob: Blob) => void
  lesson?: boolean
  value?: Clip
  onChange: (value?: Clip) => void
  onBusy: (busy: boolean) => void
}) {
  const tr=usePortalText()
  const [status, setStatus] = React.useState<"idle" | "waiting" | "recording" | "uploading">("idle")
  const [error, setError] = React.useState("")
  const [seconds, setSeconds] = React.useState(0)
  const input = React.useRef<HTMLInputElement>(null)
  const recorder = React.useRef<MediaRecorder | null>(null)
  const timer = React.useRef<number | undefined>(undefined)
  const mounted = React.useRef(true)
  const limit = lesson ? 16 : 4

  React.useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      window.clearInterval(timer.current)
      const rec = recorder.current
      if (rec) {
        rec.onstop = null
        if (rec.state !== "inactive") rec.stop()
        rec.stream.getTracks().forEach(track => track.stop())
      }
    }
  }, [])

  function cancelRecording() {
    const rec=recorder.current
    if(rec){rec.onstop=null;if(rec.state!=="inactive")rec.stop();rec.stream.getTracks().forEach(t=>t.stop());recorder.current=null}
    window.clearInterval(timer.current)
    finish()
  }

  function finish(message = "") {
    if (!mounted.current) return
    setError(message)
    setStatus("idle")
    onBusy(false)
  }

  async function upload(blob: Blob, recorded=false) {
    const max=recorded?4:limit
    if (!blob.size || blob.size > max * 1024 * 1024) return finish(tr("文件为空或超过 {n} MB",{n:max}))
    setError("")
    if (onLocal) { onLocal(blob); finish(); return }
    setStatus("uploading")
    onBusy(true)
    try {
      const body = new FormData()
      body.append("audio", blob, "audio")
      const clip = await apiFetch<Clip>("/api/upload/lesson-audio?kind=" + (lesson && !recorded ? "lesson" : "voice"), { method: "POST", body })
      if (mounted.current) onChange(clip)
      finish()
    } catch (err) {
      finish(err instanceof Error ? err.message : tr("上传失败，请重试"))
    }
  }

  async function record() {
    setError("")
    setStatus("waiting")
    onBusy(true)
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } })
      if (!mounted.current) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"].find(t => MediaRecorder.isTypeSupported(t))
      const rec = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 24000 })
      recorder.current = rec
      const chunks: Blob[] = []
      rec.ondataavailable = event => { if (event.data.size) chunks.push(event.data) }
      rec.onerror = () => {
        rec.onstop = null
        window.clearInterval(timer.current)
        rec.stream.getTracks().forEach(track => track.stop())
        finish(tr("录音失败，请重试"))
      }
      rec.onstop = () => {
        window.clearInterval(timer.current)
        rec.stream.getTracks().forEach(track => track.stop())
        recorder.current = null
        if (mounted.current) void upload(new Blob(chunks, { type: rec.mimeType }),true)
      }
      rec.start()
      setSeconds(0)
      setStatus("recording")
      const start = Date.now()
      timer.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - start) / 1000)
        setSeconds(elapsed)
        if (elapsed >= 120 && rec.state === "recording") rec.stop()
      }, 500)
    } catch {
      stream?.getTracks().forEach(track => track.stop())
      finish(tr("请在 HTTPS 页面允许麦克风权限"))
    }
  }

  return <div className={compact ? "max-w-full min-w-0" : "my-1 space-y-2"}>
    {value ? <div className="flex items-center gap-2">
      <VoiceBubble src={value.url}/>
      <button type="button" className={action} onClick={() => onChange()}><X size={15}/>{tr("移除")}</button>
    </div> : <div className="flex flex-wrap items-center gap-2">
      {allowRecording && (status === "recording" ?
        <div className="flex w-full items-center gap-2 rounded-full bg-muted px-2 py-1">
          <span className="size-2 animate-pulse rounded-full bg-red-500"/><span className="text-sm font-medium tabular-nums">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,"0")}</span>
          <button type="button" aria-label={tr("取消录音")} className="grid size-9 place-items-center rounded-full text-muted-foreground hover:bg-background" onClick={cancelRecording}><X size={18}/></button>
          <button type="button" aria-label={tr("结束录音")} className="ml-auto grid size-9 place-items-center rounded-full bg-red-500 text-white" onClick={()=>recorder.current?.stop()}><Square size={14} fill="currentColor"/></button>
        </div> :
        <button type="button" disabled={disabled || status !== "idle"} aria-label={tr("录制语音")} className={compact ? "grid size-10 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted disabled:opacity-50" : action} onClick={record}><Mic size={21}/>{compact ? null : onLocal ? "录音" : "录音回复"}</button>)}
      {!recordOnly && <><input hidden ref={input} type="file" accept="audio/*" onChange={event => {
        const file = event.target.files?.[0]
        event.target.value = ""
        if (file && !recordOnly) void upload(file)
      }}/>
      <button type="button" aria-label={tr("上传音频")} title={tr("上传音频")} className={compact?"grid size-10 shrink-0 place-items-center rounded-full text-foreground hover:bg-muted disabled:opacity-50":action} disabled={disabled || status !== "idle"} onClick={() => input.current?.click()}><Upload size={compact?19:15}/>{compact?null:lesson ? "添加音频" : "选音频"}</button></>}
      {(!compact || status !== "idle") && <span role="status" className="text-xs text-muted-foreground">{status === "uploading" ? tr("正在上传…") : status === "waiting" ? tr("等待麦克风授权…") : status === "recording" ? "" : (lesson ? "MP3 / WAV / M4A · 16 MB" : "录音最长 2 分钟 · 文件 4 MB")}</span>}
    </div>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </div>
}

export function TopicAudioEditor({clips,onChange,onBusy,allowUpload=true}:{clips:Clip[];onChange:(v:Clip[])=>void;onBusy:(v:boolean)=>void;allowUpload?:boolean}) {
  const tr=usePortalText()
 return <section className="my-2 space-y-1">
  <div className="flex items-center justify-between text-sm font-medium"><span>{allowUpload?tr("教学音频（可选）"):tr("录音（可选）")}</span><span className="text-xs text-muted-foreground">{clips.length}/8</span></div>
  {clips.map((clip,i)=><div key={clip.key} className="flex items-center gap-2"><span className="text-xs text-muted-foreground">{i+1}</span><PostAudio src={clip.url} index={i}/><button type="button" aria-label={tr("移除音频")} className="ml-auto p-2" onClick={()=>onChange(clips.filter(c=>c.key!==clip.key))}><X size={16}/></button></div>)}
  {clips.length<8 && <AudioInput compact allowRecording lesson={allowUpload} recordOnly={!allowUpload} onBusy={onBusy} onChange={clip=>{if(clip)onChange([...clips,clip].slice(0,8))}}/>}
 </section>
}
export function LessonPanel({urls}:{urls:string[]}) {
  return <section className="mx-4 mb-5 space-y-3">
    {urls.map((url,index) => (
      <div key={url} className="flex items-center gap-2">
        {urls.length > 1 && <span className="text-xs tabular-nums text-muted-foreground">{index+1}</span>}
        <PostAudio src={url} index={index}/>
      </div>
    ))}
  </section>
}

let playing: HTMLAudioElement | undefined

function PostAudio({src,index}:{src:string;index:number}) {
  const tr = usePortalText()
  const ref = React.useRef<HTMLAudioElement>(null)
  const [failed,setFailed] = React.useState(false)
  React.useEffect(() => {
    const node = ref.current
    setFailed(false)
    return () => {
      node?.pause()
      if (playing === node) playing = undefined
    }
  }, [src])

  return <div className="min-w-0 w-full max-w-[300px]">
    <audio ref={ref} src={src} controls preload={index===0?"metadata":"none"}
      aria-label={tr("音频")+" "+(index+1)}
      className="block h-[54px] w-full rounded-full bg-[#f1f3f4] [color-scheme:light]"
      onPlay={event=>{
        const node = event.currentTarget
        if (playing !== node) playing?.pause()
        playing = node
        setFailed(false)
      }}
      onError={()=>setFailed(true)}
      onLoadedMetadata={()=>setFailed(false)}
    />
    {failed && <button type="button" className="px-3 py-2 text-sm text-destructive"
      onClick={()=>{
        const node = ref.current
        if (!node) return
        setFailed(false)
        node.load()
        void node.play().catch(error=>{if(error.name!=="AbortError") setFailed(true)})
      }}>{tr("加载失败，点此重试")}</button>}
  </div>
}

export function VoiceBubble({src,resolveSrc}: {src:string;resolveSrc?:()=>Promise<string>}) {
  const tr=usePortalText()
  const audio = React.useRef<HTMLAudioElement>(null)
  const [active,setActive] = React.useState(false)
  const [at,setAt] = React.useState(0)
  const [duration,setDuration] = React.useState(0)
  const [rate,setRate] = React.useState(1)
  const [failed,setFailed] = React.useState(false)
  function updateDuration(node:HTMLAudioElement){
    const d=Number.isFinite(node.duration)?node.duration:node.seekable.length?node.seekable.end(node.seekable.length-1):0
    setDuration(Number.isFinite(d)&&d>0?d:0)
  }
  const time=(s:number)=>Math.floor(s/60)+":"+String(Math.floor(s%60)).padStart(2,"0")
  React.useEffect(() => {
    const node = audio.current
    setAt(0);setDuration(0);setActive(false);setFailed(false)
    return () => { node?.pause(); if (playing === node) playing = undefined }
  }, [src])
  return <div className="my-1 flex w-[min(100%,300px)] min-w-0 flex-1 items-center gap-2 rounded-lg bg-muted/50 px-2 py-1">
    <audio preload="none" ref={audio} src={resolveSrc?undefined:src}
      onPlay={() => setActive(true)} onPause={() => setActive(false)}
      onEnded={() => { setActive(false); setAt(duration) }}
      onTimeUpdate={e => {setAt(e.currentTarget.currentTime);updateDuration(e.currentTarget)}}
      onLoadedMetadata={e=>updateDuration(e.currentTarget)} onDurationChange={e=>updateDuration(e.currentTarget)} />
    <button type="button" aria-label={active ? tr("暂停语音") : tr("播放语音")}
      className="grid size-9 shrink-0 place-items-center rounded-full text-foreground hover:bg-background"
      onClick={async () => {
        const node = audio.current
        if (!node) return
        if (!node.paused) return node.pause()
        if (playing !== node) playing?.pause()
        playing = node
        setFailed(false)
        node.playbackRate=rate
        try { if(resolveSrc){const local=await resolveSrc();if(playing!==node||audio.current!==node)return;if(node.src!==local)node.src=local} if(node.ended)node.currentTime=0; await node.play() } catch { setFailed(true) }
      }}>
      {active ? <Pause size={18}/> : <Play fill="currentColor" size={18}/>}
    </button>
    <div className="min-w-0 flex-1">
      <input type="range" aria-label={tr("播放进度")} min={0} max={duration||1} step={0.1} value={Math.min(at,duration||0)} disabled={!duration}
        className="block h-4 w-full cursor-pointer accent-slate-500 disabled:opacity-40"
        onChange={e=>{const node=audio.current;if(node&&duration){const v=Number(e.target.value);try{node.currentTime=v;setAt(v)}catch{}}}}/>
      <div className="flex justify-between gap-1 text-[10px] tabular-nums text-muted-foreground"><span>{failed?tr("播放失败"):time(at)}</span><span>{duration?time(duration):"--:--"}</span></div>
    </div>
    <select aria-label={tr("播放速度")} value={rate} className="max-w-[58px] shrink-0 rounded-md bg-transparent px-0.5 py-1 text-xs font-medium text-muted-foreground" onChange={e=>{const v=Number(e.target.value);setRate(v);if(audio.current)audio.current.playbackRate=v}}>
      {[0.5,0.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}
    </select>
  </div>
}

