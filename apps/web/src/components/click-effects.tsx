'use client'

import { useEffect, useRef, useState } from 'react'

type TapBurst = {
  id: number
  x: number
  y: number
}

const MAX_BURSTS = 10
const DURATION_MS = 520

/**
 * Тактильный отклик клика в стиле Editorial Showroom:
 * мягкая расходящаяся волна и тонкое перекрестие в акценте активной темы.
 * Не мешает кликам и автоматически отключается при prefers-reduced-motion: reduce.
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
      setBursts((prev) => [...prev.slice(-(MAX_BURSTS - 1)), { id, x: event.clientX, y: event.clientY }])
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
        <span key={burst.id} className="tap-burst" style={{ left: burst.x, top: burst.y }}>
          <span className="tap-ring" />
          <span className="tap-ring-echo" />
          <span className="tap-cross-h" />
          <span className="tap-cross-v" />
        </span>
      ))}
    </div>
  )
}
