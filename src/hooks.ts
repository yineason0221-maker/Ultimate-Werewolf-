import { useCallback, useEffect, useRef, useState } from 'react'
import type { Broadcast } from './types'

export type Theme = 'dark' | 'light'

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const saved = localStorage.getItem('uw-theme')
      if (saved === 'light' || saved === 'dark') return saved
    } catch {
      /* noop */
    }
    return 'dark'
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem('uw-theme', theme)
    } catch {
      /* noop */
    }
  }, [theme])

  const toggle = useCallback(() => setTheme((t) => (t === 'dark' ? 'light' : 'dark')), [])
  return { theme, toggle }
}

export function useSpeech() {
  const [enabled, setEnabled] = useState(() => {
    try {
      return localStorage.getItem('uw-voice') !== 'off'
    } catch {
      return true
    }
  })
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window

  const speak = useCallback(
    (text: string) => {
      if (!supported || !text) return
      try {
        window.speechSynthesis.cancel()
        const u = new SpeechSynthesisUtterance(text.replace(/[🐻🌙·｜]/g, ' '))
        u.lang = 'zh-TW'
        u.rate = 1.03
        u.pitch = 0.95
        window.speechSynthesis.speak(u)
      } catch {
        /* noop */
      }
    },
    [supported],
  )

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev
      try {
        localStorage.setItem('uw-voice', next ? 'on' : 'off')
      } catch {
        /* noop */
      }
      if (!next && supported) window.speechSynthesis.cancel()
      return next
    })
  }, [supported])

  return { enabled, toggle, speak, supported }
}

export function useAutoSpeak(enabled: boolean, broadcasts: Broadcast[], speak: (t: string) => void) {
  const lastRef = useRef<string>('')
  useEffect(() => {
    if (!enabled || !broadcasts.length) return
    const latest = broadcasts[broadcasts.length - 1]
    if (lastRef.current === latest.id) return
    lastRef.current = latest.id
    speak(latest.text)
  }, [enabled, broadcasts, speak])
}

export function useNow(interval = 500) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), interval)
    return () => window.clearInterval(t)
  }, [interval])
  return now
}

export function usePersistentName() {
  const [name, setName] = useState(() => {
    try {
      return localStorage.getItem('uw-name') ?? ''
    } catch {
      return ''
    }
  })
  useEffect(() => {
    try {
      if (name) localStorage.setItem('uw-name', name)
    } catch {
      /* noop */
    }
  }, [name])
  return [name, setName] as const
}
