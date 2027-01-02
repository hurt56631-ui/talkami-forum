type Voice = {
  play(text: string): { done: Promise<boolean>; cancel: () => void }
}

// Updates contain the entire visible response. Commit only complete sentences
// until the final update, then flush the remainder exactly once.
export function speechQueue(
  engine: Voice,
  signal: AbortSignal,
  speaking: () => void
) {
  let committed = "",
    tail = Promise.resolve(true),
    failed = false
  function push(text: string, final = false) {
    if (signal.aborted || failed) return
    if (!text.startsWith(committed)) {
      failed = true
      return
    }
    const pending = text.slice(committed.length)
    const boundary = final ? pending.length : pending.search(/[^。！？!?\n]*$/u)
    const batch = pending.slice(0, boundary)
    committed += batch
    const spoken =
      batch
        .replace(/[*#`]/g, "")
        .split("\n")
        .filter((x) => /[\u3400-\u9fff]/.test(x))
        .join("。") || batch.replace(/[*#`]/g, "")
    for (const part of spoken.match(/[^。！？!?\n]{1,160}[。！？!?]?/gu) ||
      []) {
      if (!part.trim()) continue
      tail = tail
        .then(async (ok) => {
          if (!ok || signal.aborted || failed) return false
          speaking()
          const audio = engine.play(part.trim())
          signal.addEventListener("abort", audio.cancel, { once: true })
          try {
            return await audio.done
          } finally {
            signal.removeEventListener("abort", audio.cancel)
          }
        })
        .catch(() => false)
    }
  }
  return {
    push,
    async finish(text: string) {
      push(text, true)
      return (await tail) && !failed && !signal.aborted
    },
  }
}
