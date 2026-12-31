import { useLayoutEffect, useRef, type ReactNode } from 'react'

const SMALLEST_PX = 4

/**
 * Shows its content as large as the window suggests, and smaller if it would
 * not fit: a projector cannot be scrolled. Everything inside is sized in `em`.
 */
export function Fit({ zoom, scale = 1, className = '', children }: {
  zoom: number
  scale?: number
  className?: string
  children: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const outer = box.current!
    const inner = content.current!
    const fit = () => {
      const fits = (px: number) => {
        inner.style.fontSize = `${px}px`
        return inner.scrollHeight <= outer.clientHeight && inner.scrollWidth <= inner.clientWidth
      }
      let high = Math.min(window.innerWidth / 32, window.innerHeight / 22) * 1.15 ** zoom * scale
      if (fits(high)) return
      let low = SMALLEST_PX
      for (let i = 0; i < 9; i++) {
        const middle = (low + high) / 2
        if (fits(middle)) low = middle
        else high = middle
      }
      inner.style.fontSize = `${low}px`
    }
    fit()

    const resized = new ResizeObserver(fit)
    resized.observe(outer)
    // Formatted text and images arrive after the first paint.
    const changed = new MutationObserver(fit)
    changed.observe(inner, { subtree: true, childList: true, characterData: true })
    inner.addEventListener('load', fit, true)
    document.fonts.addEventListener('loadingdone', fit)
    return () => {
      resized.disconnect()
      changed.disconnect()
      inner.removeEventListener('load', fit, true)
      document.fonts.removeEventListener('loadingdone', fit)
    }
  }, [zoom, scale])

  return (
    <div ref={box} className={`flex min-h-0 min-w-0 flex-col justify-center overflow-hidden ${className}`}>
      <div ref={content} data-fit className="w-full shrink-0">
        {children}
      </div>
    </div>
  )
}
