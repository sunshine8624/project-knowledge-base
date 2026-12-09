import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useReducedMotion } from '../../hooks/useMotionPlayback'

export default function MotionEffects() {
  const { pathname } = useLocation()
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    const selector = '.workspace-card, .guide-figure, .guide-chapter-heading, .guide-article > h2, .guide-lab, .guide-progress-map'
    const pending = new Set<Element>()
    const intersection = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return
        entry.target.setAttribute('data-motion-reveal', 'visible')
        intersection.unobserve(entry.target)
      })
    }, { threshold: .05 })
    const observe = (element: Element) => {
      if (pending.has(element)) return
      pending.add(element)
      element.setAttribute('data-motion-reveal', 'ready')
      intersection.observe(element)
    }
    document.querySelectorAll(selector).forEach(observe)
    const mutation = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (!(node instanceof Element)) return
      if (node.matches(selector)) observe(node)
      node.querySelectorAll(selector).forEach(observe)
    })))
    const root = document.getElementById('root')
    if (root) mutation.observe(root, { childList: true, subtree: true })
    return () => { mutation.disconnect(); intersection.disconnect(); pending.forEach(element => element.removeAttribute('data-motion-reveal')) }
  }, [pathname, reduced])
  return null
}
