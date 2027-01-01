import { useState, type ReactNode } from "react"

export const countries=[["MM","缅甸"],["CN","中国"],["TH","泰国"],["SG","新加坡"],["MY","马来西亚"],["JP","日本"],["KR","韩国"],["VN","越南"],["ID","印度尼西亚"],["LA","老挝"],["KH","柬埔寨"],["US","美国"],["IN","印度"],["BD","孟加拉国"],["GB","英国"],["AU","澳大利亚"]]
const local:Record<string,string>={CN:"/flags/cn.png",MM:"/flags/mm.png"}

export function FlagAvatar({country,size,label,children}:{country?:string;size:number;label?:string;children:ReactNode}) {
  const [failed,setFailed]=useState("")
  if(!country || failed===country || !countries.some(([code])=>code===country))return <>{children}</>
  const d=Math.round(size*23/56)
  const center=d/2-1
  const mask="radial-gradient(circle at "+center+"px "+(size-d/2)+"px,transparent "+(d/2+0.15)+"px,black "+(d/2+0.85)+"px)"
  return <span className="relative inline-flex shrink-0 align-middle" style={{width:size,height:size}}>
    <span className="inline-flex size-full overflow-hidden rounded-full" style={{maskImage:mask,WebkitMaskImage:mask}}>{children}</span>
    <img alt={label||country} width={d} height={d} decoding="async" loading="lazy"
      className="pointer-events-none absolute bottom-0 -left-px rounded-full object-cover"
      style={{width:d,height:d}} referrerPolicy="no-referrer"
      src={local[country]||"https://flagcdn.com/w40/"+country.toLowerCase()+".png"}
      onError={()=>setFailed(country)}/>
  </span>
}
