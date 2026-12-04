// Scrollbars appear only while an area is being scrolled (index.css styles
// `.is-scrolling`; otherwise the thumb is transparent). One listener for the
// whole app: scroll events don't bubble, but they reach a capturing listener.
const HIDE_AFTER_MS = 1000

export function installScrollbars() {
  if (typeof document === 'undefined' || window.__sdhScrollbars) return
  window.__sdhScrollbars = true
  const timers = new WeakMap()
  document.addEventListener('scroll', (e) => {
    const el = e.target === document ? document.documentElement : e.target
    if (!(el instanceof Element)) return
    el.classList.add('is-scrolling')
    clearTimeout(timers.get(el))
    timers.set(el, setTimeout(() => el.classList.remove('is-scrolling'), HIDE_AFTER_MS))
  }, { capture: true, passive: true })
}
