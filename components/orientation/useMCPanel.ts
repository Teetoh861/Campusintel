'use client'
import { useEffect, useState } from 'react'

const KEY = 'orientation-mc-panel'
/** A laptop preference, independent of the event and every student projection. */
export function useMCPanel(): [boolean, () => void] {
  const [enabled, setEnabled] = useState(true)
  useEffect(() => {
    try {
      const stored = localStorage.getItem(KEY)
      if (stored === 'on' || stored === 'off') setEnabled(stored === 'on')
    } catch { /* The panel still works when storage is unavailable. */ }
  }, [])
  function toggle() {
    const next = !enabled
    setEnabled(next)
    try { localStorage.setItem(KEY, next ? 'on' : 'off') } catch { /* Remembering is optional. */ }
  }
  return [enabled, toggle]
}
