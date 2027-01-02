import { useEffect, useState, type RefObject, type ReactNode } from "react"
import { Captions, Mic, MicOff, PhoneOff, Volume2 } from "lucide-react"
import { useI18n } from "@/lib/i18n/provider"

type Turn = { role: "assistant" | "user"; content: string }
function duration(start: number, end: number) {
  const secs = Math.max(0, Math.floor((end - start) / 1000))
  return Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0")
}
function Timer({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <span className="text-sm text-muted-foreground tabular-nums">
      {duration(start, now)}
    </span>
  )
}
export function TeacherCall({
  title,
  start,
  lines,
  partial,
  muted,
  toggle,
  caption,
  rate,
  setRate,
  orb,
  interrupt,
  finish,
  bars,
  scroll,
  failure,
  listening,
}: {
  title: string
  start: number
  lines: Turn[]
  partial: string
  muted: boolean
  toggle: () => void
  caption: string
  rate: number
  setRate: (n: number) => void
  orb: ReactNode
  interrupt: () => void
  finish: () => void
  bars: RefObject<HTMLDivElement | null>
  scroll: RefObject<HTMLDivElement | null>
  failure: ReactNode
  listening: boolean
}) {
  const my = useI18n().locale === "my-MM",
    t = (cn: string, mm: string) => (my ? mm : cn)
  const [visible, show] = useState(true)
  const control =
    "rounded-full bg-background p-4 shadow-sm ring-1 ring-black/5 aria-pressed:bg-indigo-100 aria-pressed:text-indigo-700"
  useEffect(() => {
    const el = scroll.current
    if (el) el.scrollTop = el.scrollHeight
  }, [visible, scroll])
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center gap-3 overflow-auto text-center">
      <header className="flex w-full items-center justify-between gap-2 px-2">
        <span className="truncate font-semibold">{title}</span>
        <Timer start={start} />
        <label className="flex items-center gap-1 rounded-full bg-background px-3 py-2 text-sm">
          <Volume2 size={16} />
          <select
            className="bg-background"
            aria-label={t("朗读语速（下句生效）", "ဖတ်နှုန်း")}
            value={rate}
            onChange={(e) => setRate(Number(e.target.value))}
          >
            {[-40, -20, 0, 20].map((n) => (
              <option key={n} value={n}>
                {(1 + n / 100).toFixed(1)}×
              </option>
            ))}
          </select>
        </label>
      </header>
      <button
        className="mt-[3dvh] shrink-0"
        disabled={muted}
        aria-label={
          listening
            ? t("结束这句", "ပြောပြီးပြီ")
            : t("打断并说话", "စကားပြောမယ်")
        }
        onClick={interrupt}
      >
        {orb}
      </button>
      <div
        ref={bars}
        aria-hidden="true"
        className="flex h-8 shrink-0 items-center gap-1"
      >
        {Array.from({ length: 23 }, (_, i) => (
          <i
            key={i}
            className="block w-1 rounded-full bg-indigo-400 transition-[height] motion-reduce:transition-none"
            style={{ height: 3 }}
          />
        ))}
      </div>
      <p role="status" className="text-sm">
        {muted
          ? t("麦克风已关闭", "မိုက်ပိတ်ထားပါတယ်")
          : caption || t("点圆球说话", "စကားပြောဖို့ နှိပ်ပါ")}
      </p>
      <div
        ref={scroll}
        className="min-h-20 w-full flex-1 space-y-3 overflow-y-auto px-4 text-left leading-loose [overflow-wrap:anywhere] whitespace-pre-wrap"
      >
        {visible && (
          <>
            {lines.map((m, i) => (
              <p key={i}>
                <b className="mr-2 text-sm text-indigo-500">
                  {m.role === "user" ? t("我", "ကိုယ်") : "AI"}
                </b>
                {m.content}
              </p>
            ))}
            {partial && (
              <p>
                <b className="mr-2 text-indigo-500">AI</b>
                {partial}
              </p>
            )}
          </>
        )}
      </div>
      {failure}
      <div className="flex items-center justify-center gap-6 pb-3">
        <button
          className={control}
          aria-pressed={muted}
          aria-label={
            muted ? t("打开麦克风", "မိုက်ဖွင့်မယ်") : t("静音", "မိုက်ပိတ်မယ်")
          }
          onClick={toggle}
        >
          {muted ? <MicOff /> : <Mic />}
        </button>
        <button
          aria-label={t("挂断", "ဖုန်းချမယ်")}
          className="rounded-full bg-rose-500 p-5 text-white"
          onClick={finish}
        >
          <PhoneOff />
        </button>
        <button
          className={control}
          aria-pressed={visible}
          aria-label={t("字幕", "စာတန်း")}
          onClick={() => show((v) => !v)}
        >
          <Captions />
        </button>
      </div>
    </div>
  )
}
export function CallReview({
  start,
  end,
  lines,
  practice,
}: {
  start: number
  end: number
  lines: Turn[]
  practice: (text: string) => void
}) {
  const my = useI18n().locale === "my-MM",
    t = (cn: string, mm: string) => (my ? mm : cn)
  const spoken = lines.filter((m) => m.role === "user")
  const examples = [
    ...new Set(
      lines
        .filter((m) => m.role === "assistant")
        .flatMap((m) => m.content.match(/[^。！？\n]+[。！？]?/gu) ?? [])
        .map((x) => x.trim())
        .filter((x) => /[\u3400-\u9fff]/.test(x))
    ),
  ].slice(-5)
  return (
    <>
      <h2 className="text-xl font-semibold">
        {t("通话回顾", "စကားပြောမှတ်တမ်း")}
      </h2>
      <p className="text-muted-foreground">
        {duration(start, end)} · {t("识别到的发言", "ပြောခဲ့တာ")}{" "}
        {spoken.length}
      </p>
      {spoken.length > 0 && (
        <blockquote className="rounded-2xl bg-muted p-4 [overflow-wrap:anywhere]">
          {spoken.at(-1)?.content}
        </blockquote>
      )}
      {examples.length > 0 && (
        <h3>
          {t("选一句放入输入框继续练习", "ဆက်လေ့ကျင့်ဖို့ တစ်ကြောင်းရွေးပါ")}
        </h3>
      )}
      {examples.map((x) => (
        <button
          className="block w-full rounded-2xl bg-indigo-400/10 px-4 py-3 text-left leading-loose [overflow-wrap:anywhere]"
          key={x}
          onClick={() => practice(x)}
        >
          {x}
        </button>
      ))}
    </>
  )
}
