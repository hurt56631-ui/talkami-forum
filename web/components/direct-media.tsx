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
  const pending = React.useRef<Promise<string> | null>(null)
  const [image, setImage] = React.useState("")
  const [expired, setExpired] = React.useState(Date.now() >= expires)
  const [version, bump] = React.useReducer((x) => x + 1, 0)
  const load = React.useCallback(async () => {
    if (Date.now() >= expires) throw Error("expired")
    if (object.current) return object.current
    if (pending.current) return pending.current
    const token = cacheToken()
    const request = async () => {
      let blob = await cached<Blob>(owner, key)
      if (!blob) {
        const r = await fetch(url, {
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
        void persist(owner, peer, key, blob, expires, token)
      }
      if (!ref.current || token !== cacheToken() || Date.now() >= expires)
        throw Error("stale")
      return (object.current = URL.createObjectURL(blob))
    }
    pending.current = request()
    try {
      return await pending.current
    } finally {
      pending.current = null
    }
  }, [owner, peer, key, url, expires])
  React.useEffect(() => {
    function release() {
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
      clearTimeout(timer)
      window.removeEventListener("direct-cache-clear", release)
      URL.revokeObjectURL(object.current)
      object.current = ""
    }
  }, [expires])
  React.useEffect(() => {
    if (audio || expired || !ref.current) return
    let live = true
    const show = () =>
      void load()
        .then((v) => {
          if (live) setImage(v)
        })
        .catch(() => {})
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
  }, [audio, expired, load])
  if (expired)
    return <span className="text-xs opacity-70">{tr("附件已过期")}</span>
  return (
    <div ref={ref}>
      {audio ? (
        <VoiceBubble key={version} src={url} resolveSrc={load} />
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
