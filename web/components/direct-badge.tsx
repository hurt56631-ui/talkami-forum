import * as React from "react"
import { MessageCircle } from "lucide-react"
import Link from "@/components/common/link"
import { apiFetch } from "@/lib/api/client"

import { createDirectEvents } from "./direct-events"

const events = createDirectEvents()
export function refreshDirect() { events.invalidate() }
export function refreshPeer(peer:string) { events.invalidate("thread:"+peer) }

export function useDirectConnection() {
  React.useEffect(() => events.subscribe({}), [])
}

export function usePresenceTick() {
  const [tick,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => events.subscribe({presence:update}), [])
  return tick
}

export function useDirectUpdates(peer="", enabled=true) {
  const [version,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => {
    if (enabled) return events.subscribe({peer,update})
  }, [peer,enabled])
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

