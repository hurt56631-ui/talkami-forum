import { useDirectUnread } from "@/components/direct-badge"
import { BookOpen, Newspaper, UsersRound, MessageCircle, UserRound } from "lucide-react"
import { Link, useLocation, useRouteLoaderData } from "react-router"
import type { RootLoaderData } from "@/app/route-helpers/types"
import { useUnreadMessageCount } from "@/components/app/app-provider"

export function usePortal() {
  return Boolean(useRouteLoaderData<RootLoaderData>("root")?.portal)
}

export function portalTab(pathname: string, hash: string) {
  if (pathname === "/") return hash.startsWith("#me") ? "me" : "learn"
  if (pathname === "/partners") return "partners"
  if (pathname === "/direct" || pathname === "/user/messages") return "messages"
  return pathname.startsWith("/user/") ? "me" : "community"
}

export function PortalNav({language="zh"}: {language?: string}) {
  const { pathname, hash } = useLocation()
  const unread = useUnreadMessageCount() + useDirectUnread()
  const active = portalTab(pathname,hash)
  const tabs = [
    { id: "learn", label: "学习", my:"လေ့လာရန်", href: "/#learn", Icon: BookOpen },
    { id: "community", label: "社区", my:"အသိုင်းအဝိုင်း", href: "/topics", Icon: Newspaper },
    { id: "partners", label: "语伴", my:"မိတ်ဖက်", href: "/partners", Icon: UsersRound },
    { id: "messages", label: "消息", my:"စာတို", href: "/direct", Icon: MessageCircle },
    { id: "me", label: "我的", my:"ကျွန်ုပ်", href: "/#me", Icon: UserRound },
  ]
  return <nav style={{marginBottom:"var(--mini-bottom,0px)"}} lang={language==="my"?"my":"zh"} aria-label="Talkami" className="pointer-events-none fixed inset-x-0 bottom-[calc(8px+env(safe-area-inset-bottom,0px))] z-[60] px-3">
    <div className="pointer-events-auto mx-auto grid min-h-[64px] max-w-[480px] grid-cols-5 rounded-[24px] border border-white/70 bg-[linear-gradient(115deg,#f4fbf9,#ffffff_48%,#f4f3ff)] shadow-[0_8px_32px_rgba(20,27,60,0.18)] dark:border-white/10 dark:bg-[linear-gradient(115deg,#172629,#1c1e26,#242237)]">
      {tabs.map(({ id, label, my, href, Icon }) => <Link key={id} to={href} aria-current={active === id ? "page" : undefined} className={"relative flex min-w-0 flex-col items-center justify-center gap-0.5 px-0.5 py-1 text-[11px] leading-[1.65] font-sans no-underline "+(active === id ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-[#737d91] dark:text-neutral-400")}>
        <span className="relative"><Icon size={22} strokeWidth={active === id ? 2.1 : 1.8}/>{id === "messages" && unread > 0 && <span aria-live="polite" className="absolute -top-1.5 left-3 min-w-[17px] rounded-full bg-red-600 px-1 text-center text-[10px] font-bold leading-[17px] text-white tabular-nums">{unread>99?"99+":unread}</span>}</span><span className="block max-w-full text-center leading-[1.65] [overflow-wrap:anywhere]">{language==="my"?my:label}</span>
      </Link>)}
    </div>
  </nav>
}

