"use client"

import Link from "@/components/common/link"

import { useI18n } from "@/lib/i18n/provider"
import { cn } from "@/lib/utils"

const feedTabs = [
  {
    id: 0,
    labelKey: "pages.topics.feedLatest",
    href: "/topics/category/newest",
  },
  {
    id: -1,
    labelKey: "pages.topics.feedRecommend",
    href: "/topics/category/recommend",
  },
  {
    id: -2,
    labelKey: "pages.topics.feedFollowing",
    href: "/topics/category/feed",
  },
]

export function TopicFeedTabs({
  currentCategoryId,
}: {
  currentCategoryId: number
}) {
  const { t } = useI18n()
  const currentTab =
    feedTabs.find((item) => item.id === currentCategoryId) || feedTabs[0]

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
      <div className="text-base font-bold">{t(currentTab.labelKey)}</div>
      <div className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
        {feedTabs.map((item) => {
          const selected = currentCategoryId === item.id
          return (
            <Link
              key={item.id}
              href={item.href}
              className={cn(
                "inline-flex min-h-8 items-center rounded-md px-2 text-sm font-medium leading-[1.8] sm:px-3 transition-colors",
                selected
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
              aria-current={selected ? "page" : undefined}
            >
              {t(item.labelKey)}
            </Link>
          )
        })}
      </div>
    </div>
  )
}
