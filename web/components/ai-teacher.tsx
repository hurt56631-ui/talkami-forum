import { TeacherCall, CallReview } from "./teacher-call"
import { TeacherAnswer } from "./teacher-answer"
import * as chat from "./teacher-chat"
import {
  coaching,
  compareWords,
  levels,
  roles,
  scenes,
  type Course,
  type Practice,
} from "./teacher-practice"
import { speechQueue } from "./teacher-speech"
import { useEffect, useRef, useState, type RefObject } from "react"
import {
  ArrowLeft,
  ArrowUp,
  Bookmark,
  ChevronDown,
  Copy,
  History,
  Mic,
  Phone,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  X,
  Pencil,
} from "lucide-react"
import { useI18n } from "@/lib/i18n/provider"
import { microphone } from "./teacher-voice"

type Line = {
  role: "user" | "assistant"
  content: string
  star?: boolean
  provider: string
}
type Thread = { id: number; lines: Line[]; practice?: Practice }
type Config = { base: string; model: string; key: string }
type Learning = Window & {
  teacherCourses?(): Course[]
  TalkamiLibreTTS: {
    unlock(): void
    play(
      text: string,
      recording?: undefined,
      media?: undefined,
      rate?: number
    ): { done: Promise<boolean>; cancel: () => void }
  }
}
const pill =
  "rounded-full bg-background/90 shadow-sm ring-1 ring-black/5 dark:ring-white/10"
const icon =
  "grid size-10 place-items-center rounded-full disabled:opacity-40 hover:bg-violet-400/10"
const blank = (): Thread => ({ id: Date.now(), lines: [] })
const defaults = { base: "", model: "", key: "" }
export default function Teacher({
  owner,
  frame,
  courseReady,
  slow,
  retryCourse,
  close,
}: {
  owner: string
  courseReady: boolean
  slow: boolean
  retryCourse: () => void
  frame: RefObject<HTMLIFrameElement | null>
  close: () => void
}) {
  const my = useI18n().locale === "my-MM",
    t = (cn: string, mm: string) => (my ? mm : cn)
  const learning = () => frame.current?.contentWindow as Learning | null
  const [threads, save] = useState<Thread[]>(() => [blank()])
  const [current] = threads,
    lines = current.lines
  const [draft, write] = useState(""),
    [phase, status] = useState(""),
    [partial, preview] = useState("")
  const [call, calling] = useState(false),
    [panel, show] = useState(""),
    [error, warn] = useState("")
  const [api, setApi] = useState(defaults),
    [burmese, setLang] = useState(false)
  const [ready, loaded] = useState(!owner),
    [local, setLocal] = useState(false)
  const [courses, setCourses] = useState<Course[]>([])
  useEffect(() => {
    if (courseReady) setCourses(learning()?.teacherCourses?.() ?? [])
  }, [courseReady, frame])
  const loadingVoice = t("语音还未就绪，请稍后重试", "အသံဝန်ဆောင်မှု မရသေးပါ")
  const [heard, setHeard] = useState("")
  const practice = current.practice ?? {}
  const course =
    courses.find((c) => c.items.some((v) => v.id === practice.sentence)) ??
    courses[0]
  const position = Math.max(
    0,
    course?.items.findIndex((v) => v.id === practice.sentence) ?? 0
  )
  const phrase = course?.items[position]
  const diff = heard && phrase ? compareWords(phrase.cn, heard) : null
  const scene = scenes[practice.scene ?? 0]
  function configure(patch: Practice) {
    setHeard("")
    warn("")
    save((old) => [
      { ...old[0], practice: { ...old[0].practice, ...patch } },
      ...old.slice(1),
    ])
  }
  function dismiss() {
    if (panel === "repeat") {
      cancel()
      warn("")
      setHeard("")
    }
    show("")
  }
  const [choices, setChoices] = useState<string[]>([])
  const [catalog, setCatalog] = useState("")
  const lookup = useRef<AbortController | null>(null)
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const [selected, select] = useState<number | null>(null)
  const [fragment, keep] = useState("")
  function historyPanel() {
    search("")
    filterStars(false)
    show("history")
  }
  useEffect(
    () => () => {
      lookup.current?.abort()
    },
    []
  )
  async function refreshModels() {
    lookup.current?.abort()
    const c = new AbortController()
    lookup.current = c
    const timer = setTimeout(() => c.abort(), 10000)
    setCatalog("…")
    try {
      const list = await chat.freeModels(c.signal)
      setChoices(list)
      setCatalog(
        list.length ? "" : t("暂无其他免费模型", "တခြား အခမဲ့မော်ဒယ် မရှိသေးပါ")
      )
    } catch {
      setCatalog(
        t(
          "列表加载失败，可继续使用自动选择",
          "စာရင်း မရသေးပါ။ အလိုအလျောက် ရွေးနိုင်ပါတယ်"
        )
      )
    } finally {
      clearTimeout(timer)
    }
  }
  function choose(id: string) {
    setApi({ ...defaults, model: id })
    show("")
    warn("")
  }
  const [query, search] = useState("")
  const [starred, filterStars] = useState(false)
  const [session, setSession] = useState({ start: 0, index: 0, end: 0 })
  const [muted, mute] = useState(false)
  const micOff = useRef(false)
  const speed = useRef(-20)
  const [, rerenderSpeed] = useState(-20)
  const bars = useRef<HTMLDivElement | null>(null)
  function meter(rms: number) {
    const nodes = bars.current?.children
    if (!nodes) return
    for (let i = 0; i < nodes.length; i++) {
      const bar = nodes[i] as HTMLElement
      bar.style.height =
        rms < 0
          ? "3px"
          : (nodes[i + 1] as HTMLElement | undefined)?.style.height ||
            Math.round(3 + 27 * Math.min(1, rms * 8)) + "px"
    }
  }
  function endCall() {
    cancel()
    releaseVoice()
    calling(false)
    warn("")
    setSession((v) => ({ ...v, end: Date.now() }))
    if (lines.length > session.index) show("review")
  }
  function toggleMic() {
    micOff.current = !micOff.current
    mute(micOff.current)
    if (
      ["listen", "recognize", "load"].includes(phase) ||
      phase.endsWith("%") ||
      phase.endsWith("MB")
    )
      cancel()
    if (!micOff.current && !["think", "speak"].includes(phase))
      void listen(true)
  }
  const idle = useRef<Worker | null>(null)
  function releaseVoice() {
    idle.current?.terminate()
    idle.current = null
  }
  const run = useRef<AbortController | null>(null),
    stop = useRef(() => {}),
    scroll = useRef<HTMLDivElement>(null)
  const database = useRef<IDBDatabase | null>(null)
  const title = t("AI 中文老师", "AI တရုတ်စာဆရာ")
  const labels: Record<string, string> = {
    listen: t("正在听，点按结束", "နားထောင်နေတယ်၊ ပြီးရင်နှိပ်ပါ"),
    recognize: t("正在识别", "အသံဖော်နေတယ်"),
    load: t("准备语音包", "အသံဖိုင် ပြင်နေတယ်"),
    think: t("正在思考", "စဉ်းစားနေတယ်"),
    speak: t("正在朗读", "ဖတ်ပြနေတယ်"),
  }
  const label = labels[phase] || phase
  function cancel() {
    meter(-1)
    run.current?.abort()
    run.current = null
    status("")
    preview("")
    stop.current = () => {}
  }
  function begin(s: string) {
    cancel()
    warn("")
    status(s)
    const c = new AbortController()
    run.current = c
    return c.signal
  }
  useEffect(() => {
    let dead = false
    const hide = () => {
      if (document.hidden) {
        releaseVoice()
        calling(false)
        cancel()
      }
    }
    document.addEventListener("visibilitychange", hide)
    if (owner)
      try {
        const req = indexedDB.open("talkami-teacher", 1)
        req.onupgradeneeded = () => req.result.createObjectStore("sessions")
        req.onerror = req.onblocked = () => loaded(true)
        req.onsuccess = () => {
          const db = req.result
          if (dead) {
            db.close()
            return
          }
          database.current = db
          const read = db
            .transaction("sessions")
            .objectStore("sessions")
            .get(owner)
          read.onsuccess = () => {
            if (dead) return
            if (read.result?.length) save(read.result)
            setLocal(true)
            loaded(true)
          }
          read.onerror = () => loaded(true)
        }
      } catch {
        loaded(true)
      }
    return () => {
      dead = true
      document.removeEventListener("visibilitychange", hide)
      run.current?.abort()
      releaseVoice()
      database.current?.close()
    }
  }, [owner])
  useEffect(() => {
    if (!local) return
    try {
      const tx = database.current!.transaction("sessions", "readwrite")
      tx.onabort = () => setLocal(false)
      tx.objectStore("sessions").put(threads, owner)
    } catch {
      setLocal(false)
    }
  }, [threads, local, owner])
  useEffect(() => {
    const el = scroll.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines.length, current.id, partial, call])
  function reset(next: Thread[]) {
    keep("")
    cancel()
    show("")
    warn("")
    write("")
    save(next.length ? next : [blank()])
  }
  function update(next: Line[]) {
    save((old) => [{ ...old[0], lines: next }, ...old.slice(1)])
  }
  async function listen(auto: boolean, history = lines, repeat = false) {
    if (auto && micOff.current) return
    if (!window.isSecureContext) {
      warn(t("麦克风需要 HTTPS", "မိုက်သုံးဖို့ HTTPS လိုပါတယ်"))
      return
    }
    const engine = learning()?.TalkamiLibreTTS
    if (auto && !engine) {
      warn(loadingVoice)
      return
    }
    engine?.unlock()
    const signal = begin("load")
    try {
      const text = await microphone(
        idle,
        signal,
        repeat ? false : burmese,
        auto,
        status,
        (f) => (stop.current = f),
        auto ? meter : undefined
      )
      if (signal.aborted) return
      if (!text) throw Error()
      cancel()
      if (repeat) setHeard(text)
      else if (auto) void ask(text, history, true)
      else write((old) => old + text)
    } catch {
      if (!signal.aborted) {
        cancel()
        warn(
          t(
            "没听清，请检查麦克风权限和语言包后重试",
            "မကြားရပါ။ မိုက်ခွင့်နဲ့ အသံဖိုင်ကို စစ်ပါ။"
          )
        )
      }
    }
  }
  const voiceError = t("朗读失败，请检查学习页语音设置", "အသံဆက်တင် စစ်ပါ")
  async function play(text: string) {
    const signal = begin("speak")
    const engine = learning()?.TalkamiLibreTTS
    if (!engine) {
      cancel()
      warn(loadingVoice)
      return
    }
    engine.unlock()
    const ok = await speechQueue(engine, signal, () => {}).finish(text)
    if (!signal.aborted) {
      cancel()
      if (!ok) warn(voiceError)
    }
  }
  async function ask(input: string, history = lines, auto = false) {
    if (!input.trim() || !ready) return
    const next: Line[] = [
      ...history,
      { role: "user", content: input.trim(), provider: api.base },
    ]
    update(next)
    if (!auto) write("")
    keep("")
    let received = ""
    const signal = begin("think")
    const timeout = window.setTimeout(() => {
      if (!signal.aborted) {
        cancel()
        keep(received)
        warn(t("请求超时，请重试", "အချိန်ကုန်သွားပါတယ်"))
      }
    }, 90000)
    try {
      if (signal.aborted) return
      if (!navigator.onLine) throw Error("offline")
      const system =
        coaching(practice) +
        "你是 Talkami 中文口语老师，学生是缅甸初学者。用自然简短的中文，每轮一个问题，先温和纠错再继续场景。" +
        (auto
          ? "语音通话禁止Markdown，只说一两句中文，不要拼音或符号说明。"
          : "中文例句用粗体，另起一行写带声调拼音。" +
            (my ? "用口语缅语简短解释。" : "用简单中文解释。"))
      const messages = [
        { role: "system", content: system },
        ...next
          .filter((m) => m.provider === api.base)
          .slice(-11)
          .map(({ role, content }) => ({ role, content })),
      ]
      const config = api.base
        ? api
        : { base: chat.gateway, model: api.model || chat.model, key: "" }
      const voice = auto
        ? speechQueue(
            {
              play: (sentence) =>
                learning()!.TalkamiLibreTTS.play(
                  sentence,
                  undefined,
                  undefined,
                  speed.current
                ),
            },
            signal,
            () => status("speak")
          )
        : null
      const result = await chat.request(
        { ...config, custom: !!api.base, stream: true },
        messages,
        signal,
        (v) => {
          if (!signal.aborted) {
            received = v
            preview(v)
            voice?.push(v)
          }
        }
      )
      if (signal.aborted) return
      const answer: Line[] = [
        ...next,
        { role: "assistant", content: result.text, provider: api.base },
      ]
      update(answer)
      preview("")
      clearTimeout(timeout)
      const spoken = voice ? await voice.finish(result.text) : true
      if (signal.aborted) return
      cancel()
      if (result.incomplete) warn(t("回答被截断，可继续提问", "အဖြေမပြီးသေးပါ"))
      else if (!spoken) warn(voiceError)
      else if (auto) void listen(true, answer)
    } catch (err) {
      if (!signal.aborted) {
        cancel()
        keep(received)
        const code = err instanceof chat.ChatError ? err.status : 0
        warn(
          !navigator.onLine
            ? t("网络已断开，联网后可重试", "အင်တာနက် ပြန်ချိတ်ပြီး ထပ်စမ်းပါ")
            : code === 429
              ? t(
                  "请求过多，请稍后再试。免费额度可能按 IP 共享。",
                  "တောင်းဆိုမှု များနေပါတယ်။ ခဏနေမှ ထပ်စမ်းပါ။"
                )
              : code === 401 || code === 403
                ? t(
                    "服务拒绝访问，请检查密钥或换模型",
                    "Key စစ်ပါ သို့မဟုတ် မော်ဒယ်ပြောင်းပါ"
                  )
                : code === 404 || code === 400
                  ? t(
                      "请检查接口地址和模型名称",
                      "API လိပ်စာနဲ့ မော်ဒယ်အမည်ကို စစ်ပါ"
                    )
                  : received
                    ? t(
                        "连接中断，已保留部分回答",
                        "ချိတ်ဆက်မှု ပြတ်သွားလို့ အဖြေတစ်ပိုင်းပဲ ရပါတယ်"
                      )
                    : t(
                        "服务暂不可用，请重试或切换模型",
                        "ထပ်စမ်းပါ သို့မဟုတ် မော်ဒယ်ပြောင်းပါ"
                      )
        )
      }
    } finally {
      clearTimeout(timeout)
    }
  }
  const retry = () => ask(lines.at(-1)!.content, lines.slice(0, -1), call)
  const prompts = [
    [t("餐厅点餐", "စားစရာမှာမယ်"), "你当服务员，我来点餐。"],
    [t("面试练习", "အလုပ်အင်တာဗျူး"), "请用简单中文面试我。"],
    [t("帮我纠错", "အမှားပြင်မယ်"), "我说一句，你帮我纠错并示范。"],
    [
      t("短句跟读", "လိုက်ဖတ်မယ်"),
      "教我五句买东西的常用短句，每次只教一句，等我跟读。",
    ],
  ]
  const orb = (
    <span
      className={
        "grid place-items-center rounded-full bg-linear-to-br from-sky-300 via-indigo-400 to-violet-500 text-white shadow-xl shadow-indigo-400/25 " +
        (call ? "size-36 motion-safe:animate-pulse" : "size-16")
      }
    >
      <Sparkles size={call ? 52 : 28} />
    </span>
  )
  const matches =
    panel === "history"
      ? threads
          .map((thread) => ({
            thread,
            hit: thread.lines.find(
              (m) =>
                (!starred || m.star) &&
                m.content.toLowerCase().includes(query.trim().toLowerCase())
            ),
          }))
          .filter((x) => x.hit || (!starred && !query.trim()))
      : []
  const notice = (
    <p className="text-xs leading-6 text-muted-foreground">
      {t(
        "同一服务最近 11 条文字（含识别结果）发送至",
        "နောက်ဆုံး စာ ၁၁ စောင် ပို့မယ့်နေရာ"
      )}{" "}
      {api.base ? new URL(api.base).host : "Kilo"} ·{" "}
      {t(
        "语音本地识别，朗读按学习设置使用本地或在线服务",
        "အသံကို စက်ထဲမှာ စာပြောင်းပြီး ဆက်တင်အတိုင်း ဖတ်ပြမယ်"
      )}
    </p>
  )
  const failure = (
    <div role="status" className="text-center text-sm text-orange-600">
      {error}
      {!phase &&
        (!call || lines.length > session.index) &&
        lines.at(-1)?.role === "user" && (
          <button className="p-2 text-indigo-500" onClick={() => void retry()}>
            {t("重新回答", "ပြန်ဖြေပါ")}
          </button>
        )}
    </div>
  )
  return (
    <section
      style={{
        top: "var(--mini-top,0px)",
        height: "var(--mini-height,100dvh)",
      }}
      className="fixed inset-x-0 z-[110] bg-linear-to-b from-violet-50 via-white to-slate-50 text-foreground dark:from-neutral-900 dark:via-neutral-950 dark:to-neutral-900"
    >
      <div className="mx-auto flex h-full max-w-3xl flex-col px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
        {call ? (
          <TeacherCall
            title={title}
            start={session.start}
            lines={lines.slice(session.index)}
            partial={partial}
            muted={muted}
            toggle={toggleMic}
            caption={label}
            rate={speed.current}
            setRate={(n) => {
              speed.current = n
              rerenderSpeed(n)
            }}
            orb={orb}
            interrupt={() =>
              phase === "listen" ? stop.current() : void listen(true)
            }
            finish={endCall}
            bars={bars}
            scroll={scroll}
            failure={failure}
            listening={phase === "listen"}
          />
        ) : (
          <>
            <header className="flex items-center justify-between gap-2">
              <div className={pill + " flex"}>
                <button
                  aria-label={t("返回", "ပြန်မယ်")}
                  className={icon}
                  onClick={close}
                >
                  <ArrowLeft size={19} />
                </button>
                <button
                  className={icon}
                  disabled={!ready || !!phase}
                  aria-label={t("历史", "မှတ်တမ်း")}
                  onClick={historyPanel}
                >
                  <History size={19} />
                </button>
              </div>
              <button
                disabled={!!phase}
                onClick={() => show("api")}
                className="min-w-0 text-sm font-semibold"
              >
                <span className="block truncate">{title}</span>
                <span className="block truncate text-xs font-normal text-muted-foreground">
                  {api.model || "Kilo Free"}{" "}
                  <ChevronDown className="inline" size={13} />
                </span>
              </button>
              <div className={pill + " flex"}>
                <button
                  disabled={!ready || !!phase}
                  className={icon}
                  aria-label={t("新对话", "အသစ်")}
                  onClick={() =>
                    reset([
                      blank(),
                      ...threads.filter((v) => v.lines.length || v.practice),
                    ])
                  }
                >
                  <Plus size={20} />
                </button>
                <button
                  className={icon + " text-indigo-500"}
                  aria-label={t("通话", "ဖုန်းခေါ်မယ်")}
                  disabled={!ready || !!phase}
                  onClick={() => show("call")}
                >
                  <Phone size={19} />
                </button>
              </div>
            </header>
            <div className="mt-3 flex justify-center gap-2 text-xs">
              <button
                className="max-w-[64%] truncate rounded-full bg-violet-500/10 px-3 py-2 text-violet-700 dark:text-violet-300"
                disabled={!ready || !!phase}
                onClick={() => show("practice")}
              >
                {t(scene[0], scene[1])} ·{" "}
                {t(
                  levels[practice.level ?? 0][0],
                  levels[practice.level ?? 0][1]
                )}{" "}
                ⌄
              </button>
              {phrase && (
                <button
                  disabled={!ready || !!phase}
                  className={pill + " px-3 py-2"}
                  onClick={() => {
                    warn("")
                    show("repeat")
                  }}
                >
                  {t("逐句跟读", "လိုက်ဖတ်မယ်")}
                </button>
              )}
            </div>
            <main
              onTouchStart={(e) => {
                const p = e.touches[0]
                swipe.current =
                  e.touches.length === 1 && p.clientX < 85
                    ? { x: p.clientX, y: p.clientY }
                    : null
              }}
              onTouchEnd={(e) => {
                const p = e.changedTouches[0],
                  start = swipe.current
                swipe.current = null
                if (
                  start &&
                  ready &&
                  !phase &&
                  p.clientX - start.x > 75 &&
                  Math.abs(p.clientY - start.y) < 40
                )
                  historyPanel()
              }}
              ref={scroll}
              className="min-h-0 flex-1 overflow-y-auto px-2 py-5 [overflow-wrap:anywhere]"
            >
              {!lines.length && (
                <div className="flex min-h-full flex-col items-center justify-center gap-5 text-center">
                  {orb}
                  <h1 className="text-xl font-semibold">
                    {scene[3] || t("今天想练点什么？", "ဒီနေ့ ဘာလေ့ကျင့်မလဲ။")}
                  </h1>
                  <div className="flex max-w-sm flex-wrap justify-center gap-3">
                    {(scene[3]
                      ? [[t("用这句开场", "ဒီစာနဲ့ စမယ်"), scene[3]]]
                      : prompts
                    ).map(([name, value]) => (
                      <button
                        className={pill + " px-4 py-2 text-sm"}
                        key={name}
                        onClick={() => {
                          if (!scene[3] && value === prompts[3][1] && phrase) {
                            warn("")
                            show("repeat")
                          } else write(value)
                        }}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                  {notice}
                </div>
              )}
              {lines.map((m, i) => (
                <article key={i} className="mb-4">
                  {m.role === "assistant" ? (
                    <div
                      onContextMenu={(e) => {
                        if (!phase && !window.getSelection()?.toString()) {
                          e.preventDefault()
                          select(i)
                          show("actions")
                        }
                      }}
                    >
                      <TeacherAnswer text={m.content} />
                    </div>
                  ) : (
                    <p className="ml-auto w-fit max-w-[88%] rounded-3xl rounded-br-md bg-indigo-100 px-4 py-2 leading-[1.9] whitespace-pre-wrap dark:bg-indigo-950">
                      {m.content}
                    </p>
                  )}
                  {!phase && (
                    <div
                      className={
                        "flex text-muted-foreground " +
                        (m.role === "user" ? "justify-end" : "")
                      }
                    >
                      {m.role === "user" ? (
                        <button
                          className={icon}
                          aria-label={t("编辑后重新发送", "ပြင်ပြီး ပို့မယ်")}
                          onClick={() => write(m.content)}
                        >
                          <Pencil size={15} />
                        </button>
                      ) : (
                        <>
                          <button
                            className={icon}
                            aria-label={t("朗读", "ဖတ်ပြမယ်")}
                            onClick={() => void play(m.content)}
                          >
                            <Volume2 size={17} />
                          </button>
                          <button
                            className={icon}
                            aria-label={t("复制", "ကူးမယ်")}
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(m.content)
                                warn(t("已复制", "ကူးပြီးပါပြီ"))
                              } catch {
                                warn(t("请长按复制", "ဖိပြီး ကူးပါ"))
                              }
                            }}
                          >
                            <Copy size={16} />
                          </button>
                          <button
                            className={icon}
                            aria-pressed={!!m.star}
                            aria-label={t("收藏", "သိမ်းမယ်")}
                            onClick={() =>
                              update(
                                lines.map((v) =>
                                  v === m ? { ...m, star: !m.star } : v
                                )
                              )
                            }
                          >
                            <Bookmark
                              fill={m.star ? "currentColor" : "none"}
                              size={16}
                            />
                          </button>
                          {i === lines.length - 1 && (
                            <button
                              className={icon}
                              aria-label={t("重新生成", "ပြန်ဖြေမယ်")}
                              onClick={() =>
                                void ask(
                                  lines[i - 1].content,
                                  lines.slice(0, i - 1)
                                )
                              }
                            >
                              <RefreshCw size={16} />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </article>
              ))}
              {partial && (
                <p className="leading-loose whitespace-pre-wrap">{partial}</p>
              )}
              {fragment && (
                <aside className="rounded-2xl bg-muted p-3">
                  <small>{t("未完成的回答", "မပြီးသေးတဲ့ အဖြေ")}</small>
                  <TeacherAnswer text={fragment} />
                </aside>
              )}
            </main>
            {!courseReady && slow && (
              <button
                onClick={retryCourse}
                className="p-2 text-xs text-indigo-500"
              >
                {t(
                  "学习资源加载较慢，点此重试。文字聊天可用。",
                  "သင်ခန်းစာ ပြန်ဖွင့်ဖို့ နှိပ်ပါ။ စာပို့လို့ရပါတယ်။"
                )}
              </button>
            )}
            {failure}
            {phase && (
              <p className="text-center text-sm text-indigo-500">{label}</p>
            )}
            <div className="rounded-[28px] border border-black/5 bg-background/85 p-2 shadow-lg backdrop-blur-xl">
              <textarea
                rows={1}
                maxLength={4000}
                className="block [field-sizing:content] max-h-32 min-h-11 w-full resize-none bg-transparent px-3 py-2 outline-none"
                placeholder={t("问问老师…", "ဆရာ့ကို မေးမယ်…")}
                value={draft}
                onChange={(e) => write(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing &&
                    matchMedia("(pointer:fine)").matches
                  ) {
                    e.preventDefault()
                    if (!phase) void ask(draft)
                  }
                }}
              />
              <div className="flex items-center gap-2">
                <button
                  disabled={!!phase}
                  className="mr-auto rounded-full bg-muted px-3 py-2 text-xs"
                  onClick={() => setLang(!burmese)}
                >
                  {burmese ? "မြန်မာ" : "中文"} · TinyASR
                </button>
                {!phase && (
                  <button
                    disabled={!ready}
                    aria-label={t("语音输入", "အသံသွင်းမယ်")}
                    className={icon}
                    onClick={() => void listen(false)}
                  >
                    <Mic size={19} />
                  </button>
                )}
                <button
                  disabled={!ready || (!phase && !draft.trim())}
                  aria-label={
                    phase ? t("停止", "ရပ်မယ်") : t("发送", "ပို့မယ်")
                  }
                  className={
                    icon + " bg-indigo-500 text-white hover:bg-indigo-600"
                  }
                  onClick={() =>
                    phase === "listen"
                      ? stop.current()
                      : phase
                        ? cancel()
                        : void ask(draft)
                  }
                >
                  {phase ? (
                    <Square size={16} fill="white" />
                  ) : (
                    <ArrowUp size={21} />
                  )}
                </button>
              </div>
            </div>
          </>
        )}
        {panel && (
          <div
            className={
              "absolute inset-0 flex bg-black/25 " +
              (panel === "history"
                ? "items-stretch"
                : "items-end justify-center")
            }
            onClick={dismiss}
          >
            <section
              role="dialog"
              className={
                "space-y-4 overflow-y-auto bg-background p-5 pb-10 " +
                (panel === "history"
                  ? "w-[88%] max-w-sm rounded-r-3xl"
                  : "max-h-[85%] w-full max-w-xl rounded-t-3xl")
              }
              onClick={(e) => e.stopPropagation()}
            >
              <button
                className={icon + " ml-auto"}
                aria-label={t("关闭", "ပိတ်မယ်")}
                onClick={dismiss}
              >
                <X />
              </button>
              {panel === "review" ? (
                <CallReview
                  start={session.start}
                  end={session.end}
                  lines={lines.slice(session.index)}
                  practice={(x) => {
                    write(
                      (d) => d + (d ? "\n" : "") + "请陪我练习「" + x + "」"
                    )
                    dismiss()
                  }}
                />
              ) : panel === "actions" &&
                selected !== null &&
                lines[selected] ? (
                <div className="grid gap-2 text-left [&_button]:rounded-2xl [&_button]:bg-muted [&_button]:p-3">
                  <button
                    onClick={() => {
                      dismiss()
                      void play(lines[selected].content)
                    }}
                  >
                    {t("朗读", "ဖတ်ပြမယ်")}
                  </button>
                  <button
                    onClick={() => {
                      update(
                        lines.map((v, i) =>
                          i === selected ? { ...v, star: !v.star } : v
                        )
                      )
                      dismiss()
                    }}
                  >
                    {lines[selected].star
                      ? t("取消收藏", "သိမ်းထားတာ ဖယ်မယ်")
                      : t("收藏", "သိမ်းမယ်")}
                  </button>
                  <button
                    onClick={() => {
                      write(
                        (d) =>
                          d +
                          (d ? "\n" : "") +
                          "请解释这句话：「" +
                          lines[selected].content.slice(0, 300) +
                          "」"
                      )
                      dismiss()
                    }}
                  >
                    {t("引用追问", "ဆက်မေးမယ်")}
                  </button>
                  <textarea
                    readOnly
                    className="max-h-40 rounded-xl border p-2"
                    onFocus={(e) => e.target.select()}
                    aria-label={t("选择文字", "စာရွေးမယ်")}
                    value={lines[selected].content}
                  />
                </div>
              ) : panel === "practice" ? (
                <>
                  {(
                    [
                      ["level", t("口语等级", "အဆင့်"), levels],
                      ["role", t("老师风格", "ဆရာပုံစံ"), roles],
                      [
                        "scene",
                        t("情景陪练", "အခြေအနေနဲ့ လေ့ကျင့်မယ်"),
                        scenes,
                      ],
                    ] as const
                  ).map(([key, name, choices]) => (
                    <div key={key}>
                      <h3 className="mb-2 font-semibold">{name}</h3>
                      <div className="flex flex-wrap gap-2">
                        {choices.map(([cn, mm], i) => (
                          <button
                            key={cn}
                            aria-pressed={(practice[key] ?? 0) === i}
                            className="rounded-2xl bg-muted px-3 py-2 text-sm aria-pressed:bg-indigo-500 aria-pressed:text-white"
                            onClick={() => configure({ [key]: i })}
                          >
                            {t(cn, mm)}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  <button
                    className="w-full rounded-full bg-indigo-500 p-3 text-white"
                    onClick={dismiss}
                  >
                    {t("返回对话", "စကားဝိုင်းသို့")}
                  </button>
                </>
              ) : panel === "repeat" && phrase ? (
                <>
                  <select
                    className="w-full rounded-xl bg-muted p-3"
                    disabled={!!phase}
                    aria-label={t("短句课程", "သင်ခန်းစာ")}
                    value={course.id}
                    onChange={(e) =>
                      configure({
                        sentence: courses.find((c) => c.id === e.target.value)!
                          .items[0].id,
                      })
                    }
                  >
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {t(c.zh, c.my)}
                      </option>
                    ))}
                  </select>
                  <div className="space-y-2 rounded-3xl bg-indigo-400/10 p-4 text-center">
                    <p className="text-sm text-indigo-500">
                      {position + 1} / {course.items.length}
                    </p>
                    <p className="text-2xl font-semibold">{phrase.cn}</p>
                    <p>{phrase.py}</p>
                    <p lang="my" className="leading-loose">
                      {phrase.tr}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
                    <button
                      className={icon}
                      disabled={!!phase || !position}
                      aria-label={t("上句", "ရှေ့တစ်ကြောင်း")}
                      onClick={() =>
                        configure({ sentence: course.items[position - 1].id })
                      }
                    >
                      <ArrowLeft size={18} />
                    </button>
                    <button
                      className={pill + " px-4 py-3"}
                      disabled={!!phase}
                      onClick={() => void play(phrase.cn)}
                    >
                      {t("示范", "နားထောင်မယ်")}
                    </button>
                    <button
                      className="rounded-full bg-indigo-500 px-4 py-3 text-white"
                      onClick={() => {
                        if (phase === "listen") stop.current()
                        else if (phase) cancel()
                        else {
                          setHeard("")
                          void listen(false, lines, true)
                        }
                      }}
                    >
                      {phase ? t("停止", "ရပ်မယ်") : t("跟读", "လိုက်ဖတ်မယ်")}
                    </button>
                    <button
                      className={icon}
                      disabled={!!phase || position === course.items.length - 1}
                      aria-label={t("下句", "နောက်တစ်ကြောင်း")}
                      onClick={() =>
                        configure({ sentence: course.items[position + 1].id })
                      }
                    >
                      <ArrowLeft className="rotate-180" size={18} />
                    </button>
                  </div>
                  <p role="status" className="text-center text-sm">
                    {error || label}
                  </p>
                  {diff && (
                    <div className="rounded-2xl bg-muted p-3">
                      <p>
                        {t("识别结果", "ကြားရတာ")} · {heard}
                      </p>
                      <p>
                        {diff.same
                          ? t("文字一致", "စာသားတူပါတယ်")
                          : t("文字有差异", "စာသားကွာပါတယ်")}
                      </p>
                      {!diff.same && (
                        <p>
                          {t("识别", "ကြားရတာ")}「{diff.actual || "—"}」 →{" "}
                          {t("原句", "မူရင်း")}「{diff.expected || "—"}」
                        </p>
                      )}
                    </div>
                  )}
                  <p className="text-xs leading-6 text-muted-foreground">
                    {t(
                      "本地识别中文，只比对文字，不评声调。点下方按钮可将原句放入输入框。",
                      "တရုတ်စာကို စက်ထဲမှာပဲ တိုက်စစ်မယ်။ အသံအနိမ့်အမြင့် မစစ်ပါ။"
                    )}
                  </p>
                  <button
                    disabled={!!phase}
                    className="w-full rounded-2xl bg-muted p-3"
                    onClick={() => {
                      write(
                        (d) =>
                          d +
                          (d ? "\n" : "") +
                          "请解释「" +
                          phrase.cn +
                          "」的用法，给我一个生活例子。"
                      )
                      dismiss()
                    }}
                  >
                    {t("放入输入框问老师", "ဆရာ့ကို မေးဖို့ စာထည့်မယ်")}
                  </button>
                </>
              ) : panel === "history" ? (
                <>
                  <h2>
                    {t("对话记录", "မှတ်တမ်း")} ·{" "}
                    {local
                      ? t("仅此设备", "ဒီစက်မှာသာ")
                      : t("仅本次会话", "ယခုအတွက်သာ")}
                  </h2>
                  <div className="flex items-center gap-2">
                    <input
                      type="search"
                      placeholder={t("搜索聊天内容", "စာရှာမယ်")}
                      className="min-w-0 flex-1 rounded-2xl bg-muted px-4 py-3"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                    <button
                      className={icon}
                      aria-label={t("只看收藏", "သိမ်းထားတာပဲကြည့်မယ်")}
                      aria-pressed={starred}
                      onClick={() => filterStars(!starred)}
                    >
                      <Bookmark
                        size={19}
                        fill={starred ? "currentColor" : "none"}
                      />
                    </button>
                  </div>
                  {matches.length === 0 && (
                    <p>{t("暂无匹配记录", "မှတ်တမ်း မတွေ့ပါ")}</p>
                  )}
                  {matches.map(({ thread: v, hit }) => (
                    <div className="flex items-center gap-2" key={v.id}>
                      <button
                        className="flex-1 truncate text-left"
                        onClick={() =>
                          reset([
                            v,
                            ...threads.filter(
                              (x) => x !== v && (x.lines.length || x.practice)
                            ),
                          ])
                        }
                      >
                        {v.lines.some((m) => m.star) && "★ "}
                        {hit?.content ||
                          (v.practice?.sentence
                            ? courses
                                .flatMap((c) => c.items)
                                .find((it) => it.id === v.practice?.sentence)
                                ?.cn
                            : undefined) ||
                          title}
                      </button>
                      <button
                        className={icon}
                        aria-label={t("删除", "ဖျက်မယ်")}
                        onClick={() => {
                          if (confirm(t("删除这段对话？", "ဖျက်မလား။")))
                            reset(threads.filter((x) => x !== v))
                        }}
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  ))}
                </>
              ) : panel === "call" ? (
                <>
                  {notice}
                  <p>
                    {t(
                      "首次使用会下载语音包。停顿后识别并发送，点圆球可打断老师。静音会丢弃当前录音，语速从下一句生效。",
                      "အသံဖိုင် ဒေါင်းပါမယ်။ ခဏရပ်ရင် စာပို့မယ်။ ဆရာကို ဖြတ်ပြောဖို့ စက်ဝိုင်းကိုနှိပ်ပါ။"
                    )}
                  </p>
                  <button
                    className="w-full rounded-full bg-indigo-500 p-3 text-white"
                    onClick={() => {
                      show("")
                      if (!window.isSecureContext) {
                        warn(
                          t(
                            "通话需要 HTTPS，文字聊天可用",
                            "ဖုန်းခေါ်ဖို့ HTTPS လိုပါတယ်"
                          )
                        )
                        return
                      }
                      if (!learning()?.TalkamiLibreTTS) {
                        warn(loadingVoice)
                        return
                      }
                      setSession({
                        start: Date.now(),
                        end: 0,
                        index: lines.length,
                      })
                      micOff.current = false
                      mute(false)
                      calling(true)
                      void listen(true)
                    }}
                  >
                    {t("开始通话", "စခေါ်မယ်")} · {burmese ? "မြန်မာ" : "中文"}
                  </button>
                </>
              ) : (
                <>
                  <div className="grid gap-2 text-sm">
                    <button
                      aria-pressed={!api.base && !api.model}
                      className="rounded-xl bg-muted p-3 aria-pressed:text-indigo-500"
                      onClick={() => choose("")}
                    >
                      Kilo Free ·{" "}
                      {t("自动选择（免密钥）", "အလိုအလျောက် (Key မလိုပါ)")}
                    </button>
                    <button
                      disabled={catalog === "…"}
                      className="p-2 text-indigo-500"
                      onClick={refreshModels}
                    >
                      {t("刷新免费模型列表", "အခမဲ့ မော်ဒယ်စာရင်း ပြန်ယူမယ်")}
                    </button>
                    <p role="status">{catalog}</p>
                    {choices.map((id) => (
                      <button
                        key={id}
                        className="rounded-xl bg-muted p-2 break-all aria-pressed:text-indigo-500"
                        aria-pressed={!api.base && api.model === id}
                        onClick={() => choose(id)}
                      >
                        {id}
                      </button>
                    ))}
                  </div>
                  <form
                    className="grid gap-3 [&_input]:rounded-xl [&_input]:bg-muted [&_input]:p-3"
                    onSubmit={async (e) => {
                      e.preventDefault()
                      const data = new FormData(e.currentTarget)
                      try {
                        const base = chat.endpoint(String(data.get("base"))),
                          model = String(data.get("model")).trim()
                        if (!base || !model) throw Error()
                        setApi({
                          base,
                          model,
                          key: String(data.get("key")).trim(),
                        })
                        show("")
                        warn("")
                      } catch {
                        alert(
                          t(
                            "请检查 HTTPS 地址、模型和网络",
                            "HTTPS လိပ်စာနဲ့ မော်ဒယ်ကို စစ်ပါ"
                          )
                        )
                      }
                    }}
                  >
                    <p>
                      OpenAI API ·{" "}
                      {t(
                        "密钥仅本次使用，发送时会附带最近对话",
                        "Key ကို ခဏသာသုံးမယ်။ မကြာသေးခင် စာတွေပါ ပို့မယ်။"
                      )}
                    </p>
                    <input
                      name="base"
                      type="url"
                      required
                      placeholder="https://example.com/v1"
                      defaultValue={api.base}
                    />
                    <input
                      name="model"
                      required
                      placeholder="Model"
                      defaultValue={api.base ? api.model : ""}
                    />
                    <input
                      name="key"
                      autoComplete="off"
                      type="password"
                      placeholder="API Key"
                    />
                    <button className="rounded-full bg-indigo-500 p-3 text-white">
                      {t("使用此模型", "ဒီမော်ဒယ်သုံးမယ်")}
                    </button>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </section>
  )
}
