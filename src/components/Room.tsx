import { useState } from 'react'
import { useAutoSpeak, useSpeech, type Theme } from '../hooks'
import { phaseLabel } from '../game/engine'
import type { RoomApi } from '../net/useRoom'
import { GameScreen } from './Game'
import { Lobby } from './Lobby'
import { ThemeButton } from './Landing'
import { Toast, useCopy } from './ui'

export function Room({
  room,
  theme,
  onToggleTheme,
}: {
  room: RoomApi
  theme: Theme
  onToggleTheme: () => void
}) {
  const voice = useSpeech()
  const { copied, copy } = useCopy()
  const [leaving, setLeaving] = useState(false)
  const view = room.view
  const isHost = !!view?.you?.isAdmin
  useAutoSpeak(isHost && voice.enabled, view?.broadcasts ?? [], voice.speak)

  if (!view) {
    return (
      <div className="connecting-screen">
        <div className="loader-moon" />
        <h2>正在連線…</h2>
        <p className="muted">
          {room.status === 'connecting' ? '正在連線到遊戲伺服器，請稍候。' : '等待房間資訊。'}
        </p>
        {room.error && <p className="warn">{room.error}</p>}
        <button className="btn btn-ghost" onClick={room.leave}>
          回到大廳
        </button>
      </div>
    )
  }

  return (
    <div className="room">
      <header className="room-bar">
        <div className="room-brand">
          <span className="room-logo">🐺</span>
          <span className="room-brand-text">
            ULTIMATE WEREWOLF
            <em>終極狼人殺</em>
          </span>
        </div>

        <div className="room-meta">
          <button className="code-chip" onClick={() => copy(view.code)} title="複製房間代碼">
            <span className="code-label">房號</span>
            {view.code}
            <span className="copy-icon">{copied ? '✓' : '⧉'}</span>
          </button>
          <span className={`phase-chip phase-${view.phase}`}>{phaseLabel(view.phase, view.day)}</span>
        </div>

        <div className="top-actions">
          {isHost && (
            <button
              className={`icon-btn voice-btn ${voice.enabled ? 'on' : ''}`}
              onClick={voice.toggle}
              title="切換房主裝置上的法官語音"
              disabled={!voice.supported}
            >
              {voice.enabled ? '🔊' : '🔇'}
            </button>
          )}
          <ThemeButton theme={theme} onToggle={onToggleTheme} />
          <button className="icon-btn leave-btn" onClick={() => setLeaving(true)} title="離開房間">
            離開
          </button>
        </div>
      </header>

      {view.phase === 'lobby' ? (
        <Lobby view={view} send={room.send} isHost={isHost} />
      ) : (
        <GameScreen view={view} send={room.send} voice={voice} />
      )}

      {leaving && (
        <div className="modal-overlay" onClick={() => setLeaving(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>離開房間？</h3>
              <button className="icon-btn" onClick={() => setLeaving(false)}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <p className="muted">
                {isHost
                  ? '你是房主，離開會立即結束房間並移除所有玩家。'
                  : '遊戲由伺服器主持，離開後座位仍會保留；用同一個瀏覽器重新整理即可回到原位。'}
              </p>
              <div className="row-actions">
                <button className="btn btn-danger" onClick={room.leave}>
                  {isHost ? '結束房間並離開' : '確認離開'}
                </button>
                <button className="btn btn-ghost" onClick={() => setLeaving(false)}>
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Toast message={room.error} />
      {room.status === 'error' && (
        <div className="retry-bar">
          <span>{room.error ?? '連線中斷'}</span>
          <button className="btn btn-small" onClick={room.retry}>
            重新連線
          </button>
        </div>
      )}
    </div>
  )
}
