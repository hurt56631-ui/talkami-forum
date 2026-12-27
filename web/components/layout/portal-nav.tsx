import { BookOpen, ClipboardCheck, GraduationCap, MessageCircle, UserRound } from "lucide-react"
import { Link, useLocation, useRouteLoaderData } from "react-router"
import type { RootLoaderData } from "@/app/route-helpers/types"
import { useUnreadMessageCount } from "@/components/app/app-provider"

export function usePortal() {
  return Boolean(useRouteLoaderData<RootLoaderData>("root")?.portal)
}

export function PortalNav() {
  const { pathname } = useLocation()
  const unread = useUnreadMessageCount()
  const active = pathname === "/direct" || pathname === "/partners" || pathname === "/user/messages" ? "messages" : pathname.startsWith("/user/") ? "me" : "classroom"
  const tabs = [
    { id: "learn", label: "学习", href: "/#learn", Icon: BookOpen, external: true },
    { id: "practice", label: "练习", href: "/#practice", Icon: ClipboardCheck, external: true },
    { id: "classroom", label: "课堂", href: "/topics", Icon: GraduationCap },
    { id: "messages", label: "消息", href: "/direct", Icon: MessageCircle },
    { id: "me", label: "我的", href: "/#me", Icon: UserRound, external: true },
  ]
  return <nav aria-label="Talkami" className="fixed inset-x-0 bottom-0 z-[60] border-t border-border bg-background pb-[env(safe-area-inset-bottom)]">
    <div className="mx-auto grid h-14 max-w-[480px] grid-cols-5">
      {tabs.map(({ id, label, href, Icon, external }) => <Link key={id} to={href} reloadDocument={external} aria-current={active === id ? "page" : undefined} className={"relative flex flex-col items-center justify-center gap-0.5 text-[11px] "+(active === id ? "font-semibold text-emerald-700 dark:text-emerald-400" : "text-muted-foreground")}>
        <span className="relative"><Icon size={22} strokeWidth={active === id ? 2.4 : 1.8}/>{id === "messages" && unread > 0 && <span className="absolute -right-1 -top-1 size-2 rounded-full bg-rose-500"/>}</span>{label}
      </Link>)}
    </div>
  </nav>
}
