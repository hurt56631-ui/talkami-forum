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
  initData?: string
  isFullscreen?: boolean
  exitFullscreen?(): void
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
    const host = window as Window & { Telegram?: { WebApp: Mini } }
    const fragment = window.location.hash.slice(1)
    const params = new URLSearchParams(
      fragment.replace(/^.*?\?tgWebApp/, "tgWebApp")
    )
    const raw = params.get("tgWebAppData") || host.Telegram?.WebApp?.initData
    if (
      !raw &&
      !params.has("tgWebAppVersion") &&
      !params.has("tgWebAppPlatform")
    )
      return
    let mounted = true
    const { my, setCurrentUser } = initial.current
    launch ??= new Promise<Mini>((resolve, reject) => {
      const script = document.createElement("script")
      script.src = "https://telegram.org/js/telegram-web-app.js"
      const ready = () => {
        const mini = (window as Window & { Telegram?: { WebApp: Mini } })
          .Telegram?.WebApp
        if (!mini) {
          reject()
          return
        }
        mini.ready()
        mini.expand()
        try {
          if (mini.isVersionAtLeast("8.0") && mini.isFullscreen)
            mini.exitFullscreen?.()
        } catch {}
        resolve(mini)
      }
      if (host.Telegram?.WebApp) {
        ready()
        return
      }
      script.onload = ready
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
    let data = raw || ""
    login ??= (async () => {
      if (!data) data = (await launch)?.initData || ""
      if (!data) throw new ApiError("launch", { status: 422 })
      return authenticate(data)
    })()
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
        const user = await apiFetch<UserSummary | null>("/api/user/current")
        if (!user?.id || (result.user && user.id !== result.user.id))
          throw new ApiError("session", { status: 419 })
        if (mounted) {
          setCurrentUser(user)
          window.dispatchEvent(new Event("mini-authenticated"))
        }
      })
      .catch((err) => {
        if (!mounted) return
        const status = err instanceof ApiError ? (err.status ?? 0) : 0
        const reasons: Record<number, string[]> = {
          401: [
            "登录凭证过期或机器人 ID 不匹配，请关闭后重新进入",
            "အချိန်ကုန်သွားတာ သို့မဟုတ် Bot ID မမှန်တာ ဖြစ်နိုင်ပါတယ်။ ပြန်ဖွင့်ပါ။",
          ],
          403: ["登录来源校验失败", "ဝင်ရောက်တဲ့နေရာကို အတည်ပြုမရပါ"],
          409: ["账号绑定冲突，请检查当前账号", "အကောင့်ချိတ်ဆက်မှုကို စစ်ပါ"],
          419: ["登录未保存，请检查 Cookie 设置", "Cookie သိမ်းခွင့်ကို စစ်ပါ"],
          422: ["请从机器人菜单重新打开小程序", "Bot မီနူးကနေ ပြန်ဖွင့်ပါ"],
          503: ["服务器未配置机器人数字 ID", "ဆာဗာမှာ Bot ID မထည့်ရသေးပါ"],
        }
        toast.error(
          "Telegram · " +
            (reasons[status] || [
              "登录失败，请重新打开",
              "ဝင်မရပါ။ ပြန်ဖွင့်ပါ",
            ])[my ? 1 : 0] +
            " (" +
            status +
            ")",
          { duration: 9000 }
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
      const top = Math.max(
        app?.isFullscreen ? 88 : 0,
        (app?.safeAreaInset?.top || 0) + (app?.contentSafeAreaInset?.top || 0)
      )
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
    if (
      home ||
      (route.pathname === "/direct" && route.search.includes("peer=")) ||
      route.pathname.startsWith("/topic/") ||
      route.hash.includes("/")
    )
      button.hide()
    else button.show()
    button.onClick(back)
    return () => {
      button.offClick(back)
      button.hide()
    }
  }, [app, route, navigate])
  return null
}
