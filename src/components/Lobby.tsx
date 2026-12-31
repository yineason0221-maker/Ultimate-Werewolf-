import { useMemo, useState } from 'react'
import type { ClientState, GameConfig, Intent, RoleId } from '../types'
import { ROLE_LIST, ROLES, TEAM_LABEL, PRESETS } from '../data/roles'
import {
  DEFAULT_NIGHT_ORDER,
  NIGHT_STEP_DEFS,
  NIGHT_STEP_BY_KEY,
  patchFromRuleSet,
  RULE_SETS,
  sanitizeNightOrder,
  type NightStepKey,
} from '../data/ruleSets'
import { QrCode, Stepper, Toggle, useCopy } from './ui'
import { GLOBAL_RULE_OPTIONS, ROLE_VARIANTS, variantFor } from '../data/ruleVariants'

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
  const [roleQuery, setRoleQuery] = useState('')
  const me = view.you
  const isAdmin = !!me?.isAdmin
  const nightOrder = sanitizeNightOrder(view.config.nightOrder ?? DEFAULT_NIGHT_ORDER)

  const url = useMemo(() => {
    try {
      return `${window.location.origin}${window.location.pathname}?room=${view.code}`
    } catch {
      return view.code
    }
  }, [view.code])

  const assigned = useMemo(
    () => Object.values(view.config.roleCounts).reduce<number>((a, b) => a + (b ?? 0), 0),
    [view.config.roleCounts],
  )
  const players = view.players.length
  const hasWolf = ROLE_LIST.some(
    (r) => r.team === 'wolf' && (view.config.roleCounts[r.id] ?? 0) > 0,
  )
  const configuredWolves = ROLE_LIST.filter(
    (r) => r.team === 'wolf' && (view.config.roleCounts[r.id] ?? 0) > 0,
  )

  const setRole = (role: RoleId, count: number) => {
    const counts = { ...view.config.roleCounts, [role]: count }
    send({ t: 'config', config: { roleCounts: counts } })
  }

  const setConfig = (patch: Partial<GameConfig>) => send({ t: 'config', config: patch })

  const moveNightStep = (key: NightStepKey, offset: -1 | 1, visibleKeys: NightStepKey[]) => {
    const visibleIndex = visibleKeys.indexOf(key)
    const adjacentKey = visibleKeys[visibleIndex + offset]
    if (!adjacentKey) return
    const order = [...nightOrder]
    const index = order.indexOf(key)
    if (index < 0) return
    order.splice(index, 1)
    const adjacentIndex = order.indexOf(adjacentKey)
    if (adjacentIndex < 0) return
    const insertIndex = adjacentIndex + (offset > 0 ? 1 : 0)
    order.splice(insertIndex, 0, key)
    setConfig({ nightOrder: order })
  }

  const applyRuleSet = (id: string) => {
    send({ t: 'config', config: patchFromRuleSet(id) })
  }

  const applyPreset = (id: string) => {
    const preset = PRESETS.find((p) => p.id === id)
    if (preset) send({ t: 'config', config: { roleCounts: { ...preset.counts } } })
  }
  const activeRuleSet = RULE_SETS.find((ruleSet) => ruleSet.id === view.config.ruleSetId)
  const filteredRoles = useMemo(() => {
    const query = roleQuery.trim().toLocaleLowerCase()
    if (!query) return ROLE_LIST
    return ROLE_LIST.filter((role) =>
      [role.name, role.skill, role.note].some((text) => text.toLocaleLowerCase().includes(query)),
    )
  }, [roleQuery])
  const orderedNightSteps = nightOrder
    .map((key) => NIGHT_STEP_DEFS.find((step) => step.key === key))
    .filter(
      (step): step is NonNullable<typeof step> =>
        step !== undefined &&
        (step.key === 'wolves' ? hasWolf : !step.role || (view.config.roleCounts[step.role] ?? 0) > 0),
    )
    .map((step) =>
      step.key === 'wolves' && configuredWolves.length
        ? { ...step, label: `狼人狩獵（${configuredWolves.map((role) => role.name).join('、')}）` }
        : step,
    )

  return (
    <div className="lobby">
      <div className="lobby-left">
        <section className="card invite-card">
          <div className="invite-head">
            <div>
              <p className="eyebrow">ROOM CODE</p>
              <div className="room-code">{view.code}</div>
              <p className="muted">
                {players} 位玩家已入座 · 未設房間人數上限（受伺服器方案限制）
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
                <span>{ROLE_LIST.filter((r) => r.team === g.team).reduce<number>((a, r) => a + (view.config.roleCounts[r.id] ?? 0), 0)} 位</span>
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
              <span>{Object.values(p.counts).reduce<number>((a, b) => a + (b ?? 0), 0)} 人</span>
            </button>
          ))}
        </div>

        <label className="rule-set-field">
          <span className="config-label">規則版本</span>
          <select
            value={activeRuleSet?.id ?? 'custom'}
            disabled={!isAdmin}
            onChange={(e) => applyRuleSet(e.target.value)}
          >
            {RULE_SETS.map((ruleSet) => (
              <option key={ruleSet.id} value={ruleSet.id}>
                {ruleSet.name}
              </option>
            ))}
          </select>
          <span className="tiny muted">
            {activeRuleSet?.desc ?? '自訂角色組合與規則。更改角色或規則開關後會切換為自訂。'}
          </span>
        </label>

        <section className="night-order-config">
          <p className="config-label">夜晚行動順序</p>
          <p className="tiny muted">
            預設先第三方、再好人、最後狼人行動；常見角色依守衛 → 狼人 → 女巫 → 預言家排列。狼隊共用狩獵步驟，另有夜技的角色會獨立列出；未配置的角色自動略過。
          </p>
          <ol className="night-order-list">
            {orderedNightSteps.map((step, index) => {
              const team = step.team ?? (step.role ? ROLES[step.role]?.team : undefined)
              return (
                <li key={step.key} className="night-order-row">
                  <span className="night-order-index">{index + 1}</span>
                  <span className={`team-badge team-${team ?? 'good'}`}>
                    {team ? TEAM_LABEL[team] : '特殊'}
                  </span>
                  <span className="night-order-name">
                    {step.label}
                    {step.firstNightOnly && <small>首夜</small>}
                  </span>
                  <div className="night-order-controls">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`將${step.label}提前`}
                      title="提前"
                      disabled={!isAdmin || index === 0}
                      onClick={() =>
                        moveNightStep(
                          step.key,
                          -1,
                          orderedNightSteps.map((item) => item.key),
                        )
                      }
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`將${step.label}延後`}
                      title="延後"
                      disabled={!isAdmin || index === orderedNightSteps.length - 1}
                      onClick={() =>
                        moveNightStep(
                          step.key,
                          1,
                          orderedNightSteps.map((item) => item.key),
                        )
                      }
                    >
                      ↓
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>

        <label className="role-search-field">
          <span className="config-label">搜尋 {ROLE_LIST.length} 個可遊玩角色</span>
          <input
            type="search"
            value={roleQuery}
            onChange={(e) => setRoleQuery(e.target.value)}
            placeholder="輸入角色名稱或技能…"
            disabled={!isAdmin}
          />
        </label>

        <div className="role-config">
          {GROUPS.map((g) => (
            <div key={g.team} className="role-group">
              <p className={`role-group-title team-${g.team}`}>{g.label}</p>
              {filteredRoles.filter((r) => r.team === g.team).map((r) => {
                const count = view.config.roleCounts[r.id] ?? 0
                return (
                  <div key={r.id} className={`role-row ${count > 0 ? 'picked' : ''}`}>
                    <div className="role-row-main">
                      <span className="role-name">{r.name}</span>
                      <span className="role-skill">{r.skill}</span>
                      {count > 0 && ROLE_VARIANTS[r.id] && (
                        <label className="tiny">
                          規則版本：
                          <select
                            value={variantFor(r.id, view.config).id}
                            disabled={!isAdmin}
                            onChange={(e) =>
                              setConfig({
                                roleVariants: { ...view.config.roleVariants, [r.id]: e.target.value },
                              })
                            }
                          >
                            {ROLE_VARIANTS[r.id]!.map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.name}
                              </option>
                            ))}
                          </select>
                          <span className="muted"> {variantFor(r.id, view.config).desc}</span>
                        </label>
                      )}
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
          {!filteredRoles.length && <p className="empty small">找不到符合條件的可遊玩角色。</p>}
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

        <p className="config-label">全域規則版本（預設主流熱門版，選角色時可逐角改家規版）</p>
        <div className="time-grid">
          {(Object.entries(GLOBAL_RULE_OPTIONS) as [string, readonly { id: string; name: string; desc: string }[]][]).map(
            ([key, options]) => (
              <label key={key} className="time-field">
                <span>{{ winCondition: '勝利條件', sheriffMode: '警長制', tieVote: '平票處理', thirdPartyWin: '第三方勝利', genericMechanicMode: '通用角色強度' }[key] ?? key}</span>
                <select
                  value={String(view.config[key as keyof GameConfig])}
                  disabled={!isAdmin}
                  onChange={(e) => setConfig({ [key]: e.target.value } as Partial<GameConfig>)}
                >
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
                <span className="tiny muted">
                  {options.find((o) => o.id === String(view.config[key as keyof GameConfig]))?.desc}
                </span>
              </label>
            ),
          )}
        </div>
        <div className="toggle-list">
          <Toggle
            label="狼人可自爆（主流版）"
            checked={view.config.wolfExplode}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ wolfExplode: v })}
          />
          <Toggle
            label="狼人可自刀／空刀（主流版）"
            checked={view.config.wolfSelfKill}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ wolfSelfKill: v })}
          />
          <Toggle
            label="死亡技能封印（毒殺/殉情/魅惑/決鬥/自爆不可開槍）"
            checked={view.config.deathSkillSeal}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ deathSkillSeal: v })}
          />
          <Toggle
            label="同守同救死亡"
            checked={view.config.sameGuardHealKills}
            disabled={!isAdmin}
            onChange={(v) => setConfig({ sameGuardHealKills: v })}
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
