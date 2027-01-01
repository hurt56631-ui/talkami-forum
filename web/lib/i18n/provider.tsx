"use client"

import * as React from "react"
import { I18nextProvider, useTranslation } from "react-i18next"

import { createI18nextInstance, type Locale, type TFunction } from "."
import { portalText } from "./portal-text"

const I18nContext = React.createContext<{
  locale: Locale
  t: TFunction
}>({
  locale: "en-US",
  t: (key) => key,
})

export function I18nProvider({
  children,
  locale = "en-US",
}: {
  children: React.ReactNode
  locale?: Locale
}) {
  const [i18n] = React.useState(() => createI18nextInstance(locale))

  return (
    <I18nextProvider i18n={i18n}>
      <I18nContextBridge locale={locale}>
        {children}
      </I18nContextBridge>
    </I18nextProvider>
  )
}

function I18nContextBridge({
  children,
  locale,
}: {
  children: React.ReactNode
  locale: Locale
}) {
  const { i18n, t: translate } = useTranslation()

  React.useEffect(() => {
    if (i18n.resolvedLanguage !== locale) {
      void i18n.changeLanguage(locale)
    }
  }, [i18n, locale])

  const t = React.useCallback<TFunction>(
    (key, params) => {
      const value = translate(key, params)
      return typeof value === "string" && value ? value : key
    },
    [translate]
  )

  return (
    <I18nContext.Provider value={{ locale, t }}>
      {children}
    </I18nContext.Provider>
  )
}

export function useI18n() {
  return React.useContext(I18nContext)
}


// Same key as the static study shell. Preserve all study preferences.
const PREFS = "talkami-independent:prefs:v1"
const LANG_EVENT = "talkami:language"
export function readPortalLanguage(): "zh"|"my" {
  try { return JSON.parse(localStorage.getItem(PREFS)||"{}").lang==="zh"?"zh":"my" } catch {return "my"}
}
export function setPortalLanguage(lang:"zh"|"my") {
  try {const prev=JSON.parse(localStorage.getItem(PREFS)||"{}");localStorage.setItem(PREFS,JSON.stringify({...prev,lang}))}catch{}
  window.dispatchEvent(new CustomEvent(LANG_EVENT,{detail:lang}))
}
export function usePortalLocale(portal:boolean,fallback:Locale):Locale {
  const [language,setLanguage]=React.useState<"zh"|"my">("my")
  React.useEffect(()=>{
    if(!portal)return
    const sync=()=>setLanguage(readPortalLanguage())
    const change=(e:Event)=>setLanguage((e as CustomEvent).detail==="zh"?"zh":"my")
    sync()
    window.addEventListener("storage",sync)
    window.addEventListener(LANG_EVENT,change)
    return ()=>{window.removeEventListener("storage",sync);window.removeEventListener(LANG_EVENT,change)}
  },[portal])
  return portal?(language==="my"?"my-MM":"zh-CN"):fallback
}

// Keep custom routes on the same locale as the original BBSGo translations.
export function usePortalText() {
  const {locale}=useI18n()
  return React.useCallback((zh:string,params?:Record<string,string|number>)=>portalText(locale,zh,params),[locale])
}
