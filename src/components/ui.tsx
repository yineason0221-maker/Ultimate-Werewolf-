import QRCode from 'qrcode'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Team } from '../types'
import { TEAM_LABEL } from '../data/roles'

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title?: string
  onClose: () => void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          {title && <h3>{title}</h3>}
          <button className="icon-btn" onClick={onClose} aria-label="關閉">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="toast" role="status">
      {message}
    </div>
  )
}

export function QrCode({ text, size = 168 }: { text: string; size?: number }) {
  const [src, setSrc] = useState('')
  useEffect(() => {
    let alive = true
    QRCode.toDataURL(text, {
      width: size * 2,
      margin: 1,
      color: { dark: '#000000', light: '#ffffff' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (alive) setSrc(url)
      })
      .catch(() => setSrc(''))
    return () => {
      alive = false
    }
  }, [text, size])

  if (!src) return <div className="qr-placeholder" style={{ width: size, height: size }} />
  return <img className="qr" src={src} width={size} height={size} alt="房間 QR Code" />
}

export function TeamBadge({ team }: { team: Team | 'special' | 'title' }) {
  const label =
    team === 'special' ? '特殊身分' : team === 'title' ? '遊戲職位' : TEAM_LABEL[team]
  return <span className={`team-badge team-${team}`}>{label}</span>
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      className={`toggle-row ${checked ? 'on' : ''}`}
      onClick={() => !disabled && onChange(!checked)}
      disabled={disabled}
    >
      <span>{label}</span>
      <span className="switch" aria-hidden>
        <span className="knob" />
      </span>
    </button>
  )
}

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 20,
  disabled,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  disabled?: boolean
}) {
  return (
    <div className="stepper">
      <button
        type="button"
        className="step-btn"
        onClick={() => onChange(Math.max(min, value - 1))}
        disabled={disabled || value <= min}
      >
        −
      </button>
      <span className="step-value">{value}</span>
      <button
        type="button"
        className="step-btn"
        onClick={() => onChange(Math.min(max, value + 1))}
        disabled={disabled || value >= max}
      >
        +
      </button>
    </div>
  )
}

export function useCopy() {
  const [copied, setCopied] = useState(false)
  const timer = useRef<number | null>(null)
  const copy = (text: string) => {
    const done = () => {
      setCopied(true)
      if (timer.current) window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setCopied(false), 1600)
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopy(text, done))
    } else {
      fallbackCopy(text, done)
    }
  }
  return { copied, copy }
}

function fallbackCopy(text: string, done: () => void) {
  try {
    const el = document.createElement('textarea')
    el.value = text
    el.style.position = 'fixed'
    el.style.opacity = '0'
    document.body.appendChild(el)
    el.select()
    document.execCommand('copy')
    document.body.removeChild(el)
    done()
  } catch {
    /* noop */
  }
}
