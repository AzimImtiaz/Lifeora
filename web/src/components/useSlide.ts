import { useEffect } from 'react'

/** Far enough and clearly sideways, so that scrolling a page never turns it. */
const DISTANCE = 60
const STEEPNESS = 2
const LONGEST = 800
/** Android's own back gesture starts at the edge of the screen. */
const EDGE = 24

/** Places where a finger moving sideways already means something, or where typed text could be lost. */
function taken(target: EventTarget | null) {
  if (document.querySelector('[role="dialog"], dialog[open]') || document.activeElement?.matches('input, select, textarea')) return true
  if (!(target instanceof Element) || !target.closest('main') || target.closest('form, input, select, textarea, svg[role], .tabs')) return true
  for (let box: Element | null = target; box && box.tagName !== 'MAIN'; box = box.parentElement) {
    if (box.scrollWidth > box.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(box).overflowX)) return true
  }
  return false
}

/** Tells when a finger slides over the page: 1 for the next one (to the left), -1 for the one before. */
export function useSlide(onSlide: (step: 1 | -1) => void) {
  useEffect(() => {
    let start: { x: number; y: number; at: number } | undefined
    const down = (event: TouchEvent) => {
      const [touch] = event.touches
      start = undefined
      if (!touch || event.touches.length > 1 || touch.clientX < EDGE || touch.clientX > window.innerWidth - EDGE || taken(event.target)) return
      start = { x: touch.clientX, y: touch.clientY, at: event.timeStamp }
    }
    const up = (event: TouchEvent) => {
      const [touch] = event.changedTouches
      const from = start
      start = undefined
      if (!from || !touch || event.timeStamp - from.at > LONGEST) return
      const x = touch.clientX - from.x
      if (Math.abs(x) >= DISTANCE && Math.abs(x) >= STEEPNESS * Math.abs(touch.clientY - from.y)) onSlide(x < 0 ? 1 : -1)
    }
    const stop = () => (start = undefined)
    document.addEventListener('touchstart', down, { passive: true })
    document.addEventListener('touchend', up, { passive: true })
    document.addEventListener('touchcancel', stop)
    return () => {
      document.removeEventListener('touchstart', down)
      document.removeEventListener('touchend', up)
      document.removeEventListener('touchcancel', stop)
    }
  }, [onSlide])
}
