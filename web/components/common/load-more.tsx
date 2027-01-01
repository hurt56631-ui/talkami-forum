"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import type { PageData } from "@/lib/api/types"

type LoadMoreLabels = {
  loadMore: string
  noMore: string
  loading?: string
  error?: string
}

type LoadMoreRequest = {
  cursor: string
  force: boolean
  signal: AbortSignal
}

type PageState<T> = { items: T[]; cursor: string; hasMore: boolean }

export function LoadMore<T>({
  initialItems = [],
  initialCursor,
  initialHasMore,
  initialLoad = false,
  resetKey,
  labels,
  loadPage,
  renderItems,
  renderEmpty,
  alwaysShowButton = false,
  autoLoadOnScroll = false,
  itemKey,
  onPageStateChange,
}: {
  initialItems?: T[] | null
  initialCursor?: string
  initialHasMore: boolean
  initialLoad?: boolean
  resetKey?: string
  labels: LoadMoreLabels
  loadPage: (request: LoadMoreRequest) => Promise<PageData<T>>
  renderItems: (items: T[]) => React.ReactNode
  renderEmpty?: () => React.ReactNode
  alwaysShowButton?: boolean
  autoLoadOnScroll?: boolean
  itemKey?: (item: T) => string | number
  onPageStateChange?: (state: PageState<T>) => void
}) {
  const safeInitialItems = Array.isArray(initialItems) ? initialItems : []
  const contentKey = React.useMemo(
    () =>
      resetKey ||
      JSON.stringify({
        initialCursor: initialCursor || "",
        initialHasMore,
        initialLoad,
        initialItemsLength: safeInitialItems.length,
      }),
    [
      initialCursor,
      initialHasMore,
      initialLoad,
      resetKey,
      safeInitialItems.length,
    ]
  )

  return (
    <LoadMoreContent
      key={contentKey}
      initialItems={safeInitialItems}
      initialCursor={initialCursor}
      initialHasMore={initialHasMore}
      initialLoad={initialLoad}
      labels={labels}
      loadPage={loadPage}
      renderItems={renderItems}
      renderEmpty={renderEmpty}
      alwaysShowButton={alwaysShowButton}
      autoLoadOnScroll={autoLoadOnScroll}
      itemKey={itemKey}
      onPageStateChange={onPageStateChange}
    />
  )
}

function LoadMoreContent<T>({
  initialItems,
  initialCursor,
  initialHasMore,
  initialLoad,
  labels,
  loadPage,
  renderItems,
  renderEmpty,
  alwaysShowButton,
  autoLoadOnScroll,
  itemKey,
  onPageStateChange,
}: {
  initialItems: T[]
  initialCursor?: string
  initialHasMore: boolean
  initialLoad: boolean
  labels: LoadMoreLabels
  loadPage: (request: LoadMoreRequest) => Promise<PageData<T>>
  renderItems: (items: T[]) => React.ReactNode
  renderEmpty?: () => React.ReactNode
  alwaysShowButton: boolean
  autoLoadOnScroll: boolean
  itemKey?: (item: T) => string | number
  onPageStateChange?: (state: PageState<T>) => void
}) {
  const [cursor, setCursor] = React.useState(initialCursor || "")
  const [hasMore, setHasMore] = React.useState(
    initialHasMore || (initialLoad && initialItems.length === 0)
  )
  const [items, setItems] = React.useState<T[]>(initialItems)
  const [loaded, setLoaded] = React.useState(
    !initialLoad || initialItems.length > 0
  )
  const [loading, setLoading] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const usedCursors = React.useRef(new Set<string>())
  const inFlightRef = React.useRef(false)
  const controllerRef = React.useRef<AbortController | null>(null)
  const stateCallback = React.useRef(onPageStateChange)
  stateCallback.current = onPageStateChange
  const keyRef = React.useRef(itemKey)
  keyRef.current = itemKey
  React.useEffect(() => {
    stateCallback.current?.({ items, cursor, hasMore })
  }, [items, cursor, hasMore])
  const mountedRef = React.useRef(true)
  const loadPageRef = React.useRef(loadPage)
  const sentinelRef = React.useRef<HTMLDivElement | null>(null)

  React.useEffect(() => {
    loadPageRef.current = loadPage
  }, [loadPage])

  React.useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      controllerRef.current?.abort()
      controllerRef.current = null
      inFlightRef.current = false
    }
  }, [])

  const loadMore = React.useCallback(
    async (force = false) => {
      if (inFlightRef.current || (!force && !hasMore)) {
        return
      }

      inFlightRef.current = true
      const ctrl = new AbortController()
      controllerRef.current = ctrl
      // Keep the last successful cursor available for a manual retry.
      const deadline = autoLoadOnScroll ? window.setTimeout(() => ctrl.abort(), 20000) : undefined
      setLoading(true)
      setError(null)
      try {
        const data = await loadPageRef.current({
          cursor: force ? "" : cursor,
          force,
          signal: ctrl.signal,
        })
        if (!mountedRef.current || controllerRef.current !== ctrl) return
        if (ctrl.signal.aborted) throw Error("Timeout")
        const nextCursor = data.cursor || ""
        if (autoLoadOnScroll && data.hasMore && (!nextCursor || (!force && (nextCursor===cursor || usedCursors.current.has(nextCursor))))) {
          throw Error(labels.error || "Invalid pagination cursor")
        }
        if (force) usedCursors.current.clear()
        else if (autoLoadOnScroll && cursor) usedCursors.current.add(cursor)
        setItems((current) => {
          const rows = force ? data.results || [] : [...current, ...(data.results || [])]
          const key = keyRef.current
          return key ? [...new Map(rows.map(item => [key(item), item])).values()] : rows
        })
        setCursor(nextCursor)
        setHasMore(Boolean(data.hasMore && nextCursor && (force || nextCursor !== cursor)))
        setLoaded(true)
      } catch (err) {
        if (mountedRef.current && controllerRef.current === ctrl) {
          setError(labels.error || (err instanceof Error ? err.message : "Couldn't load more items. Try again."))
        }
      } finally {
        window.clearTimeout(deadline)
        if (controllerRef.current === ctrl) {
          controllerRef.current = null
          inFlightRef.current = false
          if (mountedRef.current) setLoading(false)
        }
      }
    },
    [autoLoadOnScroll, cursor, hasMore, labels.error]
  )

  React.useEffect(() => {
    if (
      !initialLoad ||
      initialItems.length > 0 ||
      loaded ||
      error ||
      loading ||
      inFlightRef.current
    ) {
      return
    }

    const timer = window.setTimeout(() => {
      void loadMore(true)
    }, 0)

    return () => window.clearTimeout(timer)
  }, [initialItems.length, initialLoad, loadMore, loaded, loading, error])

  React.useEffect(() => {
    if (!autoLoadOnScroll || !hasMore || loading) {
      return
    }
    if (error || !loaded) return
    const sentinel = sentinelRef.current
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return
    }

    let active = true
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0]
        if (active && entry?.isIntersecting && !document.hidden) {
          void loadMore()
        }
      },
      { rootMargin: "160px 0px" }
    )
    observer.observe(sentinel)

    const resume = () => {
      if (!document.hidden) { observer.unobserve(sentinel); observer.observe(sentinel) }
    }
    document.addEventListener("visibilitychange",resume)
    return () => {
      active = false
      observer.disconnect()
      document.removeEventListener("visibilitychange",resume)
    }
  }, [autoLoadOnScroll, hasMore, loadMore, loaded, loading, error])

  async function onLoadMore() {
    if (inFlightRef.current || !hasMore) {
      return
    }
    await loadMore(!loaded && initialLoad)
  }

  const rendered = React.useMemo(() => items.length ? renderItems(items) : null, [items,renderItems])
  const showButton = alwaysShowButton || items.length > 0 || hasMore || loading

  return (
    <>
      {items.length
        ? rendered
        : loaded && !loading && !error
          ? renderEmpty?.()
          : null}
      {showButton ? (
        <LoadMoreButton
          loading={loading}
          hasMore={hasMore}
          loadingLabel={labels.loading}
          labels={labels}
          onClick={onLoadMore}
        />
      ) : null}
      {autoLoadOnScroll ? (
        <div ref={sentinelRef} aria-hidden="true" className="h-px" />
      ) : null}
      {error ? (
        <p className="-mt-4 pb-5 text-center text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </>
  )
}

export function LoadMoreButton({
  loading,
  hasMore,
  loadingLabel,
  labels,
  onClick,
}: {
  loading: boolean
  hasMore: boolean
  loadingLabel?: string
  labels: LoadMoreLabels
  onClick: () => void
}) {
  return (
    <div className="p-5 text-center">
      <Button
        type="button"
        variant="link"
        disabled={loading || !hasMore}
        onClick={onClick}
        className="w-[150px]"
      >
        {loading
          ? loadingLabel || labels.loading || labels.loadMore
          : hasMore
            ? labels.loadMore
            : labels.noMore}
      </Button>
    </div>
  )
}
