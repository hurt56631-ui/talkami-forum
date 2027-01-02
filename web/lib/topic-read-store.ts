const prefix = "talkami:read-topics:"
type Notify = () => void

// One storage listener per tab. Only subscribers of changed IDs are notified.
export function createTopicReadStore() {
  const records = new Map<string, Map<string,number>>()
  const memoryOnly = new Set<string>()
  const listeners = new Map<string, Map<string, Set<Notify>>>()
  function get(owner:string) {
    let ids = records.get(owner)
    if (!ids) {
      ids = new Map<string,number>()
      try {
        const data = JSON.parse(localStorage.getItem(prefix+owner) || "[]")
        if (Array.isArray(data)) for (const id of data.slice(-1000)) {
          if (typeof id === "string") ids.set(id,0)
          else if (Array.isArray(id) && typeof id[0]==="string" && Number.isFinite(id[1])) ids.set(id[0],id[1])
        }
      } catch {}
      records.set(owner, ids)
    }
    return ids
  }
  function notify(owner:string, id:string) {
    listeners.get(owner)?.get(id)?.forEach(fn=>fn())
  }
  function storage(event:StorageEvent) {
    for (const [owner,previous] of [...records]) {
      if (event.key!==null && event.key!==prefix+owner) continue
      records.delete(owner)
      const watched = listeners.get(owner)
      if (!watched) continue
      const current = get(owner)
      for (const id of watched.keys()) {
        if (previous.get(id)!==current.get(id)) notify(owner,id)
      }
    }
  }
  function subscribe(owner:string,id:string,fn:Notify) {
    if (!listeners.size) window.addEventListener("storage",storage)
    let watched = listeners.get(owner)
    if (!watched) listeners.set(owner, watched=new Map())
    let callbacks = watched.get(id)
    if (!callbacks) watched.set(id,callbacks=new Set())
    callbacks.add(fn)
    return () => {
      callbacks.delete(fn)
      if (!callbacks.size) watched.delete(id)
      if (!watched.size) {
        listeners.delete(owner)
        if (!memoryOnly.has(owner)) records.delete(owner)
      }
      if (!listeners.size) window.removeEventListener("storage",storage)
    }
  }
  function mark(owner:string,id:string|number,lastReply=0) {
    // Details may be opened without a mounted list. Pick up other tabs' writes.
    if (!listeners.has(owner) && !memoryOnly.has(owner)) records.delete(owner)
    const ids=get(owner), key=String(id)
    if ((ids.get(key)??-1)>=lastReply) { if (!listeners.has(owner) && !memoryOnly.has(owner)) records.delete(owner); return }
    ids.delete(key)
    ids.set(key,lastReply)
    const oldest=ids.size>1000 ? ids.keys().next().value : undefined
    if (oldest!==undefined) ids.delete(oldest)
    try {
      localStorage.setItem(prefix+owner,JSON.stringify([...ids]))
      memoryOnly.delete(owner)
      if (!listeners.has(owner)) records.delete(owner)
    } catch { memoryOnly.add(owner) }
    notify(owner,key)
    if (oldest!==undefined) notify(owner,oldest)
  }
  function has(owner:string,id:string,lastReply=0) {
    const stamp=get(owner).get(id)
    return stamp!==undefined && (stamp===0 || stamp>=lastReply)
  }
  return {subscribe,mark,has,stamp:(owner:string,id:string)=>get(owner).get(id),legacy:(owner:string,id:string)=>get(owner).get(id)===0}
}
