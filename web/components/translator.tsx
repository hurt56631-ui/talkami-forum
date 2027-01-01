import * as React from "react"
import { Link } from "react-router"
import { ArrowLeftRight, Download, Mic, Settings2, Square, ArrowLeft } from "lucide-react"
import { useI18n, usePortalText } from "@/lib/i18n/provider"
import { languages, preferredTarget, translateText, TranslationSettings } from "./translation"

const packs:Record<string,[string,string,string]>={
 "zh-CN":["zh","zh-Hans","zh-CN"],"zh-TW":["zh","zh-Hant","zh-TW"],
 my:["my","my","my-MM"],vi:["vi","vi","vi-VN"],en:["en-ru-uk","en","en-US"],
 th:["th-lo","th","th-TH"],ja:["ja","ja","ja-JP"],ko:["ko","ko","ko-KR"],
 id:["id-ms","id","id-ID"],ms:["id-ms","ms","ms-MY"]
}
const field="min-w-0 flex-1 rounded-2xl bg-background p-3 text-sm leading-loose"
type Speech={
 lang:string;start():void;stop():void;abort():void
 onresult:(event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void
 onerror:()=>void;onend:()=>void
}
export default function Translator({owner,close}:{owner:string;close:()=>void}){
 const tr=usePortalText()
 const [target,setTarget]=React.useState(()=>preferredTarget(""))
 const [source,setSource]=React.useState(target==="zh-CN"?"my":"zh-CN")
 const [tiny,setTiny]=React.useState(false)
 const [ready,setReady]=React.useState(false)
 const [input,setInput]=React.useState("")
 const [result,setResult]=React.useState("")
 const [settings,setSettings]=React.useState(false)
 const [phase,setPhase]=React.useState("")
 const [progress,setProgress]=React.useState("")
 const [error,setError]=React.useState("")
 const worker=React.useRef<Worker|null>(null)
 const stop=React.useRef(()=>{})
 const dispose=React.useRef(()=>{})
 const alive=React.useRef(true)
 const timer=React.useRef(0)
 const my=useI18n().locale==="my-MM"
 const [file,lang,locale]=packs[source]||["","",source]
 const busy=!!phase
 React.useEffect(()=>{
  alive.current=true

  const hidden=()=>{if(document.hidden)stop.current()}
  document.addEventListener("visibilitychange",hidden)
  return()=>{alive.current=false;clearTimeout(timer.current);dispose.current();document.removeEventListener("visibilitychange",hidden)}
 },[])
 function fail(reason=""){
  clearTimeout(timer.current)
  setPhase("");setProgress("");setError(reason||(my?"မိုက်အသုံးပြုခွင့်နဲ့ ဘရောက်ဇာကို စစ်ပါ။":"无法录音，请检查麦克风授权和浏览器语音支持。"))
 }
 async function translate(text:string){
  if(!text.trim())return
  setPhase("translate");setResult("");setError("")
  try{const data=await translateText(owner,text.trim(),target);setResult(data.text)}
  catch{setError(tr("翻译暂不可用，请稍后重试"))}
  finally{setPhase("")}
 }
 function recognized(text:string){
  if(!alive.current)return
  clearTimeout(timer.current);stop.current=()=>{};setPhase("")
  if(!text.trim()){setError(tr("没有听清，请重试"));return}
  setInput(text);void translate(text)
 }
 const latest=React.useRef(recognized);latest.current=recognized
 React.useEffect(()=>{
  setReady(false);setError("")
  if(!tiny||!file)return
  if(!window.DecompressionStream||!window.WebAssembly){fail(my?"ဘရောက်ဇာကို အပ်ဒိတ်လုပ်ပါ။":"浏览器缺少模型解压或运行支持，请更新浏览器。");return}
  const w=new Worker(new URL("./tiny-asr.worker.js",import.meta.url),{type:"module"})
  worker.current=w
  w.onerror=()=>{worker.current=null;fail(my?"မော်ဒယ် ဖွင့်မရပါ။":"语音引擎启动失败，请刷新重试。")}
  w.onmessage=({data})=>{
   if(data.error){setReady(false);fail(/Quota|storage|denied/i.test(data.error)?(my?"နေရာလွတ်နဲ့ သိမ်းခွင့်ကို စစ်ပါ။":"无法保存语言包，请检查剩余空间和网站存储权限。"):(my?"ဘာသာစကားဖိုင် ပြန်ဒေါင်းပါ။":"语言包加载失败，点击下载重试。")+" "+data.error.slice(0,90))}
   else if(data.progress)setProgress(data.progress)
   else if("cached" in data)setReady(data.cached)
   else if(data.ready){setReady(true);setPhase("");setProgress("")}
   else if("text" in data)latest.current(data.text)
  }
  w.postMessage({check:true,file})
  return()=>{w.terminate();worker.current=null}
 },[tiny,file])
 async function start(){
  if(!window.isSecureContext){fail(my?"မိုက်သုံးဖို့ HTTPS နဲ့ ဖွင့်ပါ။":"录音需要 HTTPS，请通过安全域名打开。文字翻译和下载仍可用。");return}
  setError("");setResult("");setPhase("wait")
  try{
   if(!tiny){
    const browser=window as Window & {SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech}
    const Engine=browser.webkitSpeechRecognition||browser.SpeechRecognition
    if(!Engine)throw Error()
    const speech=new Engine()
    let done=false
    speech.lang=locale
    speech.onresult=e=>{if(!done){done=true;recognized(e.results[0][0].transcript)}}
    speech.onerror=speech.onend=()=>{if(!done){done=true;fail()}}
    stop.current=()=>{if(!done)speech.stop()}
    dispose.current=()=>{done=true;speech.abort()}
    speech.start()
   }else{
    if(!worker.current||!ready||!window.MediaRecorder)throw Error()
    const stream=await navigator.mediaDevices.getUserMedia({audio:true})
    const release=()=>stream.getTracks().forEach(t=>t.stop())
    if(!alive.current){release();return}
    dispose.current=release
    const recorder=new MediaRecorder(stream)
    const chunks:Blob[]=[]
    recorder.ondataavailable=e=>chunks.push(e.data)
    recorder.onerror=()=>{release();fail()}
    recorder.onstop=async()=>{
     release();clearTimeout(timer.current)
     if(!alive.current)return
     setPhase("recognize")
     try{
      const ctx=new OfflineAudioContext(1,1,16000)
      const audio=await ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
      const pcm=audio.getChannelData(0).slice()
      if(!worker.current)throw Error()
      worker.current.postMessage({file,lang,pcm},[pcm.buffer])
     }catch{fail()}
    }
    stop.current=()=>{if(recorder.state==="recording")recorder.stop()}
    recorder.start()
   }
   setPhase("record")
   timer.current=window.setTimeout(()=>stop.current(),30000)
  }catch{dispose.current();fail()}
 }
 function select(value:string,change:(v:string)=>void,sourceList=false){
  return <select disabled={busy} className={field} aria-label={tr(sourceList?"语音语言":"目标语言")} value={value} onChange={e=>{change(e.target.value);setResult("")}}>
   {languages.map(([id,name])=><option value={id} key={id}>{name}</option>)}
  </select>
 }
 return <main className="fixed inset-0 z-[100] overflow-y-auto bg-[#f4f6fc] text-foreground dark:bg-slate-950">
 <div className="mx-auto grid max-w-xl gap-4 px-4 pt-[max(20px,env(safe-area-inset-top))] pb-12 leading-loose">
  <header className="mb-2 flex items-center justify-between"><button className="rounded-full bg-background p-3" aria-label={tr("关闭")} onClick={close}><ArrowLeft size={20}/></button><strong className="text-lg">{tr("语音与文字翻译")}</strong><button className="rounded-full bg-background p-3" disabled={busy} aria-label={tr("翻译设置")} onClick={()=>setSettings(true)}><Settings2 size={20}/></button></header>
  {settings&&<TranslationSettings owner={owner} close={()=>{setSettings(false);setTarget(preferredTarget(input))}}/>}
  {!owner?<Link to="/user/signin?redirect=%2F%23learn" className="text-indigo-600">{tr("请先登录")}</Link>:<>
  <div className="flex items-center gap-3">{select(source,setSource,true)}<button disabled={busy} aria-label={tr("交换语言")} onClick={()=>{setSource(target);setTarget(source);if(result)setInput(result);setResult("")}}><ArrowLeftRight size={19}/></button>{select(target,setTarget)}</div>
  <textarea className="min-h-40 w-full resize-none rounded-3xl bg-background p-5 text-lg leading-loose shadow-sm outline-indigo-400" disabled={busy} maxLength={2000} placeholder={tr("输入文字或点击麦克风")} value={input} onChange={e=>{setInput(e.target.value);setResult("")}}/>
  <div className="flex gap-3">
   <button className="grid size-14 shrink-0 place-items-center rounded-2xl bg-teal-600 text-white disabled:opacity-40" aria-label={tr(phase==="record"?"停止录音":"语音识别")} disabled={(busy&&phase!=="record")||(tiny&&!ready)} onClick={()=>phase==="record"?stop.current():void start()}>{phase==="record"?<Square/>:<Mic/>}</button>
   <button className="flex-1 rounded-2xl bg-indigo-600 px-3 text-white disabled:opacity-50" disabled={busy||!input.trim()} onClick={()=>void translate(input)}>{tr(phase==="record"?"正在录音…":phase==="translate"?"翻译中":busy?"正在加载…":"翻译")}</button>
  </div>
  {error&&<div role="alert" className="text-sm text-rose-600">{error}</div>}
  {result&&<div aria-live="polite" className="whitespace-pre-wrap rounded-3xl bg-indigo-500/10 p-5 text-lg [overflow-wrap:anywhere]">{result}</div>}
  <div className="flex flex-wrap items-center gap-2 text-sm">
   <select className={field} aria-label={tr("语音识别")} value={tiny?"local":"web"} disabled={busy} onChange={e=>setTiny(e.target.value==="local")}><option value="web">Google / Web Speech</option><option value="local">TinyASR</option></select>
   {tiny&&(!file?<span>{tr("暂无语言包")}</span>:ready?<span>{tr("已下载")}</span>:<button disabled={busy} className="flex items-center gap-1 text-indigo-600" onClick={()=>{if(!worker.current){fail();return}setError("");setPhase("download");worker.current.postMessage({file})}}><Download size={16}/>{progress||tr("下载语言包")}</button>)}
  </div>
  <p className="text-xs leading-loose text-muted-foreground">{tr(tiny?"每种语言约 30–40 MB。设备识别，文字发送到翻译服务。":"浏览器可能将录音发往云端识别。")}</p>
  </>}
 </div></main>
}
