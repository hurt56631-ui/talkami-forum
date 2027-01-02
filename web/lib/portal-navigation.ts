// Keep only actual tab roots above the main navigation dock.
export function showPortalNav(pathname:string,hash:string,search:string){
 const query=new URLSearchParams(search)
 if(pathname==="/")return query.get("view")!=="teacher"&&query.get("view")!=="translate"&&(!hash||hash==="#learn"||hash==="#me")
 if(pathname==="/direct")return !query.get("peer")
 if(pathname==="/partners")return !query.has("edit")
 return pathname==="/topics"||pathname==="/user/messages"
}
