import { BookOpen, ClipboardCheck, UsersRound, MessageCircle, UserRound } from "lucide-react"
import { Link, useLocation, useRouteLoaderData } from "react-router"
import type { RootLoaderData } from "@/app/route-helpers/types"
import { useUnreadMessageCount } from "@/components/app/app-provider"

export function usePortal() {
  return Boolean(useRouteLoaderData<RootLoaderData>("root")?.portal)
}

export function portalTab(pathname: string, hash: string) {
  if (pathname === "/") return hash.startsWith("#practice") ? "practice" : hash.startsWith("#me") ? "me" : "learn"
  if (pathname === "/direct" || pathname === "/partners" || pathname === "/user/messages") return "messages"
  return pathname.startsWith("/user/") ? "me" : "community"
}

export function PortalNav({language="zh"}: {language?: string}) {
  const { pathname, hash } = useLocation()
  const unread = useUnreadMessageCount()
  const active = portalTab(pathname,hash)
  const tabs = [
    { id: "learn", label: "学习", my:"လေ့လာရန်", href: "/#learn", Icon: BookOpen },
    { id: "practice", label: "练习", my:"လေ့ကျင့်", href: "/#practice", Icon: ClipboardCheck },
    { id: "community", label: "社区", my:"အသိုင်းအဝိုင်း", href: "/topics", Icon: UsersRound },
    { id: "messages", label: "消息", my:"စာများ", href: "/direct", Icon: MessageCircle },
    { id: "me", label: "我的", my:"ကျွန်ုပ်", href: "/#me", Icon: UserRound },
  ]
  return <nav aria-label="Talkami" className="pointer-events-none fixed inset-x-0 bottom-0 z-[60] px-3 pb-[calc(8px+env(safe-area-inset-bottom))]">
    <div className="pointer-events-auto mx-auto grid h-[64px] max-w-[480px] grid-cols-5 gap-1 rounded-[32px] border border-[#e9e8f1] bg-white p-1 shadow-[0_3px_22px_#34345516] dark:border-neutral-700 dark:bg-neutral-900">
      {tabs.map(({ id, label, my, href, Icon }) => <Link key={id} to={href} aria-current={active === id ? "page" : undefined} className={"relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[24px] text-[11px] leading-tight no-underline "+(active === id ? "bg-[#eeecff] font-semibold text-[#5855cc] dark:bg-[#37335b] dark:text-[#cfcbff]" : "text-[#737d91] dark:text-neutral-400")}>
        <span className="relative"><Icon size={25} strokeWidth={active === id ? 2.1 : 1.8}/>{id === "messages" && unread > 0 && <span className="absolute -right-1 -top-1 size-2 rounded-full bg-rose-500"/>}</span>{language==="my"?my:label}
      </Link>)}
    </div>
  </nav>
}
