import { useEffect, useState } from 'react'

export default function GuideReadingProgress({ chapter }: { chapter: string }) {
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const main = document.querySelector('.guide-main')
        if (!main) return
        const rect = main.getBoundingClientRect()
        const available = Math.max(1, rect.height - window.innerHeight + 72)
        setProgress(Math.max(0, Math.min(100, -rect.top / available * 100)))
      })
    }
    const main = document.querySelector('.guide-main')
    const observer = new ResizeObserver(update)
    if (main) observer.observe(main)
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener('scroll', update); window.removeEventListener('resize', update) }
  }, [chapter])
  return <div className="guide-reading-progress" role="progressbar" aria-label="本章阅读进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress)}><span style={{ transform: `scaleX(${progress / 100})` }} /></div>
}
