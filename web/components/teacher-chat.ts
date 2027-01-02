// The teacher must work even when the embedded course page cannot boot.
export const gateway = "https://ai-gateway.kilo.ai/api/v1"
export const model = "kilo-auto/free"

export function endpoint(input: string) {
  const url = new URL(input.trim())
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash
  )
    return ""
  return url.href.replace(/\/+$/, "").replace(/\/chat\/completions$/, "")
}

export async function request(
  config: {
    base: string
    model: string
    key: string
    custom: boolean
    stream: boolean
  },
  messages: unknown[],
  signal: AbortSignal,
  update: (text: string) => void
) {
  const headers = new Headers({ "Content-Type": "application/json" })
  if (config.custom && config.key)
    headers.set("Authorization", "Bearer " + config.key)
  const response = await fetch(endpoint(config.base) + "/chat/completions", {
    method: "POST",
    headers,
    signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    referrerPolicy: "no-referrer",
    body: JSON.stringify({
      model: config.model,
      messages,
      stream: config.stream,
      ...(config.custom
        ? {}
        : {
            reasoning: { enabled: false, effort: "none" },
            include_reasoning: false,
          }),
    }),
  })
  if (!response.ok || !response.body) throw Error("Teacher request failed")
  let raw = "",
    text = "",
    done = false,
    finished = false,
    incomplete = false
  function read(data: string) {
    if (!data || done) return
    if (data === "[DONE]") {
      done = true
      return
    }
    const event = JSON.parse(data)
    if (event.error) throw Error("Provider error")
    const choice = event.choices?.[0]
    if (!choice) return
    if (choice.finish_reason) {
      finished = true
      incomplete = choice.finish_reason === "length"
    }
    const part = choice.delta?.content ?? choice.message?.content
    if (!part) return
    raw +=
      typeof part === "string"
        ? part
        : Array.isArray(part)
          ? part
              .filter((p) => p?.type === "text")
              .map((p) => p.text)
              .join("")
          : ""
    if (raw.length > 200000) throw Error("Response too long")
    let next = raw.trimStart()
    while (next.startsWith("<")) {
      const lower = next.toLowerCase()
      if (
        ["<think>", "<thinking>", "<analysis>"].some((tag) =>
          tag.startsWith(lower)
        )
      )
        return
      const tag = lower.match(/^<(think|thinking|analysis)>/)
      if (!tag) break
      const end = "</" + tag[1] + ">",
        at = lower.indexOf(end)
      if (at < 0) return
      next = next.slice(at + end.length).trimStart()
    }
    if (next.length > 48000) {
      incomplete = true
      done = true
      next = next.slice(0, 48000)
    }
    if (next !== text) {
      text = next
      update(text)
    }
  }
  if (response.headers.get("content-type")?.includes("text/event-stream")) {
    const reader = response.body.getReader(),
      decoder = new TextDecoder()
    let pending = ""
    try {
      while (!done) {
        const chunk = await reader.read()
        pending += decoder.decode(chunk.value, { stream: !chunk.done })
        const frames = pending.split(/\r?\n\r?\n/)
        pending = chunk.done ? "" : frames.pop()!
        for (const frame of frames)
          read(
            frame
              .split(/\r?\n/)
              .filter((s) => s.startsWith("data:"))
              .map((s) => s.slice(5))
              .join("\n")
              .trim()
          )
        if (pending.length > 524288) throw Error("Frame too long")
        if (chunk.done) break
      }
    } finally {
      void reader.cancel().catch(() => {})
    }
    if (!done && !finished) throw Error("Interrupted stream")
  } else read(await response.text())
  if (!text.trim()) throw Error("Empty response")
  return { text, incomplete }
}
