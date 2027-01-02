import { useState, type ReactNode } from "react"

export const countries=[["MM","缅甸"],["CN","中国"],["TH","泰国"],["SG","新加坡"],["MY","马来西亚"],["JP","日本"],["KR","韩国"],["VN","越南"],["ID","印度尼西亚"],["LA","老挝"],["KH","柬埔寨"],["US","美国"],["IN","印度"],["BD","孟加拉国"],["GB","英国"],["AU","澳大利亚"]]
const local:Record<string,string>={CN:"/flags/cn.png",MM:"/flags/mm.png"}

export function FlagAvatar({country,size,label,online=false,onlineLabel,children}:{country?:string;size:number;label?:string;online?:boolean;onlineLabel?:string;children:ReactNode}) {
  const [failed,setFailed]=useState("")
  const flag=!!country && failed!==country && countries.some(([code])=>code===country)
  if(!flag&&!online)return <>{children}</>
  const d=Math.round(size*23/56)
  const center=d/2
  const mask=flag&&!online?"radial-gradient(circle at "+center+"px "+(size-d/2)+"px,transparent "+(d/2+0.15)+"px,black "+(d/2+0.85)+"px)":undefined
  return <span className="relative inline-flex shrink-0 align-middle" style={{width:size,height:size}} aria-label={online?onlineLabel:undefined}>
    {online&&<span aria-hidden="true" className="absolute -inset-[2px] rounded-full motion-safe:animate-[spin_6s_linear_infinite] bg-[conic-gradient(#14b8a6,#60a5fa,#a78bfa,#14b8a6)]"/>}
    <span className="relative inline-flex size-full overflow-hidden rounded-full bg-background" style={{maskImage:mask,WebkitMaskImage:mask}}>{children}</span>
    {flag&&<img alt={label||country} width={d} height={d} decoding="async" loading="lazy"
      className={"pointer-events-none absolute rounded-full object-cover "+(online?"-bottom-0.5 -left-1 ring-1 ring-background":"bottom-0 left-0")}
      style={{width:d,height:d}} referrerPolicy="no-referrer"
      src={local[country!]||"https://flagcdn.com/w40/"+country!.toLowerCase()+".png"}
      onError={()=>setFailed(country!)}/>}
    {online&&<span aria-hidden="true" className="absolute top-[4%] right-[4%] size-3 rounded-full border-2 border-background bg-emerald-500"/>}
  </span>
}
