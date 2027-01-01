// The browser keeps a sliding window; the server remains the source of truth.
// IDs are globally allocated but only ordered within the requested conversation.
export const CHAT_WINDOW_LIMIT = 300

export function mergeHistoryRows<T extends {id:number}>(old:T[], incoming:T[]):T[] {
 if(!incoming.length)return old
 if(!old.length || old[old.length-1].id<incoming[0].id)return old.concat(incoming)
 return [...new Map([...old,...incoming].map(n=>[n.id,n])).values()].sort((a,b)=>a.id-b.id)
}

export function slideHistoryWindow<T extends {id:number}>(old:T[], incoming:T[], direction:"older"|"newer",limit=CHAT_WINDOW_LIMIT) {
 const merged=mergeHistoryRows(old,incoming)
 const trimmed=merged.length>limit
 return {rows:trimmed?(direction==="older"?merged.slice(0,limit):merged.slice(-limit)):merged,trimmed}
}

export function atLatest(rows:{id:number}[], last:number) {
 return (rows[rows.length-1]?.id||0)>=last
}
