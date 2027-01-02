import { usePortalText } from "@/lib/i18n/provider"
"use client"

import * as React from "react"
import { Play, Pause, Mic, Square, Upload, X, Trash2, Check } from "lucide-react"
import { apiFetch } from "@/lib/api/client"
import { amplitude,audioContext,decodeVoice,reduceBars,rememberShape,shapeOf,type VoiceShape } from "./voice-wave"

export type Clip = { key: string; url: string }
export const TeacherContext = React.createContext("")
export const LessonContext = React.createContext("")
export const TopicVoiceContext = React.createContext(false)

const action = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-sm font-medium disabled:opacity-50"

function Wave({bars,progress=0}:{bars:number[];progress?:number}){
 return <div aria-hidden="true" className="flex h-7 min-w-0 flex-1 items-center gap-[2px] overflow-hidden">
  {bars.map((v,i)=><span key={i} className={"min-w-[2px] flex-1 rounded-full "+(i<bars.length*progress?"bg-indigo-600 dark:bg-indigo-300":"bg-current opacity-45")} style={{height:Math.max(3,Math.round(v*26))}}/>)}
 </div>
}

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
 type Status="idle"|"waiting"|"recording"|"stopping"|"preview"|"uploading"
 const [status,setStatus]=React.useState<Status>("idle")
 const phase=React.useRef<Status>("idle")
 const [error,setError]=React.useState("")
 const [seconds,setSeconds]=React.useState(0)
 const [bars,setBars]=React.useState<number[]>([])
 const [draft,setDraft]=React.useState<Blob>()
 const [preview,setPreview]=React.useState("")
 const [sliding,setSliding]=React.useState(false)
 const input=React.useRef<HTMLInputElement>(null)
 const recorder=React.useRef<MediaRecorder|null>(null)
 const uploadRequest=React.useRef<AbortController|null>(null)
 const meter=React.useRef<AudioContext|undefined>(undefined)
 const timer=React.useRef<number|undefined>(undefined)
 const held=React.useRef<{id:number;x:number;long:boolean;cancel:boolean;timer:number}|null>(null)
 const ignoreClick=React.useRef(false)
 const session=React.useRef(0)
 const mounted=React.useRef(true)
 const callbacks=React.useRef({onBusy,onChange,onLocal})
 callbacks.current={onBusy,onChange,onLocal}
 const active=status!=="idle"
 const limit=lesson?16:4
 const transition=(next:Status)=>{
  phase.current=next
  if(mounted.current){setStatus(next);callbacks.current.onBusy(next!=="idle")}
 }
 const releaseMeter=()=>{
  window.clearInterval(timer.current)
  const context=meter.current;meter.current=undefined
  void context?.close().catch(()=>{})
 }
 const releaseRecorder=()=>{
  const rec=recorder.current;recorder.current=null
  if(rec){rec.onstop=null;rec.onerror=null;if(rec.state!=="inactive")rec.stop();rec.stream.getTracks().forEach(t=>t.stop())}
  releaseMeter()
 }
 React.useEffect(()=>{
  mounted.current=true
  return ()=>{
   mounted.current=false;session.current++;uploadRequest.current?.abort()
   window.clearTimeout(held.current?.timer);releaseRecorder()
  }
 },[])
 React.useEffect(()=>{
  if(!draft){setPreview("");return}
  const url=URL.createObjectURL(draft);setPreview(url)
  return ()=>URL.revokeObjectURL(url)
 },[draft])
 function cancel(){
  session.current++;uploadRequest.current?.abort();releaseRecorder();setDraft(undefined);setSliding(false);setError("");transition("idle")
 }
 async function upload(blob:Blob){
  if(!blob.size||blob.size>(recordOnly?4:limit)*1024*1024){setError(tr("文件为空或超过 {n} MB",{n:recordOnly?4:limit}));return}
  if(callbacks.current.onLocal){callbacks.current.onLocal(blob);setDraft(undefined);transition("idle");return}
  const token=session.current
  transition("uploading");setError("")
  const ctrl=new AbortController(),timeout=window.setTimeout(()=>ctrl.abort(),120000)
  uploadRequest.current=ctrl
  try{
   const body=new FormData();body.append("audio",blob,"audio")
   const clip=await apiFetch<Clip>("/api/upload/lesson-audio?kind="+(lesson&&!recordOnly&&!shapeOf(blob)?"lesson":"voice"),{method:"POST",body,signal:ctrl.signal})
   if(mounted.current&&session.current===token){callbacks.current.onChange(clip);setDraft(undefined);transition("idle")}
  }catch{
   if(mounted.current&&session.current===token){setError(tr("上传失败，请重试"));transition("preview")}
  }finally{window.clearTimeout(timeout);if(uploadRequest.current===ctrl)uploadRequest.current=null}
 }
 function stop(){
  if(phase.current==="waiting"){cancel();return}
  const rec=recorder.current
  if(phase.current==="recording"&&rec&&rec.state!=="inactive"){transition("stopping");rec.stop();releaseMeter()}
 }
 async function record(){
  if(phase.current!=="idle"||disabled)return
  const token=++session.current
  setError("");setBars([]);setSeconds(0);transition("waiting")
  let stream:MediaStream|undefined
  try{
   stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}})
   if(!mounted.current||token!==session.current){stream.getTracks().forEach(t=>t.stop());return}
   const mimeType=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t))
   const options={...(mimeType?{mimeType}:{}),audioBitsPerSecond:24000}
   let rec:MediaRecorder
   try{rec=new MediaRecorder(stream,options)}catch{rec=new MediaRecorder(stream,mimeType?{mimeType}:{})}
   recorder.current=rec
   const chunks:Blob[]=[], samples:number[]=[]
   let analyser:AnalyserNode|undefined,pcm:Uint8Array<ArrayBuffer>|undefined
   try{
    const context=audioContext();meter.current=context
    analyser=context.createAnalyser();analyser.fftSize=256
    context.createMediaStreamSource(stream).connect(analyser)
    pcm=new Uint8Array(analyser.fftSize)
    void context.resume().catch(()=>{})
   }catch{}
   const start=performance.now()
   rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)}
   rec.onerror=()=>{if(token===session.current){cancel();setError(tr("录音失败，请重试"))}}
   rec.onstop=()=>{
    releaseMeter();rec.stream.getTracks().forEach(t=>t.stop());recorder.current=null
    if(!mounted.current||token!==session.current)return
    const elapsed=Math.min(120,(performance.now()-start)/1000),blob=new Blob(chunks,{type:rec.mimeType})
    if(!blob.size||elapsed<0.25||blob.size>4*1024*1024){cancel();setError(tr("录音太短或超过大小限制"));return}
    rememberShape(blob,{bars:reduceBars(samples),seconds:elapsed})
    if(callbacks.current.onLocal){callbacks.current.onLocal(blob);transition("idle")}
    else{setDraft(blob);transition("preview")}
   }
   rec.start();transition("recording")
   timer.current=window.setInterval(()=>{
    if(token!==session.current)return
    const elapsed=(performance.now()-start)/1000
    setSeconds(Math.floor(elapsed))
    if(analyser&&pcm){analyser.getByteTimeDomainData(pcm);samples.push(amplitude(pcm));setBars(samples.slice(-32))}
    if(elapsed>=120)stop()
   },100)
  }catch{
   stream?.getTracks().forEach(t=>t.stop())
   if(token===session.current){releaseRecorder();transition("idle");setError(tr("请在 HTTPS 页面允许麦克风权限"))}
  }
 }
 function endHold(e:React.PointerEvent,cancelled=false){
  const gesture=held.current
  if(!gesture||gesture.id!==e.pointerId)return
  window.clearTimeout(gesture.timer);held.current=null;setSliding(false)
  if(gesture.long){ignoreClick.current=true;if(cancelled||gesture.cancel)cancel();else stop()}
 }
 const micClass=compact?"grid size-10 shrink-0 place-items-center rounded-full touch-none select-none text-foreground hover:bg-muted disabled:opacity-50":action+" touch-none select-none"
 return <div className={compact?(active?"w-full min-w-0":"max-w-full min-w-0"):"my-1 space-y-2"}>
 {value?<div className="flex items-center gap-2"><VoiceBubble src={value.url}/><button type="button" className={action} onClick={()=>onChange()}><X size={15}/>{tr("移除")}</button></div>:
 <div className="flex flex-wrap items-center gap-2">
  {allowRecording&&status!=="preview"&&status!=="uploading"&&<>
   {active&&<><button type="button" aria-label={tr("取消录音")} className="grid size-10 shrink-0 place-items-center rounded-full text-muted-foreground" onClick={cancel}><Trash2 size={19}/></button>
   <span className="text-xs font-medium tabular-nums text-red-600">{status==="waiting"?tr("等待麦克风授权…"):Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0")}</span>
   <Wave bars={bars}/>{sliding&&<span className="text-xs text-red-600">{tr("松开取消")}</span>}</>}
   <button type="button" disabled={(!active&&disabled)||status==="stopping"} aria-label={tr(active?"结束录音":"录制语音")} className={micClass+(active?" !bg-red-500 !text-white":"")}
    onPointerDown={e=>{ignoreClick.current=false;if(e.button!==0||phase.current!=="idle")return;e.currentTarget.setPointerCapture(e.pointerId);const gesture={id:e.pointerId,x:e.clientX,long:false,cancel:false,timer:0};held.current=gesture;gesture.timer=window.setTimeout(()=>{if(held.current===gesture){gesture.long=true;void record()}},350)}}
    onPointerMove={e=>{const gesture=held.current;if(!gesture||gesture.id!==e.pointerId)return;if(gesture.long){gesture.cancel=gesture.x-e.clientX>65;setSliding(gesture.cancel)}else if(gesture.x-e.clientX>65){window.clearTimeout(gesture.timer);gesture.long=true;gesture.cancel=true}}}
    onPointerUp={e=>endHold(e)} onPointerCancel={e=>endHold(e,true)} onLostPointerCapture={e=>endHold(e,true)}
    onContextMenu={e=>e.preventDefault()}
    onClick={()=>{if(ignoreClick.current){ignoreClick.current=false;return}if(phase.current==="idle")void record();else stop()}}>
    {active?<Square size={15} fill="currentColor"/>:<Mic size={21}/>}
    {!compact&&!active&&tr("录音")}
   </button>
  </>}
  {draft&&preview&&<div className="flex w-full items-center gap-1"><button type="button" disabled={status==="uploading"} aria-label={tr("取消录音")} className="grid size-10 shrink-0 place-items-center" onClick={cancel}><Trash2 size={19}/></button><VoiceBubble src={preview} shape={shapeOf(draft)}/><button type="button" disabled={status==="uploading"} aria-label={tr("确认录音")} className="grid size-10 shrink-0 place-items-center rounded-full bg-indigo-600 text-white disabled:opacity-50" onClick={()=>void upload(draft)}><Check size={21}/></button></div>}
  {!recordOnly&&status==="idle"&&<><input hidden ref={input} type="file" accept="audio/*" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file){if(file.size>limit*1024*1024){setError(tr("文件为空或超过 {n} MB",{n:limit}));return}setDraft(file);transition("preview")}}}/>
   <button type="button" aria-label={tr("上传音频")} className={compact?micClass:action} disabled={disabled} onClick={()=>input.current?.click()}><Upload size={compact?19:15}/>{!compact&&tr("上传音频")}</button></>}
  {status==="uploading"&&<span role="status" className="text-xs text-muted-foreground">{tr("正在上传…")}</span>}
 </div>}
 {error&&<p role="alert" className="text-xs text-red-600">{error}</p>}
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

export function VoiceBubble({src,resolveSrc,shape}: {src:string;resolveSrc?:()=>Promise<string>;shape?:VoiceShape}) {
  const tr=usePortalText()
  const audio = React.useRef<HTMLAudioElement>(null)
  const localUrl=React.useRef("")
  const loading=React.useRef<AbortController|null>(null)
  const [wave,setWave]=React.useState<VoiceShape|undefined>(shape)
  const [active,setActive] = React.useState(false)
  const [buffering,setBuffering]=React.useState(false)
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
    setAt(0);setDuration(shape?.seconds||0);setWave(shape);setActive(false);setFailed(false);setBuffering(false)
    return () => { loading.current?.abort();loading.current=null;URL.revokeObjectURL(localUrl.current);localUrl.current="";node?.pause(); if (playing === node) playing = undefined }
  }, [src,shape])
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
        if (!node||loading.current) return
        if (!node.paused) return node.pause()
        if (playing !== node) playing?.pause()
        playing = node
        setFailed(false)
        node.playbackRate=rate
        const ctrl=new AbortController()
        loading.current=ctrl
        setBuffering(true)
        const timeout=window.setTimeout(()=>ctrl.abort(),25000)
        try {
          if(resolveSrc){const local=await resolveSrc();if(ctrl.signal.aborted||playing!==node||audio.current!==node)return;if(node.src!==local)node.src=local}
          else if(!localUrl.current&&!src.startsWith("blob:")){
            // For forum voice replies use one downloaded blob for playback and waveform.
            // Cross-origin or streaming sources may still fall back to native playback.
            try{
              const response=await fetch(src,{signal:ctrl.signal})
              if(!response.ok)throw Error("audio")
              if(Number(response.headers.get("content-length"))>4*1024*1024){void response.body?.cancel();throw Error("large")}
              const blob=await response.blob()
              if(blob.size>4*1024*1024)throw Error("large")
              if(ctrl.signal.aborted||audio.current!==node||playing!==node)return
              localUrl.current=URL.createObjectURL(blob);node.src=localUrl.current
            }catch{if(ctrl.signal.aborted)return}
          }
          if(!wave&&(node.src.startsWith("blob:")||src.startsWith("blob:"))){
            const source=node.src||src
            void fetch(source).then(r=>{if(!r.ok)throw Error("audio");return r.blob()}).then(decodeVoice).then(v=>{if(v&&audio.current===node&&node.src===source){setWave(v);setDuration(v.seconds)}}).catch(()=>{})
          }
          if(ctrl.signal.aborted||audio.current!==node||playing!==node)return
          if(node.ended)node.currentTime=0
          await node.play()
        } catch { if(audio.current===node&&loading.current===ctrl)setFailed(true) } finally {window.clearTimeout(timeout);if(loading.current===ctrl){loading.current=null;setBuffering(false)}}
      }}>
      {buffering?<span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"/>:active ? <Pause size={18}/> : <Play fill="currentColor" size={18}/>}
    </button>
    <div className="min-w-0 flex-1">
      <div className="relative">
      {wave?.bars.length? <Wave bars={wave.bars} progress={at/(duration||wave.seconds||1)}/>:null}
      <input type="range" aria-label={tr("播放进度")} min={0} max={duration||1} step={0.1} value={Math.min(at,duration||0)} disabled={!duration}
        className={"block w-full cursor-pointer accent-slate-500 disabled:opacity-40 "+(wave?.bars.length?"absolute inset-0 h-7 opacity-0 focus-visible:opacity-100":"h-4")}
        onChange={e=>{const node=audio.current;if(node&&duration){const v=Number(e.target.value);try{node.currentTime=v;setAt(v)}catch{}}}}/>
      </div>
      <div className="flex justify-between gap-1 text-[10px] tabular-nums text-muted-foreground"><span>{failed?tr("播放失败"):time(at)}</span><span>{duration?time(duration):"--:--"}</span></div>
    </div>
    <select aria-label={tr("播放速度")} value={rate} className="max-w-[58px] shrink-0 rounded-md bg-transparent px-0.5 py-1 text-xs font-medium text-muted-foreground" onChange={e=>{const v=Number(e.target.value);setRate(v);if(audio.current)audio.current.playbackRate=v}}>
      {[0.5,0.75,1,1.25,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}
    </select>
  </div>
}

