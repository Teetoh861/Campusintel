'use client'

import { useEffect, useState } from 'react'
import type { RefObject } from 'react'

/** Track whether the inline trigger is off screen; null means its visibility is not known yet. */
export function useOffscreen(target: RefObject<HTMLElement | null>): boolean | null {
  const [offscreen, setOffscreen] = useState<boolean | null>(null)
  useEffect(() => {
    const button = target.current
    if (!button || typeof IntersectionObserver === 'undefined') return
    let observer: IntersectionObserver | undefined
    const observe = () => {
      observer?.disconnect()
      const headerHeight = getComputedStyle(document.documentElement).getPropertyValue('--student-header-height').trim() || '0px'
      observer = new IntersectionObserver(([entry]) => {
        if (entry) setOffscreen(!entry.isIntersecting)
      }, { rootMargin: `-${headerHeight} 0px 0px 0px` })
      observer.observe(button)
    }
    observe()
    window.addEventListener('resize', observe)
    return () => { observer?.disconnect(); window.removeEventListener('resize', observe) }
  }, [target])
  return offscreen
}
