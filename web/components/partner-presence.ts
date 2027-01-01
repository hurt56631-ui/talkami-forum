export type Presence={online:boolean;lastActive?:number}
export function presenceLabel(p?:Presence,now=Date.now()) {
 if(!p)return ""
 if(p.online)return "在线"
 if(!p.lastActive||now-p.lastActive>86400000)return "离线"
 const minutes=Math.max(1,Math.round((now-p.lastActive)/60000))
 return minutes<60?minutes+"分钟前活跃":Math.floor(minutes/60)+"小时前活跃"
}

export function partnerWindow(length:number,scroll:number,height:number,rowHeight:number,overscan=4) {
 const start=Math.min(length,Math.max(0,Math.floor(scroll/rowHeight)-overscan))
 const end=Math.max(start,Math.min(length,Math.ceil((scroll+height)/rowHeight)+overscan))
 return {start,end}
}
