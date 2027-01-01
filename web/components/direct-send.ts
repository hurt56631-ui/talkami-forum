// A request ID belongs to one immutable send intent. Retrying the same payload
// uses the same ID; editing the payload or successfully sending starts a new intent.
export type SendAttempt = {id:string;text:string;file?:Blob}

export function prepareSend(previous:SendAttempt|undefined,text:string,file?:Blob,random=()=>globalThis.crypto.getRandomValues(new Uint8Array(16))):SendAttempt {
 if(previous&&previous.text===text&&previous.file===file)return previous
 const id=Array.from(random(),byte=>byte.toString(16).padStart(2,"0")).join("")
 return {id,text,file}
}
