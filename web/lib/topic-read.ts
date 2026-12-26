import {useEffect,useState} from "react"

const records=new Map<string,Set<string>>()
const prefix="talkami:read-topics:"
const eventName="talkami:topic-read"
function get(owner:string) {
  let ids=records.get(owner)
  if(!ids){
    ids=new Set<string>()
    if(typeof window!=="undefined") {
      try {const list=JSON.parse(localStorage.getItem(prefix+owner)||"[]");if(Array.isArray(list))for(const id of list.slice(-1000))if(typeof id==="string")ids.add(id)} catch{}
    }
    records.set(owner,ids)
  }
  return ids
}
export function markTopicRead(owner:string,id:string|number) {
  const ids=get(owner),key=String(id)
  if(ids.has(key))return
  ids.add(key)
  while(ids.size>1000){const next=ids.values().next();if(next.done)break;ids.delete(next.value)}
  try{localStorage.setItem(prefix+owner,JSON.stringify([...ids]))}catch{}
  window.dispatchEvent(new Event(eventName))
}
export function useTopicRead(owner:string,id:string|number) {
  const [read,setRead]=useState(false)
  useEffect(()=>{
    const update=()=>setRead(get(owner).has(String(id)))
    const storage=(e:StorageEvent)=>{if(e.key===prefix+owner||e.key===null){records.delete(owner);update()}}
    update()
    window.addEventListener(eventName,update)
    window.addEventListener("storage",storage)
    return()=>{window.removeEventListener(eventName,update);window.removeEventListener("storage",storage)}
  },[owner,id])
  return read
}
