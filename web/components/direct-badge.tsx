import * as React from "react"
import { MessageCircle } from "lucide-react"
import Link from "@/components/common/link"
import { directRequest } from "@/components/direct-api"

import { useCurrentUser } from "@/components/app/app-provider"
import { createDirectEvents, type Lease } from "./direct-events"

// React disposes the old user's subscriptions before setting up the new ones.
let current: {owner:string;events:ReturnType<typeof createDirectEvents>} | undefined
function subscribe(owner:string,lease:Lease) {
  if (!owner) return
  if (current?.owner!==owner) current={owner,events:createDirectEvents(Math.random,owner)}
  return current.events.subscribe(lease)
}
export function subscribeInbox(owner:string,inbox:(ids?:string[])=>void) {
  return subscribe(owner,{inbox})
}
export function refreshDirect() { current?.events.invalidate() }
export function refreshPeer(peer:string) { current?.events.invalidate("thread:"+peer) }

export function useDirectConnection() {
  const owner=useCurrentUser()?.id||""
  React.useEffect(() => subscribe(owner,{}), [owner])
}

function watchNetwork(update:()=>void) {
  window.addEventListener("online",update)
  window.addEventListener("offline",update)
  return ()=>{
    window.removeEventListener("online",update)
    window.removeEventListener("offline",update)
  }
}
export function useDirectOnline() {
  return React.useSyncExternalStore(watchNetwork,()=>window.navigator.onLine!==false,()=>true)
}

export function usePresenceTick() {
  const owner=useCurrentUser()?.id||""
  const [tick,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => subscribe(owner,{presence:update}), [owner])
  return tick
}

export function useDirectUpdates(peer="", enabled=true) {
  const owner=useCurrentUser()?.id||""
  const [version,update] = React.useReducer((v:number) => v+1,0)
  React.useEffect(() => {
    if (enabled) return subscribe(owner,{peer,update})
  }, [owner,peer,enabled])
  return version
}

export function DirectBadge() {
  const owner=useCurrentUser()?.id||""
  const version = useDirectUpdates()
  const [count,setCount] = React.useState(0)
  React.useEffect(() => {
    if(!owner){setCount(0);return}
    let current = true
    directRequest<{count:number}>(owner,"/api/direct/count").then(r => {if(current) setCount(r.count)}).catch(()=>{})
    return () => {current=false}
  },[owner,version])
  return <Link href="/direct" aria-label={"私信，"+count+" 条未读"} title="私信"
    className="relative ml-auto mr-3 grid size-10 place-items-center rounded-full text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950">
    <MessageCircle size={21}/>
    {count>0 && <span className="absolute -right-1 top-0 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[11px] leading-4 text-white">{count>99?"99+":count}</span>}
  </Link>
}
