// A request ID belongs to one immutable send intent. Retrying the same payload
// uses the same ID; editing the payload or successfully sending starts a new intent.
export type SendAttempt = {id:string;text:string;file?:Blob;replyId?:number}

export function prepareSend(previous:SendAttempt|undefined,text:string,file?:Blob,random=()=>globalThis.crypto.getRandomValues(new Uint8Array(16))):SendAttempt {
 if(previous&&previous.text===text&&previous.file===file)return previous
 const id=Array.from(random(),byte=>byte.toString(16).padStart(2,"0")).join("")
 return {id,text,file}
}

// Local text echoes never take part in server pagination, read receipts or media URLs.
type Echo = {
  attempt: SendAttempt
  state: "sending" | "accepted" | "failed"
  serverId?: number
  error?: string
}
type HistoryRow = {id:number; mine:boolean; clientId?:string}
const empty: readonly Echo[] = []

export function createTextOutbox() {
  let owner = ""
  const threads = new Map<string, readonly Echo[]>()
  const listeners = new Set<() => void>()
  function emit() { for (const notify of listeners) notify() }
  function reset(account:string) {
    if (owner===account) return
    owner=account
    threads.clear()
    emit()
  }
  function subscribe(notify:()=>void) {
    listeners.add(notify)
    return () => { listeners.delete(notify) }
  }
  function get(account:string,peer:string) {
    return account && owner===account ? threads.get(peer) ?? empty : empty
  }
  function save(peer:string,rows:readonly Echo[]) {
    if (rows.length) threads.set(peer,rows)
    else threads.delete(peer)
    emit()
  }
  // Keep unconfirmed messages until explicitly dismissed. Never evict an in-flight request.
  function begin(account:string,peer:string,attempt:SendAttempt,retry=false) {
    if (!account || owner!==account || attempt.file || !attempt.text) return false
    const rows=get(account,peer)
    if (rows.some(row=>row.state==="sending")) return false
    const item:Echo={attempt,state:"sending"}
    if (retry) {
      if (!rows.some(row=>row.attempt===attempt && row.state==="failed")) return false
      save(peer,rows.map(row=>row.attempt===attempt ? item : row))
      return true
    }
    if (rows.some(row=>row.attempt.id===attempt.id)) return false
    if (!rows.length && threads.size>=16) {
      const stale=[...threads].find(([,items])=>items.every(row=>row.state==="accepted"))
      if (!stale) return false
      threads.delete(stale[0])
    }
    const keep=rows.length<8 ? rows : rows.filter(row=>row.state!=="accepted")
    if (keep.length>=8) return false
    save(peer,[...keep,item])
    return true
  }
  function settle(account:string,peer:string,attempt:SendAttempt,result:{id:number}|{error:string}) {
    const rows=get(account,peer)
    // History may have already resolved the echo, even if the POST timed out.
    if (!rows.some(row=>row.attempt===attempt && row.state==="sending")) return false
    const item:Echo="id" in result
      ? {attempt,state:"accepted",serverId:result.id}
      : {attempt,state:"failed",error:result.error}
    save(peer,rows.map(row=>row.attempt===attempt ? item : row))
    return true
  }
  function reconcile(account:string,peer:string,history:readonly HistoryRow[]) {
    const rows=get(account,peer)
    if (!rows.length || !history.length) return
    // A delayed, accepted POST can already be older than the loaded history window.
    const keep=rows.filter(row=>(row.serverId===undefined || row.serverId>=history[0].id)
      && !history.some(note=>note.mine &&
      (note.clientId===row.attempt.id || note.id===row.serverId)))
    if (keep.length!==rows.length) save(peer,keep)
  }
  function dismiss(account:string,peer:string,attempt:SendAttempt) {
    const rows=get(account,peer)
    const keep=rows.filter(row=>row.attempt!==attempt || row.state!=="failed")
    if (keep.length!==rows.length) save(peer,keep)
  }
  return {reset,subscribe,get,begin,settle,reconcile,dismiss}
}
