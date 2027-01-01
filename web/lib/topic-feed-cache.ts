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
  first = undefined
  pages = undefined
}

export function topicFeedTicket(expected?: string): Ticket | undefined {
  return owner && (expected === undefined || owner === expected) ? { owner, epoch } : undefined
}

function valid(ticket?: Ticket) {
  return !!ticket && ticket.owner === owner && ticket.epoch === epoch
}

export async function loadCachedTopicFeed(load: () => Promise<TopicListRouteData>, signal?: AbortSignal): Promise<FeedData> {
  const ticket = topicFeedTicket()
  if (ticket && first && Date.now() - first.at < FIRST_TTL && !signal?.aborted) return first.data
  const data = { ...await load(), revision: ++revision }
  if (valid(ticket) && !signal?.aborted) first = { data, at: Date.now() }
  return data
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
