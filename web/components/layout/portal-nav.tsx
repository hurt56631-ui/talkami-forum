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
  const unread = useUnreadMessageCount()
  const active = portalTab(pathname,hash)
  const tabs = [
    { id: "learn", label: "学习", my:"လေ့လာရန်", href: "/#learn", Icon: BookOpen },
    { id: "community", label: "社区", my:"အသိုင်းအဝိုင်း", href: "/topics", Icon: Newspaper },
    { id: "partners", label: "语伴", my:"မိတ်ဖက်", href: "/partners", Icon: UsersRound },
    { id: "messages", label: "消息", my:"စာတို", href: "/direct", Icon: MessageCircle },
    { id: "me", label: "我的", my:"ကျွန်ုပ်", href: "/#me", Icon: UserRound },
  ]
  return <nav aria-label="Talkami" className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
    <div className="mx-auto grid h-[60px] max-w-[640px] grid-cols-5">
      {tabs.map(({ id, label, my, href, Icon }) => <Link key={id} to={href} aria-current={active === id ? "page" : undefined} className={"relative flex min-w-0 flex-col items-center justify-center gap-1 text-[11px] leading-tight no-underline "+(active === id ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-[#737d91] dark:text-neutral-400")}>
        <span className="relative"><Icon size={25} strokeWidth={active === id ? 2.1 : 1.8}/>{id === "messages" && unread > 0 && <span className="absolute -right-1 -top-1 size-2 rounded-full bg-rose-500"/>}</span>{language==="my"?my:label}
      </Link>)}
    </div>
  </nav>
}

