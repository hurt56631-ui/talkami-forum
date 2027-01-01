"use client"

import { memo, useEffect, useRef, useState } from "react"
import { createTopicLayout } from "./topic-layout"
import {
  CheckCircle2,
  CircleHelp,
  ImageIcon, Headphones,
  ListChecks,
  MessageCircle,
} from "lucide-react"
import { usePortal } from "@/components/layout/portal-nav"
import { usePortalText } from "@/lib/i18n/provider"
import Link from "@/components/common/link"

import { useTopicRead } from "@/lib/topic-read"
import { useAppConfig, useCurrentUser } from "@/components/app/app-provider"
import { UserAvatar } from "@/components/common/avatar"
import { TopicLikeButton } from "@/components/topic/topic-like-button"
import { TopicVoteCard } from "@/components/topic/topic-vote-card"
import type { Topic } from "@/lib/api/types"
import { prettyDate } from "@/lib/format"
import type { TFunction } from "@/lib/i18n"

type TopicListVariant = "default" | "compact"

function getTopicImageSizeClass(count: number) {
  if (count <= 1) {
    return "w-full max-w-[480px] aspect-[4/3]"
  }
  if (count === 2) {
    return "aspect-square w-[calc(50%_-_4px)] sm:w-[180px]"
  }
  return "aspect-square w-[calc(33.333%_-_6px)] sm:w-[120px]"
}

function formatCompactTopicCommentCount(commentCount?: number) {
  if (!commentCount || commentCount <= 0) {
    return "0"
  }
  return commentCount > 9999 ? "9999+" : String(commentCount)
}

function TopicContentMarks({ topic, t }: { topic: Topic; t: TFunction }) {
  const imageCount = topic.type === 1 ? topic.imageList?.length || 0 : 0
  const hasVote = Boolean(topic.vote)

  if (!imageCount && !hasVote) {
    return null
  }

  return (
    <>
      {imageCount ? (
        <span
          className="inline-flex min-h-[18px] shrink-0 items-center gap-1 rounded-sm bg-muted px-1.5 text-[11px] leading-[1.7] text-muted-foreground"
          title={t("component.topicList.hasImages")}
        >
          <ImageIcon className="h-3 w-3" />
          <span>
            {imageCount > 1
              ? t("component.topicList.imageMarkWithCount", {
                  count: imageCount,
                })
              : t("component.topicList.imageMark")}
          </span>
        </span>
      ) : null}
      {hasVote ? (
        <span
          className="inline-flex min-h-[18px] shrink-0 items-center gap-1 rounded-sm bg-muted px-1.5 text-[11px] leading-[1.7] text-muted-foreground"
          title={t("component.topicList.hasVote")}
        >
          <ListChecks className="h-3 w-3" />
          <span>{t("component.topicList.voteMark")}</span>
        </span>
      ) : null}
    </>
  )
}

const topicLayout=createTopicLayout()

function TopicPreview({src,priority}:{src:string;priority:boolean}) {
  const [failed,setFailed]=useState(false)
  if (failed) return <span className="grid h-full w-full place-items-center text-muted-foreground"><ImageIcon aria-hidden size={20}/></span>
  return <img src={src} alt="" decoding="async"
    loading={priority?"eager":"lazy"} fetchPriority={priority?"high":"low"}
    className="h-full w-full object-cover" onError={()=>setFailed(true)} />
}

export const TopicListItem = memo(function TopicListItem({
  topic,
  showSticky,
  t,
  variant,
  first=false,
}: {
  topic: Topic
  showSticky?: boolean
  t: TFunction
  variant?: TopicListVariant
  first?: boolean
}) {
  const config = useAppConfig()
  const portal=usePortal()
  const tr=usePortalText()
  const currentUser=useCurrentUser()
  const read=useTopicRead(String(currentUser?.id||'guest'),topic.id)
  const resolvedVariant: TopicListVariant =
    variant || (portal ? "default" : config?.topicListStyle === "compact" ? "compact" : "default")
  const row=useRef<HTMLLIElement>(null)
  useEffect(()=>{
    if (row.current && !topic.vote) return topicLayout.watch(row.current)
  },[topic,resolvedVariant])
  const displayName =
    topic.user.nickname || topic.user.username || topic.user.id
  const topicHref = `/topic/${topic.id}`
  const imageSizeClass = getTopicImageSizeClass(Math.min(3,topic.imageList?.length || 0))

  if (resolvedVariant === "compact") {
    const compactTitle =
      topic.type === 1
        ? topic.content || topic.summary || topic.title || "-"
        : topic.title || topic.summary || "-"
    const replyTime =
      topic.updateTime && topic.updateTime !== topic.createTime
        ? prettyDate(topic.updateTime, t)
        : ""

    return (
      <li ref={row} className="px-3 py-3 sm:px-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              user={topic.user}
              size={34}
              lazy={!first}
              target={portal ? "_self" : undefined}
              className="shrink-0 rounded-full bg-muted text-sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5 leading-5">
                {showSticky && topic.sticky ? (
                  <span className="inline-flex shrink-0 items-center rounded-sm bg-orange-100 px-1.5 py-0.5 text-[11px] leading-[1.7] text-orange-700">
                    {t("component.topicList.sticky")}
                  </span>
                ) : null}
                {topic.lessonAudioUrl && <span title={tr("含音频")} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"><Headphones size={13}/>{tr("音频")}</span>}
              {topic.type === 2 ? (
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full px-1.5 py-0.5 text-[11px] leading-[1.7] font-medium ring-1 ${
                      topic.qaStatus === "solved"
                        ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                        : "bg-amber-50 text-amber-700 ring-amber-200"
                    }`}
                  >
                    {topic.qaStatus === "solved" ? (
                      <CheckCircle2 className="mr-1 h-3 w-3" />
                    ) : (
                      <CircleHelp className="mr-1 h-3 w-3" />
                    )}
                    {topic.qaStatus === "solved"
                      ? t("component.topicList.qaSolved")
                      : t("component.topicList.qaUnsolved")}
                  </span>
                ) : null}
                <TopicContentMarks topic={topic} t={t} />
                <Link
                  href={topicHref}
                  rel="noopener noreferrer"
                  className={`line-clamp-1 min-w-0 text-sm font-medium leading-[1.8] [overflow-wrap:anywhere] ${read?"text-muted-foreground":"text-foreground"} hover:text-primary`}
                >
                  {compactTitle}
                </Link>
              </div>
              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-[1.8] text-muted-foreground">
                {topic.category ? (
                  <>
                    <Link
                      href={`/topics/category/${topic.category.id}`}
                      rel="noopener noreferrer"
                      className="inline-flex max-w-32 shrink-0 items-center truncate rounded-sm bg-muted px-1.5 py-0.5 text-[11px] leading-[1.7] text-muted-foreground hover:text-foreground"
                    >
                      <span className="truncate">{topic.category.name}</span>
                    </Link>
                    <span className="text-border">•</span>
                  </>
                ) : null}
                <Link
                  href={`/user/${topic.user.id}`}
                  className="max-w-28 truncate hover:text-foreground"
                >
                  {displayName}
                </Link>
                <span className="text-border">•</span>
                <span>{prettyDate(topic.createTime, t)}</span>
                {replyTime ? (
                  <>
                    <span className="text-border">•</span>
                    <span>
                      {t("component.topicList.lastReply", { time: replyTime })}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
          <span
            className="inline-flex h-7 min-w-9 items-center justify-center rounded-full bg-muted px-2 text-sm leading-none font-medium text-muted-foreground"
            aria-label={tr("评论数")}
          >
            <MessageCircle size={14} className="mr-1"/>{formatCompactTopicCommentCount(topic.commentCount)}
          </span>
        </div>
      </li>
    )
  }

  return (
    <li ref={row} className="px-3 py-3 sm:px-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <UserAvatar user={topic.user} size={42} lazy={!first} target={portal ? "_self" : undefined} className="shrink-0 rounded-full" />
          <div className="flex min-w-0 flex-col items-start gap-0.5 text-xs md:text-sm">
            <Link
              href={`/user/${topic.user.id}`}
              className="max-w-32 truncate text-sm font-medium leading-[1.8] text-foreground hover:underline"
            >
              {displayName}
            </Link>
            <span className="truncate text-muted-foreground">
              {prettyDate(topic.createTime, t)}
            </span>
          </div>
        </div>
        {showSticky && topic.sticky ? (
          <span className="inline-flex items-center rounded-sm bg-orange-100 px-1.5 py-0.5 text-[11px] text-orange-700">
            {t("component.topicList.sticky")}
          </span>
        ) : null}
      </div>

      <div className="mt-2 space-y-2">
        {topic.type !== 1 ? (
          <>
            <Link
              href={topicHref}
              rel="noopener noreferrer"
              className={`block text-[15px] leading-[1.8] font-semibold [overflow-wrap:anywhere] ${read?"text-muted-foreground":"text-foreground"} sm:text-base`}
            >
              {topic.lessonAudioUrl && <span title={tr("含音频")} className="inline-flex shrink-0 items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-xs text-muted-foreground"><Headphones size={13}/>{tr("音频")}</span>}
              {topic.type === 2 ? (
                <span
                  className={`relative -top-px mr-1 inline-flex min-h-5 items-center align-middle whitespace-nowrap rounded-md px-2 text-[11px] leading-[1.7] font-medium ring-1 ${
                    topic.qaStatus === "solved"
                      ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      : "bg-amber-50 text-amber-700 ring-amber-200"
                  }`}
                >
                  {topic.qaStatus === "solved" ? (
                    <CheckCircle2 className="mr-1 h-3 w-3" />
                  ) : (
                    <CircleHelp className="mr-1 h-3 w-3" />
                  )}
                  {topic.qaStatus === "solved"
                    ? t("component.topicList.qaSolved")
                    : t("component.topicList.qaUnsolved")}
                </span>
              ) : null}
              {topic.type === 2 && topic.bountyScore ? (
                <span className="relative -top-px mr-1 inline-flex min-h-5 items-center align-middle whitespace-nowrap rounded-md bg-amber-100 px-2 text-[11px] leading-[1.7] font-medium text-amber-800 ring-1 ring-amber-200">
                  {t("pages.topic.detail.bountyLabel", {
                    score: topic.bountyScore,
                  })}
                </span>
              ) : null}
              {topic.title}
            </Link>
            {topic.summary ? (
              <Link
                href={topicHref}
                rel="noopener noreferrer"
                className="line-clamp-3 text-[15px] leading-[1.8] [overflow-wrap:anywhere] text-muted-foreground hover:text-foreground/80 sm:text-sm sm:leading-[1.8]"
              >
                {topic.summary}
              </Link>
            ) : null}
          </>
        ) : (
          <>
            {topic.content ? (
              <Link
                href={topicHref}
                rel="noopener noreferrer"
                className={`line-clamp-3 text-[15px] leading-[1.8] [overflow-wrap:anywhere] whitespace-pre-line ${read?"text-muted-foreground":"text-foreground"} sm:text-sm sm:leading-[1.8]`}
              >
                {topic.content}
              </Link>
            ) : null}
          </>
        )}
            {topic.imageList?.length ? (
              <ul className="mt-1 flex flex-wrap gap-2">
                {topic.imageList.slice(0, 3).map((image, index) => (
                  <li
                    key={`${image.preview || image.url || "image"}-${index}`}
                    className={imageSizeClass}
                  >
                    <Link
                      href={topicHref}
                      aria-label={topic.title || topic.summary || t("component.topicList.hasImages")}
                      rel="noopener noreferrer"
                      className="block h-full w-full overflow-hidden rounded-sm bg-muted"
                    >
                      <TopicPreview src={image.preview || image.url || ""} priority={first && index===0}/>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
      </div>

      {topic.vote ? (
        <TopicVoteCard className="mt-2 mb-2" vote={topic.vote} />
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {topic.category ? (
            <Link
              href={`/topics/category/${topic.category.id}`}
              rel="noopener noreferrer"
              className="inline-flex max-w-full items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {topic.category.logo ? (
                <img
                  src={topic.category.logo}
                  alt=""
                  className="h-4 w-4 rounded-full object-cover" loading="lazy" decoding="async"
                />
              ) : null}
              <span className="truncate">{topic.category.name}</span>
            </Link>
          ) : null}
        </div>
        <div className="ml-auto flex items-center gap-4 text-xs text-muted-foreground">
          <TopicLikeButton
            topicId={topic.id}
            initialLiked={topic.liked}
            initialLikeCount={topic.likeCount}
          />
          <Link
            href={topicHref}
            className="inline-flex min-h-8 items-center gap-1.5 transition-colors hover:text-primary"
          >
            <MessageCircle className="h-4 w-4" />
            <span className="min-w-[1ch] text-sm leading-none">
              {topic.commentCount || 0}
            </span>
          </Link>
        </div>
      </div>
    </li>
  )
})
