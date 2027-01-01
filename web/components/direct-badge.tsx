import * as React from "react"
import { MessageCircle } from "lucide-react"
import Link from "@/components/common/link"
import { apiFetch } from "@/lib/api/client"

const listeners = new Set<() => void>()
const presenceListeners = new Set<() => void>()
let lastPresenceTick = 0
function pulsePresence(){if(document.hidden||Date.now()-lastPresenceTick<55000)return;lastPresenceTick=Date.now();presenceListeners.forEach(fn=>fn())}
export function usePresenceTick(){const [tick,update]=React.useReducer((v:number)=>v+1,0);React.useEffect(()=>{presenceListeners.add(update);return()=>{presenceListeners.delete(update)}},[]);return tick}
let live: EventSource | undefined
let timer: number | undefined
let fallback: number | undefined
export function refreshDirect() {
  if (timer !== undefined) return
  timer = window.setTimeout(() => { timer=undefined; listeners.forEach(fn => fn()) }, 120)
}

export function useDirectUpdates() {
  const [version,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => {
    listeners.add(update)
    if (listeners.size === 1) {
      if ("EventSource" in window) {
        live = new EventSource("/api/direct/live")
        live.onmessage = refreshDirect
        live.onopen = refreshDirect
        live.addEventListener("presence",pulsePresence)
      }
      window.addEventListener("focus",refreshDirect)
      document.addEventListener("visibilitychange",refreshDirect)
      window.addEventListener("online",refreshDirect)
      fallback = window.setInterval(() => {
        if (!document.hidden) {refreshDirect();pulsePresence()}
      }, live ? 60000 : 30000)
    }
    return () => {
      listeners.delete(update)
      if (!listeners.size) {
        window.clearInterval(fallback)
        window.clearTimeout(timer)
        timer=undefined
        window.removeEventListener("online",refreshDirect)
        live?.close()
        live = undefined
        window.removeEventListener("focus",refreshDirect)
        document.removeEventListener("visibilitychange",refreshDirect)
      }
    }
  },[])
  return version
}

export function DirectBadge() {
  const version = useDirectUpdates()
  const [count,setCount] = React.useState(0)
  React.useEffect(() => {
    let current = true
    apiFetch<{count:number}>("/api/direct/count").then(r => {if(current) setCount(r.count)}).catch(()=>{})
    return () => {current=false}
  },[version])
  return <Link href="/direct" aria-label={"私信，"+count+" 条未读"} title="私信"
    className="relative ml-auto mr-3 grid size-10 place-items-center rounded-full text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950">
    <MessageCircle size={21}/>
    {count>0 && <span className="absolute -right-1 top-0 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[11px] leading-4 text-white">{count>99?"99+":count}</span>}
  </Link>
}

