import { useMemo } from 'react'
import type { ClientState, GameConfig, Intent, RoleId } from '../types'
import { ROLE_LIST, PRESETS } from '../data/roles'
import { QrCode, Stepper, Toggle, useCopy } from './ui'

const GROUPS = [
  { team: 'wolf' as const, label: '狼人陣營' },
  { team: 'good' as const, label: '好人陣營' },
  { team: 'third' as const, label: '第三方' },
]

export function Lobby({
  view,
  send,
  isHost,
}: {
  view: ClientState
  send: (i: Intent) => void
  isHost: boolean
}) {
  const { copied, copy } = useCopy()
  const me = view.you
  const isAdmin = !!me?.isAdmin

  const url = useMemo(() => {
    try {
      return `${window.location.origin}${window.location.pathname}?room=${view.code}`
    } catch {
      return view.code
    }
  }, [view.code])

  const assigned = useMemo(
    () => Object.values(view.config.roleCounts).reduce((a, b) => a + (b ?? 0), 0),
    [view.config.roleCounts],
  )
  const players = view.players.length
  const hasWolf = ROLE_LIST.some(
    (r) => r.team === 'wolf' && (view.config.roleCounts[r.id] ?? 0) > 0,
  )

  const setRole = (role: RoleId, count: number) => {
    const counts = { ...view.config.roleCounts, [role]: count }
    send({ t: 'config', config: { roleCounts: counts } })
  }

  const setConfig = (patch: Partial<GameConfig>) => send({ t: 'config', config: patch })

  const applyPreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id)
    if (preset) send({ t: 'config', config: { roleCounts: { ...preset.counts } } })
  }

  return (
    <div className="lobby">
      <div className="lobby-left">
        <section className="card invite-card">
          <div className="invite-head">
            <div>
              <p className="eyebrow">ROOM CODE</p>
              <div className="room-code">{view.code}</div>
              <p className="muted">
                {players} 位玩家已入座 · 玩家人數不限
              </p>
            </div>
            <QrCode text={url} size={150} />
          </div>
          <div className="invite-actions">
            <button className="btn" onClick={() => copy(view.code)}>
              {copied ? '已複製！' : '複製代碼'}
            </button>
            <button className="btn btn-ghost" onClick={() => copy(url)}>
              複製邀請連結
            </button>
          </div>
          <p className="invite-hint">
            朋友用手機掃 QR Code，或到大廳輸入代碼即可加入。遊戲開始後仍可用同一裝置重新整理回到座位。
          </p>
        </section>

        <section className="card players-card">
          <div className="section-head">
            <h2>玩家座位</h2>
            <span className="muted">{players} 人</span>
          </div>
          <ul className="seat-list">
            {view.players.map((p, i) => (
              <li key={p.id} className="seat-row">
                <span className="seat-num">{String(i + 1).padStart(2, '0')}</span>
                <span className={`seat-dot ${p.connected ? 'online' : 'offline'}`} />
                <span className="seat-name">
                  {p.name}
                  {p.isAdmin && <span className="mini-badge">房主</span>}
                  {p.id === me?.id && <span className="mini-badge you">你</span>}
                </span>
                {!p.connected && <span className="muted small">離線</span>}
                {isAdmin && !p.isAdmin && (
                  <button
                    className="link-btn danger"
                    onClick={() => send({ t: 'kick', target: p.id })}
                  >
                    移除
                  </button>
                )}
              </li>
            ))}
          </ul>
          <div className="role-summary">
            {GROUPS.map((g) => (
              <div key={g.team} className={`summary-row team-${g.team}`}>
                <span>{g.label}</span>
                <span>{ROLE_LIST.filter((r) => r.team === g.team).reduce((a, r) => a + (view.config.roleCounts[r.id] ?? 0), 0)} 位</span>
              </div>
            ))}
            <div className="summary-row">
              <span>尚未分配（自動補平民）</span>
              <span>{Math.max(0, players - assigned)} 位</span>
            </div>
          </div>
        </section>
      </div>

      <section className="card config-card">
        <div className="section-head">
          <h2>房間設定</h2>
          {!isHost && <span className="muted">由房主設定</span>}
        </div>

        <p className="config-label">快速板子</p>
        <div className="preset-row">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              className="preset"
              disabled={!isAdmin}
              title={p.desc}
              onClick={() => applyPreset(p.id)}
            >
              <b>{p.name}</b>
              <span>{Object.values(p.counts).reduce((a, b) => a + (b ?? 0), 0)} 人</span>
            </button>
          ))}
        </div>

        <div className="role-config">
          {GROUPS.map((g) => (
            <div key={g.team} className="role-group">
              <p className={`role-group-title team-${g.team}`}>{g.label}</p>
              {ROLE_LIST.filter((r) => r.team === g.team).map((r) => {
                const count = view.config.roleCounts[r.id] ?? 0
                return (
                  <div key={r.id} className={`role-row ${count > 0 ? 'picked' : ''}`}>
                    <div className="role-row-main">
                      <span className="role-name">{r.name}</span>
                      <span className="role-skill">{r.skill}</span>
                    </div>
                    {isAdmin ? (
                      <Stepper value={count} onChange={(v) => setRole(r.id, v)} min={0} max={players} />
                    ) : (
                      <span className="role-count">×{count}</span>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        <p className="config-label">時間設定（秒）</p>
        <div className="time-grid">
          {(
            [
              ['revealSeconds', '確認角色'],
              ['stepSeconds', '夜間每步'],
              ['dawnSeconds', '天亮公布'],
              ['discussSeconds', '白天討論'],
              ['voteSeconds', '投票'],
              ['shotSeconds', '開槍'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="time-field">
              <span>{label}</span>
              <input
                type="number"
                min={5}
                max={1800}
                step={5}
                value={view.config[key]}
                disabled={!isAdmin}
                onChange={(e) => setConfig({ [key]: Number(e.target.value) } as Partial<GameConfig>)}
              />
            </label>
          ))}
        </div>

        <div className="toggle-list">
          <Toggle
            label="啟用警長（第一天投票選出，1.5 票）"
            checked={view.config.sheriff}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ sheriff: v })}
          />
          <Toggle
            label="女巫可以自救"
            checked={view.config.witchSelfSave}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ witchSelfSave: v })}
          />
          <Toggle
            label="自動推進流程（關閉時由房主手動按下一步）"
            checked={view.config.autoAdvance}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ autoAdvance: v })}
          />
          <Toggle
            label="公布死者角色"
            checked={view.config.revealDeathRole}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ revealDeathRole: v })}
          />
        </div>

        <div className="start-box">
          <div className="start-info">
            <p>
              角色 {assigned} / 玩家 {players}
              {assigned < players && ` · 不足 ${players - assigned} 位會自動補平民`}
            </p>
            {!hasWolf && <p className="warn">至少需要一名狼人陣營角色。</p>}
            {players < 4 && <p className="warn">至少需要 4 位玩家才能開始。</p>}
            {assigned > players && <p className="warn">角色數量超過玩家數量，請減少角色。</p>}
          </div>
          {isAdmin ? (
            <button
              className="btn btn-primary btn-block"
              disabled={players < 4 || assigned > players || !hasWolf}
              onClick={() => send({ t: 'start' })}
            >
              開始遊戲
            </button>
          ) : (
            <p className="waiting-start">等待房主開始遊戲…</p>
          )}
        </div>
      </section>
    </div>
  )
}
