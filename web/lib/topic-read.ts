import { useCallback, useEffect, useSyncExternalStore } from "react"
import { createTopicReadStore } from "./topic-read-store"

const store = createTopicReadStore()
const unread = () => false

export const lastTopicVisit = store.stamp
export const markTopicRead = store.mark

export function useTopicRead(owner:string,id:string|number,lastReply=0) {
  const key = String(id)
  const subscribe = useCallback((fn:()=>void)=>store.subscribe(owner,key,fn),[owner,key])
  useEffect(()=>{
    if(lastReply>0 && store.legacy(owner,key)) store.mark(owner,key,lastReply)
  },[owner,key,lastReply])
  return useSyncExternalStore(subscribe,()=>store.has(owner,key,lastReply),unread)
}
