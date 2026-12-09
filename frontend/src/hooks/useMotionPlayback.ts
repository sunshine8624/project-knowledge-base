import { useEffect, useRef, useState } from 'react'

export function useReducedMotion() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return reduced
}

/** Only advance a demonstration while it is visible and the user allows motion. */
export function useMotionPlayback(count: number, interval = 2600, autoPlay = true) {
  const ref = useRef<HTMLElement>(null)
  const reducedMotion = useReducedMotion()
  const [requested, setRequested] = useState(autoPlay)
  const [step, setStep] = useState(0)
  const [visible, setVisible] = useState(false)
  const [pageVisible, setPageVisible] = useState(!document.hidden)
  const index = count > 0 ? Math.min(step, count - 1) : 0
  const playing = requested && visible && pageVisible && !reducedMotion && count > 1

  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .12 })
    if (ref.current) observer.observe(ref.current)
    const onVisibility = () => setPageVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', onVisibility) }
  }, [])
  useEffect(() => {
    if (!playing) return
    const timer = window.setTimeout(() => setStep(current => (current + 1) % count), interval)
    return () => window.clearTimeout(timer)
  }, [playing, step, count, interval])

  return { ref, step: index, playing, requested, reducedMotion,
    toggle: () => setRequested(value => !value),
    select: (next: number) => { setRequested(false); setStep(Math.max(0, Math.min(next, count - 1))) },
    restart: () => { setStep(0); setRequested(true) },
  }
}
