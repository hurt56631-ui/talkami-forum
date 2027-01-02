"use client"

import { activateCache } from "@/lib/direct-cache"
import * as React from "react"

import { apiFetch } from "@/lib/api/client"
import { setTopicFeedScope } from "@/lib/topic-feed-cache"
import { loadClientAppState } from "@/lib/app-state/client"
import type { SiteConfig, UserSummary } from "@/lib/api/types"

export type ClientAppState = {
  config: SiteConfig | null
  currentUser: UserSummary | null
  unreadMessageCount: number
}

type AppContextValue = ClientAppState & {
  authChecked: boolean
  isLogin: boolean
  setConfig: React.Dispatch<React.SetStateAction<SiteConfig | null>>
  setCurrentUser: React.Dispatch<React.SetStateAction<UserSummary | null>>
  setUnreadMessageCount: React.Dispatch<React.SetStateAction<number>>
}

const AppContext = React.createContext<AppContextValue | null>(null)

export function AppProvider({
  initialState,
  children,
}: {
  initialState: ClientAppState
  children: React.ReactNode
}) {
  const [config, setConfig] = React.useState(initialState.config)
  const [currentUser, setCurrentUserState] = React.useState(
    initialState.currentUser
  )
  const [authChecked, setAuthChecked] = React.useState(
    Boolean(initialState.currentUser)
  )
  const [unreadMessageCount, setUnreadMessageCount] = React.useState(
    initialState.unreadMessageCount
  )
  const userStateTouchedRef = React.useRef(false)
  React.useLayoutEffect(()=>{if(authChecked)activateCache(currentUser?String(currentUser.id):"")},[authChecked,currentUser?.id])

  const setCurrentUser = React.useCallback<
    React.Dispatch<React.SetStateAction<UserSummary | null>>
  >((nextUser) => {
    userStateTouchedRef.current = true
    setTopicFeedScope(null)
    setCurrentUserState(nextUser)
    setAuthChecked(true)
  }, [])

  React.useEffect(() => {
    let mounted = true

    async function hydrate() {
      const nextState = await loadClientAppState()
      if (!mounted) return

      if (nextState.config !== undefined) {
        setConfig(nextState.config)
      }
      if (!userStateTouchedRef.current) {
        setCurrentUserState(nextState.currentUser)
      }
      setUnreadMessageCount(nextState.unreadMessageCount)
      setAuthChecked(true)
    }

    void hydrate()

    return () => {
      mounted = false
    }
  }, [])

  React.useEffect(() => {
    setTopicFeedScope(authChecked && currentUser && !document.hidden ? String(currentUser.id) : null)
    return () => setTopicFeedScope(null)
  }, [authChecked, currentUser])

  React.useEffect(() => {
    const expected = authChecked && currentUser ? String(currentUser.id) : null
    let check: AbortController | undefined
    const onVisibility = () => {
      check?.abort()
      if (document.hidden) { setTopicFeedScope(null); return }
      if (!expected) return
      const ctrl = new AbortController()
      check = ctrl
      // Another browser tab may have changed the session while this tab was away.
      void apiFetch<UserSummary | null>("/api/user/current", { signal: ctrl.signal }).then(user => {
        if (!ctrl.signal.aborted && !document.hidden && user && String(user.id) === expected) setTopicFeedScope(expected)
      }).catch(() => {})
    }
    document.addEventListener("visibilitychange", onVisibility)
    return () => { check?.abort(); document.removeEventListener("visibilitychange", onVisibility) }
  }, [authChecked, currentUser])

  const value = React.useMemo<AppContextValue>(
    () => ({
      config,
      currentUser,
      authChecked,
      unreadMessageCount,
      isLogin: Boolean(currentUser),
      setConfig,
      setCurrentUser,
      setUnreadMessageCount,
    }),
    [authChecked, config, currentUser, unreadMessageCount]
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useAppState() {
  const value = React.useContext(AppContext)

  if (!value) {
    throw new Error("useAppState must be used within AppProvider")
  }

  return value
}

export function useAppConfig() {
  return useAppState().config
}

export function useCurrentUser() {
  return useAppState().currentUser
}

export function useUnreadMessageCount() {
  return useAppState().unreadMessageCount
}

export function useSetUnreadMessageCount() {
  return useAppState().setUnreadMessageCount
}

export function useIsLogin() {
  return useAppState().isLogin
}

export function useAuthChecked() {
  return useAppState().authChecked
}
