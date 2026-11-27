import { useState } from 'react'
import { APP_NAME, APP_NAME_ZH, REPO_URL } from '../config'
import { usePersistentName, type Theme } from '../hooks'
import type { RoomApi } from '../net/useRoom'
import { Toast } from './ui'

export function ThemeButton({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  return (
    <button className="icon-btn theme-btn" onClick={onToggle} title="切換亮色／暗色模式">
      {theme === 'dark' ? '☾ 暗色' : '☀ 亮色'}
    </button>
  )
}

export function Landing({
  room,
  theme,
  onToggleTheme,
  onCodex,
}: {
  room: RoomApi
  theme: Theme
  onToggleTheme: () => void
  onCodex: () => void
}) {
  const [name, setName] = usePersistentName()
  const [code, setCode] = useState(() => {
    try {
      return (new URLSearchParams(window.location.search).get('room') ?? '').toUpperCase()
    } catch {
      return ''
    }
  })
  const busy = room.status === 'connecting'

  const create = () => {
    if (!name.trim()) return
    room.createRoom(name.trim())
  }
  const join = () => {
    if (!name.trim() || code.trim().length < 3) return
    room.joinRoom(code.trim().toUpperCase(), name.trim())
  }

  return (
    <div className="landing">
      <div className="moon" aria-hidden>
        <div className="moon-core" />
      </div>
      <div className="stars" aria-hidden />

      <header className="landing-top">
        <div className="brand">
          <span className="brand-mark">🐺</span>
          <span className="brand-text">
            {APP_NAME}
            <em>{APP_NAME_ZH}</em>
          </span>
        </div>
        <div className="top-actions">
          <button className="btn btn-ghost" onClick={onCodex}>
            角色圖鑑
          </button>
          <ThemeButton theme={theme} onToggle={onToggleTheme} />
        </div>
      </header>

      <main className="landing-main">
        <p className="eyebrow">天黑請閉眼 · 手機即玩 · 真人同樂</p>
        <h1 className="landing-title">{APP_NAME_ZH}</h1>
        <p className="landing-sub">
          系統法官全程引導，夜晚睜眼用手機行動，白天在聊天室討論、發起投票。
          <br />
          建立房間，把代碼或 QR Code 分享給朋友，就能開始。
        </p>

        {!room.configured && (
          <div className="notice-card setup-warn">
            <h3>尚未連接 Supabase</h3>
            <p>
              這個版本由 Supabase 伺服器主持遊戲，房主不需要開著分頁。請先完成三件事：
            </p>
            <ol>
              <li>
                建立 Supabase 專案，在 SQL Editor 執行 <code>supabase/migrations</code> 的初始化 SQL。
              </li>
              <li>
                開啟 Authentication → Anonymous sign-ins，並部署 <code>game</code> Edge Function。
              </li>
              <li>
                在 <code>.env</code> 填入 <code>VITE_SUPABASE_URL</code> 與{' '}
                <code>VITE_SUPABASE_ANON_KEY</code>，重新啟動 dev server。
              </li>
            </ol>
            <p className="muted">詳細步驟見 README 的「Supabase 設定」章節。</p>
          </div>
        )}

        <div className="landing-cards">
          <section className="card hero-card">
            <h2>建立新房間</h2>
            <p className="muted">你會成為玩家兼房主，可以設定規則並控制法官；法官語音只在你的裝置播放。</p>
            <label className="field">
              <span>你的名字</span>
              <input
                value={name}
                maxLength={12}
                placeholder="例如：阿明"
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && create()}
              />
            </label>
            <button className="btn btn-primary btn-block" onClick={create} disabled={busy || !name.trim()}>
              {busy ? '連線中…' : '建立房間'}
            </button>
          </section>

          <section className="card hero-card">
            <h2>加入房間</h2>
            <p className="muted">輸入房主提供的 5 位房間代碼，或直接掃描 QR Code 開啟連結。</p>
            <label className="field">
              <span>你的名字</span>
              <input
                value={name}
                maxLength={12}
                placeholder="例如：小美"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label className="field">
              <span>房間代碼</span>
              <input
                value={code}
                maxLength={8}
                placeholder="ABCDE"
                className="code-input"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                onKeyDown={(e) => e.key === 'Enter' && join()}
              />
            </label>
            <button
              className="btn btn-block"
              onClick={join}
              disabled={busy || !name.trim() || code.trim().length < 3}
            >
              {busy ? '連線中…' : '加入房間'}
            </button>
          </section>
        </div>

        <section className="feature-strip">
          <div>
            <strong>🎙 系統法官</strong>
            <span>自動旁白＋語音朗讀，也能即時廣播。</span>
          </div>
          <div>
            <strong>🌙 夜晚行動</strong>
            <span>預言家查驗、女巫用藥、狼人共同狩獵。</span>
          </div>
          <div>
            <strong>🗳 白天流程</strong>
            <span>討論聊天室、警長選舉、放逐投票與結果。</span>
          </div>
          <div>
            <strong>📖 133 角色圖鑑</strong>
            <span>技能說明、注意事項與可遊玩角色規則。</span>
          </div>
        </section>

        <section className="howto">
          <h2>怎麼玩</h2>
          <ol>
            <li>
              <b>房主開房</b>：選擇板子（角色組合）、設定討論與行動時間，按開始。
            </li>
            <li>
              <b>玩家加入</b>：輸入代碼或掃 QR Code，輸入名字即可入座；重新整理也能用同一裝置回到座位。
            </li>
            <li>
              <b>夜晚</b>：系統法官依序點名，角色的手機畫面會出現行動按鈕，其他人請閉眼等待。
            </li>
            <li>
              <b>白天</b>：天亮公布死亡、開放討論聊天室，接著投票放逐；死亡玩家可在亡者頻道繼續圍觀。
            </li>
            <li>
              <b>勝利</b>：狼人全滅好人勝；好人與第三方全滅狼人勝（單純人數相等不算勝利）；小丑被放逐、情侶活到最後也有獨立勝利。
            </li>
          </ol>
        </section>

        <section className="notice-card">
          <h3>房主小提醒</h3>
          <ul>
            <li>遊戲由 Supabase 伺服器主持：房主關閉分頁後房間仍在，流程由伺服器計時推進。</li>
            <li>本遊戲所有玩家都是真人，沒有 AI 玩家；未連線的座位會保留，可以重新整理回到原位。</li>
            <li>角色、勝負與流程規則以「角色圖鑑」內的說明為準；不同版本狼人殺規則略有差異。</li>
          </ul>
        </section>
      </main>

      <footer className="landing-foot">
        <span>
          {APP_NAME} · {APP_NAME_ZH}
        </span>
        <a href={REPO_URL} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </footer>

      <Toast message={room.error} />
      {room.status === 'error' && (
        <div className="retry-bar">
          <span>{room.error}</span>
          <button className="btn btn-small" onClick={room.retry}>
            重新嘗試
          </button>
        </div>
      )}
    </div>
  )
}
