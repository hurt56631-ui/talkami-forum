// One observer pair per chat, not one pair per message group. The registry is
// lazy (SSR-safe) and releases the native observer when its last group leaves.
export function createChatGroupObservers() {
  const intersections = new Map<Element, (near: boolean) => void>()
  const sizes = new Map<Element, () => void>()
  let intersection: IntersectionObserver | undefined
  let resize: ResizeObserver | undefined

  function watchIntersection(el: Element, callback: (near: boolean) => void) {
    if (typeof IntersectionObserver === "undefined") return () => {}
    if (!intersection) intersection = new IntersectionObserver(entries => {
      for (const entry of entries) intersections.get(entry.target)?.(entry.isIntersecting)
    }, { rootMargin: "800px 0px 800px 0px" })
    intersections.set(el, callback)
    intersection.observe(el)
    return () => {
      if (intersections.get(el) !== callback) return
      intersections.delete(el)
      intersection?.unobserve(el)
      if (!intersections.size) { intersection?.disconnect(); intersection = undefined }
    }
  }

  function watchResize(el: Element, callback: () => void) {
    if (typeof ResizeObserver === "undefined") return () => {}
    if (!resize) resize = new ResizeObserver(entries => {
      for (const entry of entries) sizes.get(entry.target)?.()
    })
    sizes.set(el, callback)
    resize.observe(el)
    return () => {
      if (sizes.get(el) !== callback) return
      sizes.delete(el)
      resize?.unobserve(el)
      if (!sizes.size) { resize?.disconnect(); resize = undefined }
    }
  }

  return { watchIntersection, watchResize }
}
