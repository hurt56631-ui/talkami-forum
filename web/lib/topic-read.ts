import { useCallback, useSyncExternalStore } from "react"
import { createTopicReadStore } from "./topic-read-store"

const store = createTopicReadStore()
const unread = () => false

export const markTopicRead = store.mark

export function useTopicRead(owner:string,id:string|number) {
  const key = String(id)
  const subscribe = useCallback((fn:()=>void)=>store.subscribe(owner,key,fn),[owner,key])
  return useSyncExternalStore(subscribe,()=>store.has(owner,key),unread)
}
