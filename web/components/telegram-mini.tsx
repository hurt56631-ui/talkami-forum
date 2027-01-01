import * as React from "react"
import { useLocation, useNavigate } from "react-router"
import { useAppState } from "./app/app-provider"
import { apiFetch, ApiError } from "@/lib/api/client"
import type { UserSummary } from "@/lib/api/types"
import { useI18n } from "@/lib/i18n/provider"
import { toast } from "sonner"

type Insets = { top: number; bottom: number }
type Mini = {
  ready(): void
  expand(): void
  requestFullscreen?(): void
  isVersionAtLeast: (version: string) => boolean
  safeAreaInset?: Insets
  contentSafeAreaInset?: Insets
  viewportHeight?: number
  BackButton: {
    show(): void
    hide(): void
    onClick(fn: () => void): void
    offClick(fn: () => void): void
  }
  onEvent(name: string, fn: () => void): void
  offEvent(name: string, fn: () => void): void
}
type Result = {
  user?: UserSummary
  confirm?: boolean
  name?: string
  account?: string
  existing?: boolean
}
let launch: Promise<Mini> | undefined
let login: Promise<Result> | undefined
function authenticate(data: string, bind?: string) {
  return apiFetch<Result>("/api/login/telegram", {
    method: "POST",
    headers: { "X-Talkami-Mini": "1" },
    body: { data, bind },
  })
}
export function TelegramMini() {
  const { setCurrentUser } = useAppState()
  const my = useI18n().locale === "my-MM"
  const [app, setApp] = React.useState<Mini>()
  const route = useLocation(),
    navigate = useNavigate()
  const initial = React.useRef({ my, setCurrentUser })
  React.useEffect(() => {
    const data = new URLSearchParams(window.location.hash.slice(1)).get(
      "tgWebAppData"
    )
    if (!data) return
    let mounted = true
    const { my, setCurrentUser } = initial.current
    launch ??= new Promise<Mini>((resolve, reject) => {
      const script = document.createElement("script")
      script.src = "https://telegram.org/js/telegram-web-app.js"
      script.onload = () => {
        const mini = (window as Window & { Telegram?: { WebApp: Mini } })
          .Telegram?.WebApp
        if (!mini) {
          reject()
          return
        }
        mini.ready()
        mini.expand()
        try {
          if (mini.isVersionAtLeast("8.0")) mini.requestFullscreen?.()
        } catch {}
        resolve(mini)
      }
      script.onerror = () => reject()
      document.head.append(script)
    })
    void launch
      .then((a) => {
        if (mounted) setApp(a)
      })
      .catch(() => {})
      .finally(() => {
        if (mounted && location.hash.includes("tgWebAppData="))
          void navigate(location.pathname + location.search + "#learn", {
            replace: true,
          })
      })
    login ??= authenticate(data)
    void login
      .then(async (result) => {
        if (!mounted) return
        if (result.confirm && result.account) {
          if (
            !window.confirm(
              my
                ? "လက်ရှိအကောင့်နဲ့ ဒီ Telegram အကောင့်ကို ချိတ်မလား။ " +
                    result.name
                : "将当前论坛账号绑定到 Telegram 用户「" + result.name + "」？"
            )
          )
            return
          result = await authenticate(data, result.account)
        }
        if (mounted && result.user) setCurrentUser(result.user)
      })
      .catch((err) => {
        if (!mounted) return
        if (err instanceof ApiError && err.status === 503)
          toast(
            my
              ? "Telegram အကောင့်နဲ့ ဝင်ဖို့ မသတ်မှတ်ရသေးပါ"
              : "尚未配置 Telegram 登录"
          )
        else
          toast(
            my
              ? "Telegram နဲ့ ဝင်မရပါ။ လက်ရှိအကောင့်ကို မပြောင်းထားပါ။"
              : "Telegram 登录未完成，请重新打开小程序或检查账号绑定"
          )
      })
    return () => {
      mounted = false
    }
  }, [])
  React.useEffect(() => {
    if (!app) return
    const root = document.documentElement
    function sync() {
      const top =
        (app?.safeAreaInset?.top || 0) + (app?.contentSafeAreaInset?.top || 0)
      const bottom =
        (app?.safeAreaInset?.bottom || 0) +
        (app?.contentSafeAreaInset?.bottom || 0)
      root.style.setProperty("--mini-top", top + "px")
      root.style.setProperty("--mini-bottom", bottom + "px")
      const height = Math.min(
        app?.viewportHeight || innerHeight,
        window.visualViewport?.height || innerHeight
      )
      root.style.setProperty(
        "--mini-height",
        Math.max(1, height - top - bottom) + "px"
      )
    }
    const events = [
      "viewportChanged",
      "safeAreaChanged",
      "contentSafeAreaChanged",
      "fullscreenChanged",
    ]
    sync()
    events.forEach((e) => app.onEvent(e, sync))
    window.visualViewport?.addEventListener("resize", sync)
    return () => {
      events.forEach((e) => app.offEvent(e, sync))
      window.visualViewport?.removeEventListener("resize", sync)
      for (const k of ["top", "bottom", "height"])
        root.style.removeProperty("--mini-" + k)
    }
  }, [app])
  React.useEffect(() => {
    if (!app || !app.isVersionAtLeast("6.1")) return
    const home =
      route.pathname === "/" &&
      !route.search &&
      (!route.hash || route.hash === "#learn")
    const button = app.BackButton
    function back() {
      if (
        route.pathname === "/" &&
        !route.search &&
        /^#(words|grammar|phrases|practice|me)\//.test(route.hash)
      ) {
        window.dispatchEvent(new Event("mini-learning-back"))
        return
      }
      if (route.pathname === "/direct" && route.search.includes("peer=")) {
        navigate("/direct", { replace: true })
        return
      }
      if (route.pathname.startsWith("/topic/")) {
        navigate("/topics", { replace: true })
        return
      }
      navigate("/#learn", { replace: true })
    }
    if (home) button.hide()
    else button.show()
    button.onClick(back)
    return () => {
      button.offClick(back)
      button.hide()
    }
  }, [app, route, navigate])
  return null
}
