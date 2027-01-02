// Use the translator's TinyASR worker and its shared model cache.
export function microphone(
  idle: { current: Worker | null },
  signal: AbortSignal,
  myanmar: boolean,
  handsFree: boolean,
  status: (s: string) => void,
  setStop: (f: () => void) => void,
  level?: (rms: number) => void
) {
  return new Promise<string>((resolve, reject) => {
    const file = myanmar ? "my" : "zh",
      lang = myanmar ? "my" : "zh-Hans"
    const worker =
      idle.current ??
      new Worker(new URL("./tiny-asr.worker.js", import.meta.url), {
        type: "module",
      })
    idle.current = null
    let stream: MediaStream | undefined,
      ctx: AudioContext | undefined,
      timer = 0,
      closed = false
    function cleanup(reuse = false) {
      closed = true
      signal.removeEventListener("abort", fail)
      worker.onmessage = null
      worker.onerror = null
      if (reuse && handsFree) idle.current = worker
      else worker.terminate()
      clearInterval(timer)
      stream?.getTracks().forEach((t) => t.stop())
      void ctx?.close()
    }
    function fail() {
      cleanup()
      reject(Error())
    }
    signal.addEventListener("abort", fail, { once: true })
    worker.onerror = fail
    worker.onmessage = async ({ data }) => {
      if (data.error) return fail()
      if (data.progress) return status(data.progress)
      if ("text" in data) {
        cleanup(true)
        resolve(data.text.trim())
        return
      }
      if (!data.ready || closed) return
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        })
        if (closed) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        const recorder = new MediaRecorder(stream),
          chunks: Blob[] = []
        recorder.ondataavailable = (e) => chunks.push(e.data)
        recorder.onerror = fail
        recorder.onstop = async () => {
          if (closed) return
          clearInterval(timer)
          stream?.getTracks().forEach((t) => t.stop())
          status("recognize")
          try {
            const audio = await new OfflineAudioContext(
              1,
              1,
              16000
            ).decodeAudioData(await new Blob(chunks).arrayBuffer())
            const pcm = audio.getChannelData(0).slice()
            if (!closed) worker.postMessage({ file, lang, pcm }, [pcm.buffer])
          } catch {
            fail()
          }
        }
        const stop = () => {
          if (recorder.state === "recording") recorder.stop()
        }
        setStop(stop)
        let analyser: AnalyserNode | undefined
        if (handsFree) {
          ctx = new AudioContext()
          analyser = ctx.createAnalyser()
          analyser.fftSize = 1024
          ctx.createMediaStreamSource(stream).connect(analyser)
        }
        const samples = new Float32Array(1024)
        let loud = 0,
          last = 0
        const start = Date.now()
        recorder.start()
        status("listen")
        timer = window.setInterval(() => {
          const now = Date.now()
          if (analyser) {
            analyser.getFloatTimeDomainData(samples)
            const energy =
              samples.reduce((n, v) => n + v * v, 0) / samples.length
            level?.(Math.sqrt(energy))
            if (energy > 0.00035) {
              last = now
              loud++
            }
            if (loud >= 3 && now - last > 1050) stop()
          }
          if (now - start > 30000) stop()
        }, 80)
      } catch {
        fail()
      }
    }
    worker.postMessage({ file })
  })
}
