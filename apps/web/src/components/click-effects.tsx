'use client'

import { useEffect, useRef, useState } from 'react'

type TapBurst = {
  id: number
  x: number
  y: number
  angle: number
}

const ANGLES = [18, 57, 31, 74, 12, 46, 82, 25]
const MAX_BURSTS = 10
const DURATION_MS = 540

/**
 * Лёгкий тактильный отклик при клике по экрану: тонкое расходящееся кольцо
 * и 4 геометрических штриха в акценте активной темы. Не перехватывает клики
 * и автоматически отключается при prefers-reduced-motion: reduce.
 */
export function ClickEffects() {
  const [bursts, setBursts] = useState<TapBurst[]>([])
  const seq = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    const onPointerDown = (event: PointerEvent) => {
      if (reduced.matches || event.button > 0) return
      const id = ++seq.current
      const burst: TapBurst = {
        id,
        x: event.clientX,
        y: event.clientY,
        angle: ANGLES[id % ANGLES.length],
      }
      setBursts((prev) => [...prev.slice(-(MAX_BURSTS - 1)), burst])
      const timer = window.setTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== id))
      }, DURATION_MS)
      timers.current.push(timer)
    }

    window.addEventListener('pointerdown', onPointerDown, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown)
      for (const timer of timers.current) window.clearTimeout(timer)
      timers.current = []
    }
  }, [])

  if (!bursts.length) return null

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
      {bursts.map((burst) => (
        <span
          key={burst.id}
          className="tap-burst"
          style={{ left: burst.x, top: burst.y }}
        >
          <span className="tap-ring" />
          <span className="tap-ring-echo" />
          <span className="tap-dot" />
          {[0, 90, 180, 270].map((offset) => (
            <span
              key={offset}
              className="tap-tick"
              style={{ ['--tap-deg' as string]: `${burst.angle + offset}deg` }}
            />
          ))}
        </span>
      ))}
    </div>
  )
}
