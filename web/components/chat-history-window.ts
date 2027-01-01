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

// Inbox rows are sorted newest first. Only join ranges when the head reaches
// the previous high-water mark. After an extended disconnect a full head can
// hide a gap, even when some of the same people appear with newer messages.
type InboxRow = {user:{id:string};note:{id:number}}
type InboxPage<T> = {rows:T[];more:boolean}
export function mergeInbox<T extends InboxRow>(previous:InboxPage<T>|undefined, page:InboxPage<T>, before=0):InboxPage<T> {
  if (!previous) return page
  if (before) {
    // A refresh may have replaced the list during this older-page request.
    if (!previous.more || before!==previous.rows.at(-1)?.note.id) return previous
    const known=new Set(previous.rows.map(row=>row.user.id))
    const tail=page.rows.filter(row=>!known.has(row.user.id))
    return {rows:previous.rows.concat(tail),more:page.more}
  }
  const boundary=page.rows.at(-1)?.note.id
  if (!page.more || !boundary || boundary>(previous.rows[0]?.note.id??0)) return page
  const head=new Set(page.rows.map(row=>row.user.id))
  const tail=previous.rows.filter(row=>row.note.id<boundary && !head.has(row.user.id))
  return {rows:page.rows.concat(tail),more:previous.more}
}

// Bucket by message ID so adding older history does not shift existing keys.
// Keep boundary notes for timestamps and avatar runs across adjacent groups.
export type HistoryGroup<T> = {
  key:number
  notes:T[]
  previous?:T
  next?:T
  quick?:number
}
export function groupHistory<T extends {id:number;mine:boolean;text:string}>(rows:T[]) {
  const groups:HistoryGroup<T>[]=[]
  let quickGroup:HistoryGroup<T>|undefined
  let quick:number|undefined
  for (let i=0;i<rows.length;i++) {
    const note=rows[i],key=Math.floor(note.id/16)
    let group=groups.at(-1)
    if (!group || group.key!==key) {
      if (group) group.next=note
      group={key,notes:[],previous:rows[i-1]}
      groups.push(group)
    }
    group.notes.push(note)
    if (!note.mine && note.text) { quickGroup=group;quick=note.id }
  }
  if (quickGroup) quickGroup.quick=quick
  return groups
}

export function sameHistoryGroup<T>(a:HistoryGroup<T>,b:HistoryGroup<T>) {
  return a===b || (a.key===b.key && a.previous===b.previous && a.next===b.next &&
    a.quick===b.quick && a.notes.length===b.notes.length &&
    a.notes.every((note,i)=>note===b.notes[i]))
}

// Merge the server's descending subset without moving the cursor past any
// unloaded rows. A read receipt for an old, unloaded thread is not a new page.
export function patchInbox<T extends InboxRow>(previous:InboxPage<T>,updates:T[]):InboxPage<T> {
  if (!updates.length) return previous
  const floor=previous.more ? previous.rows.at(-1)?.note.id??0 : 0
  const incoming=updates.filter(row=>row.note.id>=floor)
  if (!incoming.length) return previous
  const byPeer=new Map(incoming.map(row=>[row.user.id,row]))
  const keep=previous.rows.filter(row=>{
    const change=byPeer.get(row.user.id)
    if (!change) return true
    if (change.note.id>=row.note.id) return false
    byPeer.delete(row.user.id)
    return true
  })
  const rows:T[]=[]
  let i=0
  for (const row of byPeer.values()) {
    while (i<keep.length && keep[i].note.id>row.note.id) rows.push(keep[i++])
    rows.push(row)
  }
  return {rows:rows.concat(keep.slice(i)),more:previous.more}
}
