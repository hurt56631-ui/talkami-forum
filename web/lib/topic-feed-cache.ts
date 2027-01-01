import type { TopicListRouteData } from "@/app/route-helpers/loaders"
import type { Topic } from "@/lib/api/types"

type Ticket = { owner: string; epoch: number }
type PageState = { items: Topic[]; cursor: string; hasMore: boolean }
type FeedData = TopicListRouteData & { revision: number }
const FIRST_TTL = 15_000
const PAGE_TTL = 120_000
const MAX_ITEMS = 160
let owner: string | null = null
let epoch = 0
let revision = 0
type Flight = { controller:AbortController; users:number; result:Promise<FeedData> }
let flight: Flight | undefined
let first: { data: FeedData; at: number } | undefined
let pages: { head: string; state: PageState; at: number } | undefined

// Browser-tab memory only. Never share account-specific flags or rows via storage.
export function setTopicFeedScope(next: string | null) {
  if (owner === next) return
  owner = next
  invalidateTopicFeed()
}

export function invalidateTopicFeed() {
  epoch++
  flight = undefined
  first = undefined
  pages = undefined
}

export function topicFeedTicket(expected?: string): Ticket | undefined {
  return owner && (expected === undefined || owner === expected) ? { owner, epoch } : undefined
}

function valid(ticket?: Ticket) {
  return !!ticket && ticket.owner === owner && ticket.epoch === epoch
}

// A navigation may be superseded while another loader still needs the same
// feed. Each caller can cancel independently. Only the last one aborts HTTP.
export async function loadCachedTopicFeed(load:(signal:AbortSignal)=>Promise<TopicListRouteData>, signal?:AbortSignal):Promise<FeedData> {
  const ticket=topicFeedTicket()
  if (signal?.aborted) throw signal.reason
  if (ticket && first && Date.now()-first.at<FIRST_TTL) return first.data
  if (!ticket) return {...await load(signal || new AbortController().signal),revision:++revision}
  if (!flight || flight.controller.signal.aborted) {
    const controller=new AbortController()
    const result=load(controller.signal).then(data=>{
      const value={...data,revision:++revision}
      if (valid(ticket) && !controller.signal.aborted) first={data:value,at:Date.now()}
      return value
    }).finally(()=>{
      if (flight?.controller===controller) flight=undefined
    })
    flight={controller,result,users:0}
  }
  const active=flight
  active.users++
  return new Promise<FeedData>((resolve,reject)=>{
    let released=false
    function release() {
      if (released) return
      released=true
      signal?.removeEventListener("abort",cancel)
      active.users--
      if (!active.users && signal?.aborted) active.controller.abort()
    }
    function cancel() { release(); reject(signal?.reason) }
    active.result.then(resolve,reject).finally(release)
    if (signal?.aborted) cancel()
    else signal?.addEventListener("abort",cancel,{once:true})
  })
}

function headKey(topics: TopicListRouteData["topics"]) {
  return JSON.stringify([topics.cursor || "", Boolean(topics.hasMore), topics.results.map(topic => String(topic.id))])
}

export function restoreTopicPages(ticket: Ticket | undefined, topics: TopicListRouteData["topics"]): PageState {
  const initial = { items: topics.results, cursor: topics.cursor || "", hasMore: topics.hasMore }
  if (!valid(ticket) || !pages || Date.now() - pages.at >= PAGE_TTL || pages.head !== headKey(topics)) return initial
  // Use the fresh first-page rows, retaining only the previously loaded tail.
  const ids = new Set(initial.items.map(topic => String(topic.id)))
  return { ...pages.state, items: [...initial.items, ...pages.state.items.filter(topic => !ids.has(String(topic.id)))] }
}

export function rememberTopicPages(ticket: Ticket | undefined, topics: TopicListRouteData["topics"], state: PageState) {
  if (!valid(ticket)) return
  if (state.items.length > MAX_ITEMS) { pages = undefined; return }
  const head = headKey(topics)
  const sameTail = !!pages && pages.head === head && pages.state.cursor === state.cursor && pages.state.items.length === state.items.length
  pages = { head, state, at: sameTail && pages ? pages.at : Date.now() }
}
