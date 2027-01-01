export type Presence={online:boolean;lastActive?:number}
export function presenceLabel(p?:Presence,now=Date.now(),locale="zh-CN") {
 if(!p)return ""
 if(p.online)return (locale==="my-MM"?"အွန်လိုင်း":"在线")
 if(!p.lastActive||now-p.lastActive>86400000)return (locale==="my-MM"?"အော့ဖ်လိုင်း":"离线")
 const minutes=Math.max(1,Math.round((now-p.lastActive)/60000))
 return minutes<60?(locale==="my-MM"? "လွန်ခဲ့သော "+minutes+" မိနစ်":minutes+"分钟前活跃"):(locale==="my-MM"?"လွန်ခဲ့သော "+Math.floor(minutes/60)+" နာရီ":Math.floor(minutes/60)+"小时前活跃")
}

export function partnerWindow(length:number,scroll:number,height:number,rowHeight:number,overscan=4) {
 const start=Math.min(length,Math.max(0,Math.floor(scroll/rowHeight)-overscan))
 const end=Math.max(start,Math.min(length,Math.ceil((scroll+height)/rowHeight)+overscan))
 return {start,end}
}

// A directory can hold many pages. Compare only the requested window and
// preserve object identity for unchanged memoized rows (including private ones).
export function applyPresence<T extends {user:{id:string};presence?:Presence}>(
 rows:T[], start:number, ids:string[], data:Record<string,Presence>, onlineOnly:boolean
) {
 let result:T[]|undefined
 for(let i=ids.length-1;i>=0;i--){
  const index=start+i, row=rows[index]
  if(!row || row.user.id!==ids[i])continue
  const presence=Object.hasOwn(data,ids[i])?data[ids[i]]:undefined
  if(onlineOnly && !presence?.online){
   result??=rows.slice()
   result.splice(index,1)
  }else if(row.presence?.online!==presence?.online || row.presence?.lastActive!==presence?.lastActive){
   result??=rows.slice()
   result[index]={...row,presence}
  }
 }
 return result||rows
}

// One mounted directory, at most four filter combinations. Keep the original
// fetch time: repeatedly switching tabs must not extend a stale page's life.
export function createPartnerViews<T extends {rows:unknown[]}>() {
 const views=new Map<string,{page:T;scroll:number;at:number}>()
 function save(key:string,page:T,scroll:number,at:number) {
  views.delete(key)
  if(page.rows.length>480)return
  views.set(key,{page,scroll,at})
  while(views.size>4)views.delete(views.keys().next().value!)
 }
 function restore(key:string,now:number,online:boolean) {
  const view=views.get(key)
  if(!view)return
  views.delete(key)
  if(now-view.at>=(online?45000:120000))return
  return view
 }
 return {save,restore,clear:()=>views.clear()}
}

// Status changes can move a person from the online section to the offline
// section between pages. Keep their original position but refresh the row.
export function mergePartnerPage<T extends {user:{id:string}}>(rows:T[],incoming:T[]) {
 if(!incoming.length)return rows
 const positions=new Map(rows.map((row,i)=>[row.user.id,i]))
 const next=rows.slice()
 for(const row of incoming) {
  const index=positions.get(row.user.id)
  if(index!==undefined)next[index]=row
  else {positions.set(row.user.id,next.length);next.push(row)}
 }
 return next
}

export function presenceDelay(now:number,fetchedAt:number,lastSuccess:number) {
 return Math.max(400,5000-(now-Math.max(fetchedAt,lastSuccess)))
}
