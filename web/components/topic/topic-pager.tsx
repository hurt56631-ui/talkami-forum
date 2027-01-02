import * as React from "react"
import { useLocation, useNavigationType } from "react-router-dom"
import { useCurrentUser } from "@/components/app/app-provider"
import { LoadMore } from "@/components/common/load-more"
import type { Topic } from "@/lib/api/types"

type Props = React.ComponentProps<typeof LoadMore<Topic>>
type Page = Parameters<NonNullable<Props["onPageStateChange"]>>[0]
type Snapshot = {key:string;owner:string;id:string;top:number;page:Page;at:number}

// Keep just the last opened list in this tab. Match the exact history entry,
// not just the URL, so a fresh visit never jumps into an older session.
let saved:Snapshot|undefined
export function TopicPager(props:Props) {
  const owner=String(useCurrentUser()?.id||"guest")
  const {key}=useLocation()
  const pop=useNavigationType()==="POP"
  const list=React.useRef<HTMLDivElement>(null)
  const state=React.useRef<Page | undefined>(undefined)
  const restore=React.useMemo(()=>{
    if (!pop || saved?.owner!==owner || saved.key!==key || Date.now()-saved.at>1800000) return
    const fresh=new Map(props.initialItems?.map(item=>[item.id,item]))
    const items=saved.page.items.map(item=>fresh.get(item.id)??item)
    return {...saved,page:{...saved.page,items}}
  },[key,owner,pop,props.initialItems])
  React.useLayoutEffect(()=>{
    if (!restore) return
    const frame=requestAnimationFrame(()=>{
      const row=Array.from(list.current?.querySelectorAll<HTMLElement>("[data-topic-row]")||[])
        .find(el=>el.dataset.topicRow===restore.id)
      if (row) window.scrollBy(0,row.getBoundingClientRect().top-restore.top)
    })
    return ()=>cancelAnimationFrame(frame)
  },[restore])
  return <div ref={list} className="contents" onClickCapture={event=>{
    const link=(event.target as Element).closest<HTMLAnchorElement>('a[href^="/topic/"]')
    const row=link?.closest<HTMLElement>("[data-topic-row]")
    const page=state.current
    if (!page || !row?.dataset.topicRow || event.ctrlKey || event.metaKey || event.shiftKey) return
    saved=page.items.length<=500 ? {key,owner,id:row.dataset.topicRow,top:row.getBoundingClientRect().top,page,at:Date.now()} : undefined
  }}>
    <LoadMore<Topic> {...props}
      initialItems={restore?.page.items??props.initialItems}
      initialCursor={restore?.page.cursor??props.initialCursor}
      initialHasMore={restore?.page.hasMore??props.initialHasMore}
      onPageStateChange={page=>{state.current=page;props.onPageStateChange?.(page)}}/>
  </div>
}
