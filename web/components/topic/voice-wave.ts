// Real PCM amplitude, independent implementation inspired by Tinode's
// audio-recorder and audio-player (Apache-2.0, 36ac427).
export type VoiceShape = { bars: number[]; seconds: number }
const shapes = new WeakMap<Blob, VoiceShape>()
export function rememberShape(blob:Blob,shape:VoiceShape){shapes.set(blob,shape)}
export function shapeOf(blob:Blob){return shapes.get(blob)}
export const audioContext=()=>new (window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext)()
export function amplitude(samples:Uint8Array){
 let sum=0
 for(const sample of samples)sum+=((sample-128)/128)**2
 return Math.min(1,Math.sqrt(sum/Math.max(1,samples.length))*4)
}
export function reduceBars(values:number[],count=32){
 if(!values.length)return []
 return Array.from({length:Math.min(count,values.length)},(_,i)=>{
  const total=Math.min(count,values.length),start=Math.floor(i*values.length/total),end=Math.max(start+1,Math.floor((i+1)*values.length/total))
  let peak=0
  for(let j=start;j<end;j++)peak=Math.max(peak,values[j])
  return Math.min(1,peak)
 })
}
export async function decodeVoice(blob:Blob):Promise<VoiceShape|undefined>{
 const existing=shapeOf(blob)
 if(existing)return existing
 if(!blob.size||blob.size>4*1024*1024)return
 let context:AudioContext|undefined
 try{
  context=audioContext()
  const pcm=await context.decodeAudioData(await blob.arrayBuffer())
  const samples=pcm.getChannelData(0),bars:number[]=[]
  for(let i=0;i<32;i++){
   const start=Math.floor(i*samples.length/32),end=Math.floor((i+1)*samples.length/32)
   let sum=0,n=0
   for(let j=start;j<end;j+=Math.max(1,Math.floor((end-start)/512))){sum+=samples[j]**2;n++}
   bars.push(Math.min(1,Math.sqrt(sum/Math.max(1,n))*4))
  }
  const shape={bars,seconds:pcm.duration}
  rememberShape(blob,shape)
  return shape
 }catch{return undefined}finally{void context?.close().catch(()=>{})}
}
