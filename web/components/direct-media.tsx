import * as React from "react"
import { cached, cacheToken, mediaAge, persist } from "@/lib/direct-cache"
import { VoiceBubble } from "@/components/topic/lesson-audio"
import { usePortalText } from "@/lib/i18n/provider"

export function DirectMedia({
  owner,
  peer,
  id,
  time,
  mime,
}: {
  owner: string
  peer: string
  id: number
  time: number
  mime: string
}) {
  const tr = usePortalText()
  const audio = mime.startsWith("audio/")
  const expires = time + mediaAge
  const key = "media:" + id
  const url =
    "/api/direct/media/" + id + "?account=" + encodeURIComponent(owner)
  const ref = React.useRef<HTMLDivElement>(null)
  const object = React.useRef("")
  const controller = React.useRef<AbortController | null>(null)
  const [retry, setRetry] = React.useState(false)
  const pending = React.useRef<Promise<string> | null>(null)
  const [image, setImage] = React.useState("")
  const [expired, setExpired] = React.useState(Date.now() >= expires)
  const [version, bump] = React.useReducer((x) => x + 1, 0)
  const load = React.useCallback(async () => {
    if (Date.now() >= expires) throw Error("expired")
    if (object.current) return object.current
    if (pending.current) return pending.current
    const token = cacheToken()
    const ctrl = new AbortController()
    controller.current = ctrl
    const check = () => {
      if (
        ctrl.signal.aborted ||
        !ref.current ||
        token !== cacheToken() ||
        Date.now() >= expires
      )
        throw Error("stale")
    }
    const timeout = setTimeout(() => ctrl.abort(), 25000)
    const request = async () => {
      let blob = await cached<Blob>(owner, key)
      check()
      if (!blob) {
        const r = await fetch(url, {
          signal: ctrl.signal,
          cache: "no-store",
          headers: { "X-Direct-Account": owner },
        })
        if (!r.ok) throw Error("media")
        blob = await r.blob()
        if (
          !/^(audio\/|image\/(jpeg|png|webp|gif|avif)$|video\/webm)/i.test(
            blob.type
          )
        )
          throw Error("mime")
        check()
        void persist(owner, peer, key, blob, expires, token)
      }
      check()
      return (object.current = URL.createObjectURL(blob))
    }
    pending.current = request()
    try {
      return await pending.current
    } finally {
      clearTimeout(timeout)
      if (controller.current === ctrl) {
        pending.current = null
        controller.current = null
      }
    }
  }, [owner, peer, key, url, expires])
  React.useEffect(() => {
    function cancel() {
      controller.current?.abort()
      controller.current = null
      pending.current = null
    }
    function release() {
      cancel()
      if (!audio) setRetry(true)
      URL.revokeObjectURL(object.current)
      object.current = ""
      setImage("")
      bump()
    }
    const timer = setTimeout(
      () => {
        setExpired(true)
        release()
      },
      Math.max(0, expires - Date.now())
    )
    window.addEventListener("direct-cache-clear", release)
    return () => {
      cancel()
      clearTimeout(timer)
      window.removeEventListener("direct-cache-clear", release)
      URL.revokeObjectURL(object.current)
      object.current = ""
    }
  }, [expires, audio])
  React.useEffect(() => {
    if (audio || expired || retry || !ref.current) return
    let live = true
    const show = () =>
      void load()
        .then((v) => {
          if (live) setImage(v)
        })
        .catch(() => {
          if (live) setRetry(true)
        })
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver((items) => {
            if (items.some((i) => i.isIntersecting)) {
              observer?.disconnect()
              show()
            }
          })
    if (observer) observer.observe(ref.current)
    else show()
    return () => {
      live = false
      observer?.disconnect()
    }
  }, [audio, expired, load, retry])
  if (expired)
    return <span className="text-xs opacity-70">{tr("附件已过期")}</span>
  return (
    <div ref={ref}>
      {audio ? (
        <VoiceBubble key={version} src={url} resolveSrc={load} />
      ) : retry ? (
        <button
          className="rounded-xl p-3 text-sm"
          onClick={() => setRetry(false)}
        >
          {tr("重新加载图片")}
        </button>
      ) : (
        <a href={image || undefined} target="_blank" rel="noreferrer">
          <img
            src={image || undefined}
            alt={tr("私信图片")}
            className="h-44 w-52 max-w-full rounded-xl object-contain"
          />
        </a>
      )}
    </div>
  )
}
