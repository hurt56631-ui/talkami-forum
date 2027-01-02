// Only one signed-in account owns the cache. Metadata and payload changes
// commit together, including eviction across concurrent tabs.
const limit = 100_000_000
export const mediaAge = 72 * 3600000
const textAge = 240 * 3600000
type Entry = { key: string; peer: string; size: number; expires: number }
type Index = { owner: string; epoch: string; entries: Entry[] }
let connection: Promise<IDBDatabase> | undefined
let account = "",
  epoch = "",
  generation = 0
let timer: number | undefined
let channel: BroadcastChannel | undefined
function database() {
  if (!connection)
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("talkami-direct-v1", 1)
      req.onupgradeneeded = () => req.result.createObjectStore("cache")
      req.onerror = () => {
        connection = undefined
        reject(req.error)
      }
      req.onsuccess = () => {
        const db = req.result
        db.onversionchange = () => {
          db.close()
          connection = undefined
        }
        resolve(db)
      }
    })
  return connection
}
function transaction<T>(
  fn: (store: IDBObjectStore, index: Index, done: (value: T) => void) => void,
  mode: IDBTransactionMode = "readwrite"
) {
  return database().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction("cache", mode),
          store = tx.objectStore("cache")
        let result: T
        tx.oncomplete = () => resolve(result)
        tx.onabort = () => reject(tx.error)
        const request = store.get("index")
        request.onsuccess = () =>
          fn(
            store,
            request.result || { owner: "", epoch: "", entries: [] },
            (v) => {
              result = v
            }
          )
      })
  )
}
function prune(s: IDBObjectStore, m: Index, discard?: (e: Entry) => boolean) {
  const now = Date.now()
  m.entries = m.entries.filter((e) => {
    if (e.expires > now && !discard?.(e)) return true
    s.delete(e.key)
    return false
  })
}
function save(s: IDBObjectStore, m: Index) {
  s.put(m, "index")
  window.clearTimeout(timer)
  const first = m.entries.reduce((v, e) => Math.min(v, e.expires), Infinity)
  if (isFinite(first))
    timer = window.setTimeout(() => sweep(), Math.max(1, first - Date.now()))
}
function sweep() {
  void transaction<void>((s, m) => {
    if (account === m.owner && epoch === m.epoch) {
      prune(s, m)
      save(s, m)
    }
  }).catch(() => {})
}
function invalidate() {
  generation++
  epoch = ""
  window.dispatchEvent(new Event("direct-cache-clear"))
}
export function activateCache(owner: string) {
  if (typeof indexedDB === "undefined") return
  if (!channel && typeof BroadcastChannel !== "undefined")
    try {
      channel = new BroadcastChannel("talkami-direct")
      channel.onmessage = (event) => {
        invalidate()
        if (event.data === "clear") {
          void transaction<void>((_, m) => {
            if (m.owner === account) epoch = m.epoch
          }).catch(() => {})
        } else location.reload()
      }
    } catch {}
  if (account === owner && epoch) {
    sweep()
    return
  }
  account = owner
  const token = ++generation
  epoch = ""
  void transaction<void>((s, m) => {
    if (token !== generation) return
    if (m.owner !== owner) {
      s.clear()
      m.entries = []
      m.owner = owner
      m.epoch = newCacheEpoch()
      channel?.postMessage("changed")
    }
    epoch = m.epoch
    prune(s, m)
    save(s, m)
  }).catch(() => {})
}
export async function clearDirectCache(logout = false) {
  invalidate()
  if (logout) account = ""
  if (typeof indexedDB === "undefined") return
  await transaction<void>((s, m) => {
    if (!logout && m.owner !== account) throw Error("account changed")
    s.clear()
    if (!logout) {
      epoch = newCacheEpoch()
      save(s, { owner: account, epoch, entries: [] })
    }
  })
  channel?.postMessage(logout ? "logout" : "clear")
}
export function cacheToken() {
  return generation
}
export async function cached<T>(
  owner: string,
  key: string
): Promise<T | undefined> {
  const token = generation
  if (!owner || owner !== account) return
  return transaction<T | undefined>((s, m, done) => {
    if (
      token !== generation ||
      !epoch ||
      m.owner !== owner ||
      m.epoch !== epoch
    )
      return
    const entry = m.entries.find((e) => e.key === key)
    if (!entry || entry.expires <= Date.now()) return
    const r = s.get(key)
    r.onsuccess = () => {
      if (token === generation) done(r.result)
    }
  }, "readonly").catch(() => undefined)
}
export function usedCacheBytes() {
  const token = generation
  return transaction<number>((_, m, done) => {
    if (
      token !== generation ||
      !epoch ||
      m.owner !== account ||
      m.epoch !== epoch
    )
      return
    const now = Date.now()
    done(m.entries.reduce((n, e) => n + (e.expires > now ? e.size : 0), 0))
  }, "readonly").catch(() => undefined)
}

export function persist(
  owner: string,
  peer: string,
  key: string,
  value: Blob | string,
  expires: number,
  token: number,
  reset = false
) {
  if (!owner || account !== owner || generation !== token) return
  const size = typeof value === "string" ? new Blob([value]).size : value.size
  return transaction<void>((s, m) => {
    if (
      token !== generation ||
      !epoch ||
      owner !== m.owner ||
      epoch !== m.epoch
    )
      return
    prune(s, m, (e) => e.key === key || (reset && e.peer === peer))
    if (size && size <= limit && expires > Date.now()) {
      let total = m.entries.reduce((v, e) => v + e.size, size)
      while (total > limit) {
        const old = m.entries.shift()!
        s.delete(old.key)
        total -= old.size
      }
      s.put(value, key)
      m.entries.push({ key, peer, size, expires })
    }
    save(s, m)
  }).catch(() => {})
}
export function forgetPeer(owner: string, peer: string) {
  return persist(owner, peer, "page:" + peer, "", 0, generation, true)
}
type TimedNote = { time: number; mime: string; text: string }
export function localDeadline(n: TimedNote) {
  return n.time + (n.mime ? mediaAge : textAge)
}

// Cache generations also run on HTTP test origins, where randomUUID is absent.
function newCacheEpoch() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("")
}
