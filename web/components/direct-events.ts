// Each tab shares one stream across the portal, directory, inbox and active chat.
// Named call frames use a separate transient channel. Message data is always read via authenticated HTTP.
type Listener = () => void
export type Lease = { inbox?:(ids?:string[])=>void; peer?: string; update?: Listener; presence?: Listener }

// Only the elected tab owns the EventSource. A queued lock is promoted on
// navigation or tab crash. The relay never contains message text or media.
const relayScope=/^(call:.{1,65536}|update|presence|read|(?:read|thread):[A-Za-z0-9_-]{1,128})$/
function joinRelay(account:string, acquired:Listener, receive:(scope:string)=>void, fallback:Listener) {
  if (!account || !window.isSecureContext || !window.BroadcastChannel || !window.navigator.locks) return
  const name="talkami:direct:v1:"+account
  const channel=new window.BroadcastChannel(name)
  const controller=new AbortController()
  let release:Listener | undefined
  let epoch="",offset=0
  let lastSeen=Date.now()
  function stop() {
    channel.onmessage=null
    channel.close()
    controller.abort()
    release?.()
  }
  function failed() {
    if (!controller.signal.aborted) fallback()
  }
  channel.onmessage=({data})=>{
    if (controller.signal.aborted || release || !data || typeof data.epoch!=="string" ||
        !Number.isSafeInteger(data.offset) || data.offset<1 || typeof data.scope!=="string" ||
        !relayScope.test(data.scope)) return
    if (epoch===data.epoch && data.offset<=offset) return
    // Treat a skipped relay frame or a new leader as a general invalidation.
    // The real history cursor is the last persisted note, never this offset.
    const gap=epoch!=="" && (epoch!==data.epoch || data.offset!==offset+1)
    epoch=data.epoch
    offset=data.offset
    lastSeen=Date.now()
    if (gap) receive("update")
    receive(data.scope)
  }
  channel.onmessageerror=failed
  try {
    void window.navigator.locks.request(name,{signal:controller.signal},async()=>{
      if (controller.signal.aborted) return
      const held=new Promise<void>(resolve=>{release=resolve})
      epoch=crypto.getRandomValues(new Uint32Array(4)).join("-")
      offset=0
      acquired()
      await held
    }).catch(failed)
  } catch {
    stop()
    return
  }
  return {
    stop,
    follower:()=>!release,
    stale:()=>Date.now()-lastSeen>65000,
    send(scope:string) {
      if (!release || controller.signal.aborted || !relayScope.test(scope)) return
      try {channel.postMessage({epoch,offset:++offset,scope})} catch {failed()}
    }
  }
}

export function createDirectEvents(random=Math.random, account="") {
  const leases = new Set<Lease>()
  const peers = new Set<string>()
  const changed=createInboxChanges()
  let all = false
  let live: EventSource | undefined
  let relay: ReturnType<typeof joinRelay>
  let standalone=false
  let flush: number | undefined
  let fast: number | undefined
  let nextFast=0
  function cancelFast() {
    window.clearTimeout(fast)
    fast=undefined
    nextFast=0
  }
  // Only active conversations take the fast path. Leave bursts, badges
  // and inbox work on the shared trailing timer.
  function scheduleChat() {
    if (fast!==undefined || Date.now()<nextFast || all) return
    if (![...leases].some(l=>l.peer && peers.has(l.peer))) return
    fast=window.setTimeout(()=>{
      fast=undefined
      if (all || document.hidden || suspended || !online()) return
      nextFast=Date.now()+104
      const ready=new Set(peers)
      peers.clear()
      for (const l of leases) if (l.peer && ready.has(l.peer)) l.update?.()
    },16)
  }
  let watchdog: number | undefined
  let idle: number | undefined
  let lastFrame = 0
  let lastTick = 0
  let suspended = false
  let failures=0
  let retryAt=0

  const online=()=>window.navigator?.onLine!==false

  function invalidate(scope = "update") {
    if (document.hidden || suspended || !online() || !leases.size) return
    if (/^(thread|read):[A-Za-z0-9_-]{1,128}$/.test(scope)) {
      const peer=scope.slice(scope.indexOf(":")+1)
      changed.add([peer])
      if (scope.startsWith("thread:")) {peers.add(peer);scheduleChat()}
    } else {
      changed.add()
      if (scope!=="read") all=true
    }
    if (flush !== undefined) return
    flush = window.setTimeout(() => {
      flush = undefined
      window.clearTimeout(fast);fast=undefined
      const ids=changed.take()
      if (!document.hidden && !suspended && online()) {
        for (const l of leases) {
          l.inbox?.(ids)
          if (!l.peer || all || peers.has(l.peer)) l.update?.()
        }
      }
      all = false
      peers.clear()
    }, 120)
  }
  function pulse() {
    if (document.hidden || suspended || !online() || Date.now() - lastTick < 55000) return
    lastTick = Date.now()
    for (const l of leases) l.presence?.()
  }
  function close() {
    live?.close()
    live = undefined
  }
  function leave() {
    close()
    relay?.stop()
    relay=undefined
    standalone=false
  }
  function fallback() {
    relay?.stop()
    relay=undefined
    standalone=true
    connect()
    invalidate()
  }
  function receive(scope:string) {
    if (scope.startsWith("call:")) {
      window.dispatchEvent(new CustomEvent("rtc-signal",{detail:{account,raw:scope.slice(5)}}))
    } else if (scope==="presence") pulse()
    else invalidate(scope)
  }
  function recovered(){failures=0;retryAt=0}
  function recoverClosed(){
    if(!live || (live.readyState!==2 && Date.now()-lastFrame<=65000))return
    close()
    failures++
    // The first recovery is immediate; repeated terminal failures back off.
    if(failures>1)retryAt=Date.now()+Math.min(120000,15000*2**Math.min(failures-2,3))+Math.floor(random()*5000)
  }
  function connect() {
    if (live || document.hidden || suspended || !online() || !window.EventSource || Date.now()<retryAt) return
    if (!standalone && !relay) {
      try {
        relay=joinRelay(account,()=>{
          if (document.hidden || suspended || !online() || !leases.size) leave()
          else connect()
        },receive,fallback)
      } catch {standalone=true}
      if (!relay) standalone=true
    }
    if (relay?.follower()) return
    const url="/api/direct/live"+(account?"?account="+encodeURIComponent(account):"")
    const stream = new window.EventSource(url)
    live = stream
    lastFrame = Date.now()
    // The server sends an update on every (re)connect, covering the handshake gap.
    stream.onmessage = e => {
      if (live !== stream) return
      lastFrame = Date.now();recovered()
      relay?.send(e.data)
      invalidate(e.data)
    }
    stream.addEventListener("call", e=>{
      if(live!==stream)return
      const scope="call:"+(e as MessageEvent).data
      relay?.send(scope)
      receive(scope)
    })
    stream.addEventListener("presence", () => {
      if (live !== stream) return
      lastFrame = Date.now();recovered()
      relay?.send("presence")
      pulse()
    })
  }
  function check() {
    if (document.hidden || suspended || !online()) return
    if (relay?.follower()) {
      // A frozen tab may still hold the lock. Never wait indefinitely for it.
      if (relay.stale()) fallback()
      pulse()
      return
    }
    // Native EventSource retries transient errors. Also recover closed streams
    // (e.g. 429) and half-open connections missing multiple 25s heartbeats.
    if (!live || live.readyState !== 1 || Date.now() - lastFrame > 65000) {
      recoverClosed()
      connect()
      invalidate()
    }
    pulse()
  }
  function resume() {
    window.clearTimeout(idle)
    if (suspended || document.hidden || !online()) return
    recoverClosed()
    connect()
    invalidate()
    pulse()
  }
  function visibility() {
    if (!document.hidden) return resume()
    window.clearTimeout(idle)
    if (relay?.follower()) return leave()
    idle = window.setTimeout(() => { if (document.hidden) leave() }, 30000)
  }
  function offline() { cancelFast();leave(); recovered(); window.clearTimeout(flush); flush=undefined; all=false; peers.clear();changed.take() }
  function hide() { suspended = true; leave() }
  function show(e: PageTransitionEvent) { if (e.persisted) {suspended=false;resume()} }
  function subscribe(lease: Lease) {
    leases.add(lease)
    if (leases.size === 1) {
      suspended = false
      recovered()
      lastTick = Date.now()
      connect()
      watchdog = window.setInterval(check, 30000)
      window.addEventListener("online", resume)
      window.addEventListener("offline", offline)
      window.addEventListener("pagehide", hide)
      window.addEventListener("pageshow", show)
      document.addEventListener("visibilitychange", visibility)
    }
    return () => {
      leases.delete(lease)
      if (leases.size) return
      leave()
      cancelFast()
      window.clearInterval(watchdog)
      window.clearTimeout(idle)
      window.clearTimeout(flush)
      flush = undefined
      all = false
      peers.clear()
      changed.take()
      window.removeEventListener("online", resume)
      window.removeEventListener("offline", offline)
      window.removeEventListener("pagehide", hide)
      window.removeEventListener("pageshow", show)
      document.removeEventListener("visibilitychange", visibility)
    }
  }
  return { subscribe, invalidate }
}

// One in-flight sync and at most one trailing sync, even during a long burst.
// Disposing a route also cancels the underlying request and drops queued work.
export function serialSync(run: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController()
  let running = false, again = false
  async function request() {
    if (controller.signal.aborted) return
    if (running) { again = true; return }
    running = true
    try {
      do {
        again = false
        await run(controller.signal)
      } while (again && !controller.signal.aborted)
    } finally { running = false }
  }
  return { request, dispose: () => controller.abort() }
}

// One stalled read must not hold serialSync's trailing refresh indefinitely.
// Keep parent cancellation distinct from a timeout so the UI can offer retry.
export async function boundedRead<T>(parent:AbortSignal|null|undefined,read:(signal:AbortSignal)=>Promise<T>) {
  const ctrl=new AbortController()
  const cancel=()=>ctrl.abort()
  if(parent?.aborted)cancel()
  else parent?.addEventListener("abort",cancel,{once:true})
  const timer=window.setTimeout(cancel,20000)
  try {
    return await read(ctrl.signal)
  } finally {
    window.clearTimeout(timer)
    parent?.removeEventListener("abort",cancel)
  }
}

// A live SSE connection can stay healthy while a single HTTP read times out.
// Retry only foreground synchronization. Sends and user actions never use this.
export function createReadSync(
  read:(signal:AbortSignal)=>Promise<void>,
  failed:()=>void,
  random=Math.random
) {
  let retry:number|undefined
  let attempts=0
  const delays=[1500,4000,10000]
  function clear() {
    window.clearTimeout(retry)
    retry=undefined
  }
  const task=serialSync(async signal=>{
    clear()
    try {
      await read(signal)
      attempts=0
    } catch(error) {
      if (signal.aborted) return
      const status=(error as {status?:number}|null)?.status
      const transient=status===undefined || status===408 || (status>=500 && status<600)
      if (!transient || attempts>=delays.length || document.hidden || window.navigator.onLine===false) {
        attempts=0
        failed()
        return
      }
      const delay=delays[attempts++]+Math.floor(random()*500)
      retry=window.setTimeout(()=>{
        retry=undefined
        if (signal.aborted) return
        if (document.hidden || window.navigator.onLine===false) {attempts=0;failed();return}
        void task.request()
      },delay)
    }
  })
  return {
    request:task.request,
    dispose(){clear();task.dispose()}
  }
}

// An unscoped invalidation or a large burst requires a complete head refresh.
// Keep that decision until the next read actually starts.
export function createInboxChanges() {
  const pending=new Set<string>()
  let full=false
  function add(ids?:string[]) {
    if (!ids?.length) {full=true;return}
    if (full) return
    for (const id of ids) {
      pending.add(id)
      if (pending.size>12) {full=true;break}
    }
  }
  function take() {
    const ids=full || !pending.size ? undefined : [...pending]
    full=false
    pending.clear()
    return ids
  }
  return {add,take}
}
