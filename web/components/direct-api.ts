import { apiFetch, type ApiRequestOptions } from "@/lib/api/client"
import { boundedRead } from "./direct-events"

// Session cookies can change in another tab. Bind each request to the account
// that owns the current screen, including retries issued after a network loss.
export function directRequest<T>(owner:string,path:string,options:ApiRequestOptions={}) {
  if(!owner) return Promise.reject<T>(new Error("Missing direct account"))
  const headers=new Headers(options.headers)
  headers.set("X-Direct-Account",owner)
  const request=(signal?:AbortSignal|null)=>apiFetch<T>(path,{...options,headers,signal})
  return options.method && options.method!=="GET"
    ? request(options.signal)
    : boundedRead(options.signal,request)
}
