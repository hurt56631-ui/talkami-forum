import * as React from "react"
import { MessageCircle } from "lucide-react"
import Link from "@/components/common/link"
import { apiFetch } from "@/lib/api/client"

const listeners = new Set<() => void>()
let live: EventSource | undefined
let timer: number | undefined
export function refreshDirect() {
  window.clearTimeout(timer)
  timer = window.setTimeout(() => listeners.forEach(fn => fn()), 120)
}

export function useDirectUpdates() {
  const [version,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => {
    listeners.add(update)
    if (listeners.size === 1) {
      if ("EventSource" in window) {
        live = new EventSource("/api/direct/live")
        live.onmessage = refreshDirect
      }
      window.addEventListener("focus",refreshDirect)
      document.addEventListener("visibilitychange",refreshDirect)
    }
    const fallback = window.setInterval(() => {
      if (!document.hidden && live?.readyState !== 1) refreshDirect()
    },45000)
    return () => {
      listeners.delete(update)
      window.clearInterval(fallback)
      if (!listeners.size) {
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
    className="relative ml-auto mr-3 grid size-10 place-items-center rounded-full text-teal-700 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950">
    <MessageCircle size={21}/>
    {count>0 && <span className="absolute -right-1 top-0 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[11px] leading-4 text-white">{count>99?"99+":count}</span>}
  </Link>
}
