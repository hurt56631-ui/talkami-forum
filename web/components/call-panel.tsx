import * as React from "react"
import { createPortal } from "react-dom"
import { PhoneOff, Video, Mic, MicOff, VideoOff } from "lucide-react"
import { directRequest } from "./direct-api"
import { useI18n } from "@/lib/i18n/provider"

type Phase =
  | "choose"
  | "incoming"
  | "dialing"
  | "connecting"
  | "live"
  | "failed"
  | "permission"
  | "ended"
  | "busy"
  | "offline"
  | "timeout"
type Session = {
  id: string
  peer: string
  name: string
  video: boolean
  phase: Phase
  caller: boolean
  local?: MediaStream
  remote?: MediaStream
  pc?: RTCPeerConnection
  timer?: number
  muted?: boolean
  hidden?: boolean
}
const labels: Record<Phase, string[]> = {
  choose: ["选择通话方式", "ခေါ်ဆိုပုံ ရွေးပါ"],
  incoming: ["来电", "ဖုန်းဝင်လာပါတယ်"],
  dialing: ["等待接听…", "ဖြေကြားဖို့ စောင့်နေပါတယ်…"],
  connecting: ["正在直连…", "ချိတ်ဆက်နေပါတယ်…"],
  live: ["已接通", "ချိတ်ဆက်ပြီးပါပြီ"],
  failed: [
    "无法直连，请换个网络再试",
    "ချိတ်မရပါ။ ကွန်ရက်ပြောင်းပြီး ထပ်စမ်းပါ",
  ],
  permission: [
    "无法访问麦克风或摄像头，请检查权限",
    "မိုက် သို့မဟုတ် ကင်မရာ သုံးခွင့် စစ်ပါ",
  ],
  ended: ["通话已结束", "ဖုန်းချပြီးပါပြီ"],
  busy: ["对方忙线中", "တစ်ဖက်က ဖုန်းမအားပါ"],
  offline: ["对方离线或暂时无法通话", "ယခု ဖုန်းခေါ်လို့ မရသေးပါ"],
  timeout: ["无人接听", "ဖုန်းမကိုင်ပါ"],
}
function Stream({ stream, self }: { stream: MediaStream; self?: boolean }) {
  const ref = React.useRef<HTMLVideoElement>(null)
  React.useEffect(() => {
    const el = ref.current!
    el.srcObject = stream
    return () => {
      el.srcObject = null
    }
  }, [stream])
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={self}
      controls={!self}
      className={
        self
          ? "absolute top-3 right-3 w-24 rounded-xl"
          : "max-h-[50dvh] w-full rounded-xl"
      }
    />
  )
}
export function CallPanel({ owner }: { owner: string }) {
  const my = useI18n().locale === "my-MM"
  const t = (a: string, b: string) => (my ? b : a)
  const [session, show] = React.useState<Session>()
  const actions = React.useRef<{
    start: (video: boolean) => void
    close: () => void
    toggle: (camera: boolean) => void
  } | null>(null)
  React.useEffect(() => {
    let active: Session | undefined
    function paint(s: Session) {
      if (active === s) show({ ...s })
    }
    async function send(s: Session, kind: string, sdp = "") {
      await directRequest(
        owner,
        "/api/direct/call?peer=" + encodeURIComponent(s.peer),
        {
          method: "POST",
          headers: { "X-Direct": "1" },
          body: { id: s.id, kind, video: s.video, sdp },
          keepalive: kind === "end",
        }
      )
    }
    function finish(s: Session, phase?: Phase, notify = true) {
      if (active !== s) return
      active = undefined
      clearTimeout(s.timer)
      s.pc?.close()
      s.local?.getTracks().forEach((track) => track.stop())
      if (notify && s.phase !== "choose") void send(s, "end").catch(() => {})
      show(
        phase
          ? { ...s, phase, local: undefined, remote: undefined, pc: undefined }
          : undefined
      )
    }
    function wait(s: Session) {
      clearTimeout(s.timer)
      s.timer = window.setTimeout(
        () => finish(s, s.phase === "connecting" ? "failed" : "timeout"),
        30000
      )
    }
    async function prepare(s: Session) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: s.video
            ? {
                facingMode: "user",
                width: { ideal: 640 },
                height: { ideal: 480 },
                frameRate: { ideal: 20 },
              }
            : false,
        })
        if (active !== s) {
          stream.getTracks().forEach((track) => track.stop())
          return false
        }
        s.local = stream
        paint(s)
        return true
      } catch {
        finish(s, "permission", !s.caller)
        return false
      }
    }
    async function negotiate(s: Session, offer?: string) {
      const pc = (s.pc = new RTCPeerConnection({
        iceServers: [
          {
            urls: [
              "stun:stun.cloudflare.com:3478",
              "stun:stun.l.google.com:19302",
            ],
          },
        ],
      }))
      for (const track of s.local!.getTracks()) pc.addTrack(track, s.local!)
      pc.ontrack = (e) => {
        s.remote = e.streams[0]
        paint(s)
      }
      pc.onconnectionstatechange = () => {
        if (active !== s) return
        if (pc.connectionState === "connected") {
          clearTimeout(s.timer)
          s.phase = "live"
          paint(s)
        }
        if (pc.connectionState === "failed") finish(s, "failed")
        if (pc.connectionState === "disconnected") {
          clearTimeout(s.timer)
          s.timer = window.setTimeout(() => finish(s, "failed"), 10000)
        }
      }
      if (offer) await pc.setRemoteDescription({ type: "offer", sdp: offer })
      await pc.setLocalDescription(
        offer ? await pc.createAnswer() : await pc.createOffer()
      )
      // Batch candidates into a single authenticated signal.
      if (pc.iceGatheringState !== "complete")
        await new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(timer)
            pc.onicegatheringstatechange = null
            resolve()
          }
          const timer = setTimeout(done, 4000)
          pc.onicegatheringstatechange = () => {
            if (pc.iceGatheringState === "complete") done()
          }
        })
      if (active === s)
        await send(s, offer ? "answer" : "offer", pc.localDescription!.sdp)
    }
    async function start(video: boolean) {
      const s = active
      if (!s || !["choose", "incoming"].includes(s.phase)) return
      s.video = video
      s.phase = s.caller ? "dialing" : "connecting"
      paint(s)
      wait(s)
      if (!(await prepare(s))) return
      try {
        await send(s, s.caller ? "invite" : "accept")
      } catch {
        finish(s, "offline", false)
      }
    }
    function dial(e: Event) {
      const d = (e as CustomEvent).detail
      if (active || d.owner !== owner) return
      active = {
        id: Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) =>
          x.toString(16).padStart(2, "0")
        ).join(""),
        peer: d.peer,
        name: d.name,
        caller: true,
        phase: "choose",
        video: false,
      }
      paint(active)
    }
    async function signal(e: Event) {
      const { account, raw } = (e as CustomEvent).detail
      if (account !== owner) return
      const p = JSON.parse(raw)
      if (p.kind === "invite") {
        const next: Session = {
          peer: p.from,
          name: p.name,
          id: p.id,
          caller: false,
          phase: "incoming",
          video: p.video,
        }
        if (active) {
          if (active.id !== p.id) void send(next, "busy").catch(() => {})
          return
        }
        active = next
        paint(next)
        wait(next)
        return
      }
      const s = active
      if (!s || s.id !== p.id || s.peer !== p.from || p.video !== s.video)
        return
      try {
        if (p.kind === "end" || p.kind === "busy") {
          finish(s, p.kind === "busy" ? "busy" : "ended", false)
          return
        }
        if (
          p.kind === "accept" &&
          s.caller &&
          s.phase === "dialing" &&
          s.local
        ) {
          s.phase = "connecting"
          paint(s)
          wait(s)
          await negotiate(s)
        }
        if (
          p.kind === "offer" &&
          !s.caller &&
          s.phase === "connecting" &&
          s.local &&
          !s.pc
        )
          await negotiate(s, p.sdp)
        if (
          p.kind === "answer" &&
          s.caller &&
          s.pc?.signalingState === "have-local-offer"
        )
          await s.pc.setRemoteDescription({ type: "answer", sdp: p.sdp })
      } catch {
        finish(s, "failed")
      }
    }
    function close() {
      if (active) finish(active)
      else show(undefined)
    }
    actions.current = {
      start,
      close,
      toggle(camera) {
        const s = active
        if (!s?.local) return
        const track = camera
          ? s.local.getVideoTracks()[0]
          : s.local.getAudioTracks()[0]
        if (!track) return
        track.enabled = !track.enabled
        if (camera) s.hidden = !track.enabled
        else s.muted = !track.enabled
        paint(s)
      },
    }
    window.addEventListener("rtc-dial", dial)
    window.addEventListener("rtc-signal", signal)
    window.addEventListener("pagehide", close)
    return () => {
      window.removeEventListener("rtc-dial", dial)
      window.removeEventListener("rtc-signal", signal)
      window.removeEventListener("pagehide", close)
      close()
    }
  }, [owner])
  const s = session
  if (!s) return null
  const voice = t("语音通话", "အသံခေါ်ဆိုမှု"),
    video = t("视频通话", "ဗီဒီယိုခေါ်ဆိုမှု")
  const choosing = s.phase === "choose",
    incoming = s.phase === "incoming"
  const button = "grid size-14 place-items-center rounded-full bg-white/15"
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={s.name}
      className="fixed inset-0 z-[9999] grid place-items-center overflow-auto bg-slate-950/95 p-4 text-center text-white"
    >
      <div className="w-full max-w-md space-y-5">
        <h2 className="text-xl font-semibold break-words">{s.name}</h2>
        <p role="status">
          {incoming ? (s.video ? video : voice) + " · " : ""}
          {labels[s.phase][my ? 1 : 0]}
        </p>
        {(incoming || choosing) && (
          <p className="text-sm leading-6 text-slate-300">
            {t(
              "P2P 直连会向对方公开你的网络 IP 地址。",
              "တိုက်ရိုက်ချိတ်ဆက်ရင် တစ်ဖက်က သင့် IP လိပ်စာကို သိနိုင်ပါတယ်။"
            )}
          </p>
        )}
        <div className="relative">
          {s.remote && <Stream stream={s.remote} />}
          {s.video && s.remote && s.local && <Stream stream={s.local} self />}
        </div>
        <div className="flex flex-wrap justify-center gap-4">
          {choosing &&
            [voice, video].map((v, i) => (
              <button
                className="rounded-2xl bg-indigo-600 px-4 py-3"
                key={v}
                onClick={() => actions.current?.start(!!i)}
              >
                {v}
              </button>
            ))}
          {incoming && (
            <button
              className="rounded-full bg-emerald-600 px-5"
              onClick={() => actions.current?.start(s.video)}
            >
              {t("接听", "ဖုန်းကိုင်ရန်")}
            </button>
          )}
          {s.local && (
            <button
              className={button}
              aria-label={t("静音", "မိုက်ပိတ်ရန်")}
              aria-pressed={!!s.muted}
              onClick={() => actions.current?.toggle(false)}
            >
              {s.muted ? <MicOff /> : <Mic />}
            </button>
          )}
          {s.local && s.video && (
            <button
              className={button}
              aria-label={video}
              aria-pressed={!s.hidden}
              onClick={() => actions.current?.toggle(true)}
            >
              {s.hidden ? <VideoOff /> : <Video />}
            </button>
          )}
          <button
            className="grid size-14 place-items-center rounded-full bg-rose-600"
            aria-label={t("挂断或关闭", "ဖုန်းချရန်")}
            onClick={() => actions.current?.close()}
          >
            <PhoneOff />
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}
