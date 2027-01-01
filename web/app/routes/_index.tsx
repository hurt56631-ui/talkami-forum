import { useLoaderData } from "react-router"
import * as React from "react"
import { useCurrentUser, useAuthChecked } from "@/components/app/app-provider"
import { topicFeedTicket, restoreTopicPages, rememberTopicPages } from "@/lib/topic-feed-cache"

import { EmptyState } from "@/components/common/empty-state"
import { LoadMore } from "@/components/common/load-more"
import { HomeAside } from "@/components/layout/home-aside"
import { MainShell } from "@/components/layout/main-shell"
import { TopicFeedTabs } from "@/components/topic/topic-feed-tabs"
import { TopicListItem } from "@/components/topic/topic-list-item"
import { TopicsNavContent } from "@/components/topic/topics-nav-content"
import { apiFetch } from "@/lib/api/client"
import type { PageData, Topic } from "@/lib/api/types"
import { useI18n } from "@/lib/i18n/provider"
import { rootDataFromMatches, siteHomeMeta } from "@/lib/seo"
import { useDocumentTitle } from "@/lib/use-document-title"

import {
  type TopicListRouteData,
} from "../route-helpers/loaders"

export function loader() { return null }


export function meta({
  matches,
}: {
  matches: Array<{ data?: unknown; loaderData?: unknown }>
}) {
  return siteHomeMeta(rootDataFromMatches(matches)?.config)
}

export function TopicListRoute({ title }: { title?: string }) {
  const { topics, categories, revision } = useLoaderData() as TopicListRouteData & { revision?: number }
  const user = useCurrentUser()
  const authChecked = useAuthChecked()
  const owner = authChecked && user ? String(user.id) : ""
  const ticket = React.useMemo(() => owner ? topicFeedTicket(owner) : undefined, [owner, topics])
  const initial = React.useMemo(() => restoreTopicPages(ticket, topics), [ticket, topics])
  const { t } = useI18n()
  useDocumentTitle(title)

  return (
    <MainShell aside={<HomeAside />}>
      <div className="topics-wrapper">
        <TopicsNavContent initialCategories={categories} currentCategoryId={0} />
        <div className="topics-main">
          <div className="rounded-lg bg-background">
            <TopicFeedTabs currentCategoryId={0} />
            <LoadMore<Topic>
              initialItems={initial.items}
              initialCursor={initial.cursor}
              initialHasMore={initial.hasMore}
              initialLoad={false}
              autoLoadOnScroll
              resetKey={"/api/topic/topics:" + owner + ":" + (revision || 0)}
              itemKey={topic => topic.id}
              onPageStateChange={state => rememberTopicPages(ticket, topics, state)}
              labels={{
                loadMore: t("common.loadMore.loadMore"),
                noMore: t("common.loadMore.noMore"),
                loading: t("common.loadMore.loading"),
                error: t("common.loadMore.error"),
              }}
              loadPage={({ cursor, signal }) =>
                apiFetch<PageData<Topic>>("/api/topic/topics", {
                  params: { cursor }, signal,
                })
              }
              renderItems={(items) => (
                <ul className="divide-y divide-border">
                  {items.map((topic,index) => (
                    <TopicListItem
                      key={topic.id}
                      topic={topic} first={index===0}
                      showSticky
                      t={t}
                    />
                  ))}
                </ul>
              )}
              renderEmpty={() => <EmptyState title={t("common.noData")} />}
            />
          </div>
        </div>
      </div>
    </MainShell>
  )
}

export default function IndexRoute() {
  return null
}
