import { useEffect, useRef, useState } from 'react'
import { useReducedMotion } from '../../hooks/useMotionPlayback'

export default function AnimatedNumber({ value, decimals = 0 }: { value: number; decimals?: number }) {
  const [display, setDisplay] = useState(0)
  const current = useRef(0)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) { current.current = value; setDisplay(value); return }
    const from = current.current
    const start = performance.now()
    let frame = 0
    const update = (now: number) => {
      const progress = Math.min(1, (now - start) / 800)
      current.current = from + (value - from) * (1 - (1 - progress) ** 3)
      setDisplay(current.current)
      if (progress < 1) frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [value, reduced])
  const format = (number: number) => number.toLocaleString('zh-CN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  return <span className="animated-number" aria-label={format(value)}><span aria-hidden="true">{format(reduced ? value : display)}</span></span>
}
