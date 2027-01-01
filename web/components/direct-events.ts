// Each tab shares one stream across the portal, directory, inbox and active chat.
// A frame contains only a scope. Message data is always read via authenticated HTTP.
type Listener = () => void
type Lease = { peer?: string; update?: Listener; presence?: Listener }

export function createDirectEvents() {
  const leases = new Set<Lease>()
  const peers = new Set<string>()
  let all = false
  let live: EventSource | undefined
  let flush: number | undefined
  let watchdog: number | undefined
  let idle: number | undefined
  let lastFrame = 0
  let lastTick = 0
  let suspended = false

  const online=()=>window.navigator?.onLine!==false

  function invalidate(scope = "update") {
    if (document.hidden || suspended || !online() || !leases.size) return
    if (scope.startsWith("thread:")) peers.add(scope.slice(7))
    else if (scope !== "read") all = true
    if (flush !== undefined) return
    flush = window.setTimeout(() => {
      flush = undefined
      if (!document.hidden && !suspended && online()) {
        for (const l of leases) {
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
  function connect() {
    if (live || document.hidden || suspended || !online() || !window.EventSource) return
    const stream = new window.EventSource("/api/direct/live")
    live = stream
    lastFrame = Date.now()
    // The server sends an update on every (re)connect, covering the handshake gap.
    stream.onmessage = e => {
      if (live !== stream) return
      lastFrame = Date.now()
      invalidate(e.data)
    }
    stream.addEventListener("presence", () => {
      if (live !== stream) return
      lastFrame = Date.now()
      pulse()
    })
  }
  function check() {
    if (document.hidden || suspended || !online()) return
    // Native EventSource retries transient errors. Also recover closed streams
    // (e.g. 429) and half-open connections missing multiple 25s heartbeats.
    if (!live || live.readyState !== 1 || Date.now() - lastFrame > 65000) {
      if (live?.readyState === 2 || Date.now() - lastFrame > 65000) close()
      connect()
      invalidate()
    }
    pulse()
  }
  function resume() {
    suspended = false
    window.clearTimeout(idle)
    if (document.hidden || !online()) return
    if (live?.readyState === 2 || Date.now() - lastFrame > 65000) close()
    connect()
    invalidate()
    pulse()
  }
  function visibility() {
    if (!document.hidden) return resume()
    window.clearTimeout(idle)
    idle = window.setTimeout(() => { if (document.hidden) close() }, 30000)
  }
  function offline() { close(); window.clearTimeout(flush); flush=undefined; all=false; peers.clear() }
  function hide() { suspended = true; close() }
  function show(e: PageTransitionEvent) { if (e.persisted) resume() }
  function subscribe(lease: Lease) {
    leases.add(lease)
    if (leases.size === 1) {
      suspended = false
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
      close()
      window.clearInterval(watchdog)
      window.clearTimeout(idle)
      window.clearTimeout(flush)
      flush = undefined
      all = false
      peers.clear()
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
