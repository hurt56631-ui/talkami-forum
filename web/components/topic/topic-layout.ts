// Do not guess the height of mixed text, Burmese and photo posts. First lay
// out real rows so the router can restore the document scroll position. Only
// then let the browser skip offscreen contents, keeping links and state alive.
export function createTopicLayout() {
  const widths = new Map<HTMLElement, number>()
  let observer: ResizeObserver | undefined

  function reset(row:HTMLElement) {
    row.style.removeProperty("content-visibility")
    row.style.removeProperty("contain-intrinsic-height")
  }
  function watch(row:HTMLElement) {
    if (typeof ResizeObserver === "undefined" ||
        !("contentVisibility" in row.style) || !("containIntrinsicHeight" in row.style)) return
    if (!observer) observer = new ResizeObserver(entries=>{
      for (const entry of entries) {
        const el=entry.target as HTMLElement
        const previous=widths.get(el)
        if (previous===undefined) continue
        const {width,height}=entry.contentRect
        // A cached offscreen height is invalid after orientation/layout changes.
        // Reset containment and measure the actual row on the next frame.
        if (previous && width!==previous) {
          reset(el)
          widths.set(el,0)
          continue
        }
        if (!width || !height) continue
        const size="auto "+height+"px"
        if (el.style.containIntrinsicHeight!==size) el.style.containIntrinsicHeight=size
        if (el.style.contentVisibility!=="auto") el.style.contentVisibility="auto"
        widths.set(el,width)
      }
    })
    widths.set(row,0)
    observer.observe(row)
    return ()=>{
      widths.delete(row)
      observer?.unobserve(row)
      reset(row)
      if (!widths.size) { observer?.disconnect(); observer=undefined }
    }
  }
  return {watch}
}
