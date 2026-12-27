"use client"

import type * as React from "react"
import { useLocation } from "react-router"
import { SiteFooter } from "@/components/layout/site-footer"
import { SiteHeader } from "@/components/layout/site-header"
import { PortalNav, usePortal } from "@/components/layout/portal-nav"

export function LayoutChrome({ children }: { children: React.ReactNode }) {
  const { pathname, search } = useLocation()
  const portal = usePortal()

  if (pathname === "/install" || pathname.startsWith("/dashboard")) {
    return <>{children}</>
  }
  if (!portal) return <><SiteHeader />{children}<SiteFooter /></>

  const immersive = (pathname === "/direct" && !!new URLSearchParams(search).get("peer")) ||
    pathname === "/partners" || /^\/topic\/[^/]+$/.test(pathname) ||
    pathname.startsWith("/topic/edit/") || pathname.startsWith("/article/") ||
    pathname.startsWith("/user/signin") || pathname === "/user/signup"
  if (immersive) return <>{children}</>
  return <>
    {pathname !== "/direct" && <SiteHeader />}
    <div className="pb-[calc(56px+env(safe-area-inset-bottom))]">{children}</div>
    <PortalNav />
  </>
}
