import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { ClientState, Intent, PlayerView } from '../types'
import { ROLES, roleMechanic } from '../data/roles'
import { specFor } from '../data/roleSpecs'
import { variantFor } from '../data/ruleVariants'
import { chatIdentityOf } from '../data/roleArt'
import { phaseLabel } from '../game/engine'
import { useNow } from '../hooks'
import { Modal, TeamBadge } from './ui'

type Send = (i: Intent) => void

function fmt(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

function timeOf(at: number): string {
  return new Date(at).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false })
}

/* ---------------------------------- header --------------------------------- */

function PhaseHead({ view, remain }: { view: ClientState; remain: number }) {
  const total = view.deadline ? Math.max(1, view.deadline - view.serverNow) : 0
  const pct = total ? Math.max(0, Math.min(100, (remain * 1000 * 100) / total)) : 0
  return (
    <div className={`phase-head phase-${view.phase}`}>
      <div className="phase-copy">
        <p className="eyebrow">
          {view.phase === 'night' ? `NIGHT ${view.day}` : view.phase === 'lobby' ? 'LOBBY' : `DAY ${view.day}`}
        </p>
        <h2>{phaseLabel(view.phase, view.day)}</h2>
        {view.step && (
          <p className="phase-step">
            步驟 {view.step.index + 1} / {view.step.total} · {view.step.label}
          </p>
        )}
      </div>
      <div className="phase-right">
        <div className={`timer-pill ${remain <= 10 ? 'urgent' : ''}`}>
          <span className="timer-value">{view.phase === 'gameOver' ? '—' : fmt(remain)}</span>
          <span className="timer-label">{view.config.autoAdvance ? '自動推進' : '手動推進'}</span>
        </div>
        {view.deadline > 0 && (
          <div className="timer-bar">
            <div className="timer-bar-fill" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
    </div>
  )
}

function BroadcastFeed({
  view,
  onReplay,
  canReplay,
}: {
  view: ClientState
  onReplay: (t: string) => void
  canReplay: boolean
}) {
  const shown = view.broadcasts.slice(-4).reverse()
  if (!shown.length) return null
  return (
    <div className="broadcast-feed">
      {shown.map((b, i) => (
        <div key={b.id} className={`broadcast ${i === 0 ? 'latest' : ''}`}>
          <div className="broadcast-icon">🎙</div>
          <div className="broadcast-body">
            <p>{b.text}</p>
            <span>{timeOf(b.at)}</span>
          </div>
          {canReplay && (
            <button className="link-btn" onClick={() => onReplay(b.text)} title="重新朗讀">
              ♪
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

/* --------------------------------- players -------------------------------- */

function PlayerBoard({ view }: { view: ClientState }) {
  const counts = useMemo(() => {
    const m = new Map<string, number>()
    view.voteSummary?.counts.forEach((c) => m.set(c.id, c.votes))
    return m
  }, [view.voteSummary])
  const voted = new Set(view.votesCast)
  const me = view.you

  return (
    <section className="panel players-panel">
      <div className="panel-head">
        <h3>玩家</h3>
        <span className="muted">
          {view.players.filter((p) => p.alive).length} 存活 / {view.players.length} 人
        </span>
      </div>
      <ul className="seat-grid">
        {view.players.map((p, i) => (
          <li
            key={p.id}
            className={`seat-card ${p.alive ? '' : 'dead'} ${p.id === me?.id ? 'me' : ''}`}
          >
            <span className="seat-index">{i + 1}</span>
            <span className="seat-name">{p.name}</span>
            <span className="seat-tags">
              {p.isAdmin && <span title="房主">👑</span>}
              {p.sheriff && <span title="警長" className="gold">★</span>}
              {p.revealedIdiot && <span title="白痴">🃏</span>}
              {!p.connected && <span title="離線" className="offline-dot" />}
              {voted.has(p.id) && <span title="已投票" className="tick">✓</span>}
              {!p.alive && <span title="死亡">✝</span>}
            </span>
            {counts.has(p.id) && <span className="vote-badge">{counts.get(p.id)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/* ---------------------------------- chat ---------------------------------- */

function ChatPanel({ view, send }: { view: ClientState; send: Send }) {
  const me = view.you
  const isDead = !!me && !me.alive
  const wolfNight = view.phase === 'night' && me?.team === 'wolf' && !!me?.alive
  const messages = wolfNight ? view.wolfChat : view.chat
  const canSend = !!me && (isDead || view.phase !== 'night' || wolfNight)
  const [text, setText] = useState('')
  const endRef = useRef<HTMLDivElement>(null)
  const byId = useMemo(() => new Map(view.players.map((p) => [p.id, p])), [view.players])
  // 自己的角色只有在全體翻牌（遊戲結束）或房規公開死者身分時才算公開。
  const ownRolePublic =
    view.phase === 'gameOver' || (view.config.revealDeathRole && !!me && !me.alive)

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' })
  }, [messages.length])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    send({ t: 'chat', text: t })
    setText('')
  }

  return (
    <section className="panel chat-panel">
      <div className="panel-head">
        <h3>{isDead ? '亡者頻道' : wolfNight ? '狼人頻道' : '討論聊天室'}</h3>
        <span className="muted">{canSend ? '可以發言' : '夜晚封閉'}</span>
      </div>
      <div className="chat-list">
        {messages.length === 0 && <p className="empty small">還沒有訊息。</p>}
        {messages.map((m) => {
          const identity = chatIdentityOf(byId.get(m.from), {
            meId: me?.id ?? null,
            rolesRevealed: ownRolePublic,
          })
          return (
            <div key={m.id} className={`chat-msg ${m.from === me?.id ? 'mine' : ''} ch-${m.channel}`}>
              <span className={`chat-avatar ${identity ? 'known' : ''}`}>
                {identity ? (
                  <img src={identity.art} alt={identity.name} loading="lazy" decoding="async" />
                ) : (
                  <span className="chat-avatar-initial">{m.name.slice(0, 1)}</span>
                )}
              </span>
              <span className="chat-who">
                <span className="chat-name">{m.name}</span>
                {identity && <span className="chat-role-tag">★ {identity.name}</span>}
              </span>
              <span className="chat-text">{m.text}</span>
              <span className="chat-time">{timeOf(m.at)}</span>
            </div>
          )
        })}
        <div ref={endRef} />
      </div>
      <form className="chat-input" onSubmit={submit}>
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={400}
          placeholder={canSend ? '輸入訊息…' : '天亮後才能發言'}
          disabled={!canSend}
        />
        <button className="btn btn-small" disabled={!canSend || !text.trim()}>
          送出
        </button>
      </form>
    </section>
  )
}

/* --------------------------------- my role -------------------------------- */

function MyRoleCard({ view }: { view: ClientState }) {
  const me = view.you
  if (!me?.role) return null
  const role = ROLES[me.role]
  const logs = me.privateLog.slice(-5).reverse()
  const investigationResults = me.privateLog
    .filter((entry) => entry.text.startsWith('查驗結果：') || entry.text.startsWith('你查驗到妖狐'))
    .slice(-2)
    .reverse()
  return (
    <>
      {investigationResults.length > 0 && (
        <aside className="seer-results" aria-live="polite">
          <strong>私人查驗結果</strong>
          {investigationResults.map((result) => (
            <p key={result.id}>{result.text}</p>
          ))}
        </aside>
      )}
      <details className="panel my-role">
        <summary>
          <span className="my-role-name">
            我的角色：<b>{role.name}</b>
            <TeamBadge team={role.team} />
          </span>
          <span className="my-role-toggle">展開 ▾</span>
        </summary>
        <div className="my-role-body">
          <p className="role-skillline">{role.skill}</p>
          <p className="muted">本局版本：{variantFor(me.role, view.config).name} — {variantFor(me.role, view.config).desc}</p>
          <p className="muted">{role.note}</p>
          {me.lover && <p className="lover-line">❤ 你的戀人：{me.lover.name}</p>}
          {me.potions && (
            <p className="potion-line">
              解藥：{me.potions.heal ? '尚未使用' : '已使用'} ／ 毒藥：{me.potions.poison ? '尚未使用' : '已使用'}
            </p>
          )}
          {logs.length > 0 && (
            <div className="private-log">
              <p className="config-label">我的筆記</p>
              <ul>
                {logs.map((l) => (
                  <li key={l.id}>{l.text}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </details>
    </>
  )
}

/* -------------------------------- judge ---------------------------------- */

function JudgePanel({ view, send }: { view: ClientState; send: Send }) {
  const [text, setText] = useState('')
  const canNext = view.phase !== 'lobby' && view.phase !== 'gameOver'
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = text.trim()
    if (!t) return
    send({ t: 'broadcast', text: t })
    setText('')
  }
  return (
    <section className="panel judge-panel">
      <div className="panel-head">
        <h3>法官控制台</h3>
        <span className="muted">房主專用</span>
      </div>
      <div className="judge-actions">
        <button className="btn btn-small" disabled={!canNext} onClick={() => send({ t: 'next' })}>
          下一步 / 跳過
        </button>
        {view.phase === 'gameOver' && (
          <button className="btn btn-small" onClick={() => send({ t: 'restart' })}>
            回到大廳
          </button>
        )}
      </div>
      <form className="judge-broadcast" onSubmit={submit}>
        <input
          value={text}
          maxLength={200}
          onChange={(e) => setText(e.target.value)}
          placeholder="廣播給所有人（會自動朗讀）"
        />
        <button className="btn btn-small" disabled={!text.trim()}>
          廣播
        </button>
      </form>
      <p className="tiny muted">系統法官會自動播報流程；你也可以隨時用廣播補充規則或提醒。</p>
    </section>
  )
}

/* ------------------------------- target grid ------------------------------ */

function TargetGrid({
  players,
  selected,
  onSelect,
  disabled,
}: {
  players: PlayerView[]
  selected: string | null
  onSelect: (id: string) => void
  disabled?: boolean
}) {
  return (
    <div className="target-grid">
      {players.map((p) => (
        <button
          key={p.id}
          type="button"
          className={`target ${selected === p.id ? 'selected' : ''}`}
          onClick={() => onSelect(p.id)}
          disabled={disabled}
        >
          <span>{p.name}</span>
          {p.sheriff && <span className="gold">★</span>}
          {!p.connected && <span className="tiny muted">離線</span>}
        </button>
      ))}
      {!players.length && <p className="empty small">沒有可選擇的玩家。</p>}
    </div>
  )
}

/* -------------------------------- phases --------------------------------- */

function RevealStage({ view }: { view: ClientState }) {
  const me = view.you
  if (!me?.role) {
    return (
      <section className="stage-card">
        <h2>你是旁觀者</h2>
        <p className="muted">這一局你沒有座位，但仍可以看到公開流程。</p>
      </section>
    )
  }
  const role = ROLES[me.role]
  return (
    <section className={`stage-card role-reveal team-border-${role.team}`}>
      <p className="eyebrow">你的身分</p>
      <h2 className="big-role-name">{role.name}</h2>
      <TeamBadge team={role.team} />
      <p className="role-skillline">{role.skill}</p>
      <p className="muted">{role.note}</p>
      <p className="reveal-hint">記住你的角色。時間到會自動天黑，也可以由房主提前開始。</p>
    </section>
  )
}

function NightAction({
  view,
  send,
  me,
}: {
  view: ClientState
  send: Send
  me: NonNullable<ClientState['you']>
}) {
  const step = view.step
  const [target, setTarget] = useState<string | null>(null)
  const [target2, setTarget2] = useState<string | null>(null)
  const [heal, setHeal] = useState(false)

  const alive = view.players.filter((p) => p.alive)
  const self = view.players.find((p) => p.id === me.id)
  const wolfIds = new Set([me.id, ...view.wolfMates.map((m) => m.id)])

  if (!step) return null

  if (!me.alive) {
    return (
      <div className="action-box">
        <p className="hint-line">你已經死亡，無法行動。你可以在亡者頻道繼續觀戰。</p>
      </div>
    )
  }

  const isWolfStep = step.key === 'wolves' && me.team === 'wolf'

  // 狼人要能持續討論與改票，所以不套用「已行動」畫面。
  if (me.actedThisStep && !isWolfStep) {
    return (
      <div className="action-box done">
        <p className="done-mark">✓ 已送出今晚的行動</p>
        <p className="muted">等待其他角色行動，請閉眼。</p>
        {me.privateLog.length > 0 && me.role === 'seer' && (
          <p className="result-note">{me.privateLog[me.privateLog.length - 1].text}</p>
        )}
      </div>
    )
  }

  const key = step.key

  if (key === 'guard' && me.role === 'guard') {
    return (
      <div className="action-box">
        <p className="action-title">選擇今晚要守護的人</p>
        <p className="hint-line">可以守自己，但今晚不能連續守護同一個人。</p>
        <TargetGrid
          players={alive.filter((p) => variantFor('guard', view.config).id === 'house' || p.id !== me.guardLast)}
          selected={target}
          onSelect={setTarget}
        />
        {me.guardLast && (
          <p className="tiny muted">
            上一晚守護的是 {view.players.find((p) => p.id === me.guardLast)?.name}，今晚不能重複。
          </p>
        )}
        <button className="btn btn-primary" disabled={!target} onClick={() => send({ t: 'night', target })}>
          確認守護
        </button>
      </div>
    )
  }

  if (key === 'wolves' && me.team === 'wolf') {
    const myPick = view.wolfPicks.find((p) => p.voter === me.id)?.target ?? null
    const consensus = view.wolfPicks.length > 0 && new Set(view.wolfPicks.map((p) => p.target)).size === 1
    const chosen = target ?? myPick
    return (
      <div className="action-box">
        <div className="wolf-head">
          <span className="wolf-tag">狼人頻道</span>
          <span className="muted small">
            隊友：{view.wolfMates.map((m) => `${m.name}${m.alive ? '' : '（亡）'}`).join('、') || '無'}
          </span>
        </div>
        <p className="action-title">{myPick ? '更改今晚要殺害的玩家' : '選擇今晚要殺害的玩家'}</p>
        <TargetGrid
          players={alive.filter((p) => view.config.wolfSelfKill || !wolfIds.has(p.id))}
          selected={chosen}
          onSelect={setTarget}
        />
        {view.wolfPicks.length > 0 && (
          <div className="wolf-picks">
            {view.wolfPicks.map((p) => (
              <span key={p.voter} className="pick-chip">
                {p.voterName} → {p.targetName}
              </span>
            ))}
          </div>
        )}
        <button
          className="btn btn-primary"
          disabled={!chosen || chosen === myPick}
          onClick={() => chosen && send({ t: 'night', target: chosen })}
        >
          {myPick ? '更改獵殺目標' : '確認獵殺'}
        </button>
        {view.config.wolfSelfKill && (
          <button className="btn btn-ghost" onClick={() => send({ t: 'night', target: 'skip' })}>
            空刀（今晚不殺人）
          </button>
        )}
        <p className="tiny muted">
          所有狼人都選同一人後才會自動進入下一步；時間到仍未達成共識就按多數決定，票數相同則今晚空刀。主流版可自刀騙藥。
        </p>
        {myPick && !consensus && (
          <p className="tiny muted">你已選擇目標，可以在時間結束前到狼人頻道討論後更改。</p>
        )}
      </div>
    )
  }

  if (key === 'seer' && me.role === 'seer') {
    return (
      <div className="action-box">
        <p className="action-title">查驗一名玩家的陣營</p>
        <TargetGrid
          players={alive.filter((p) => p.id !== me.id)}
          selected={target}
          onSelect={setTarget}
        />
        <button className="btn btn-primary" disabled={!target} onClick={() => send({ t: 'night', target })}>
          確認查驗
        </button>
        <p className="tiny muted">隱狼會被查驗為好人；查驗妖狐會使妖狐死亡。</p>
      </div>
    )
  }

  if (key === 'witch' && me.role === 'witch') {
    const potions = me.potions ?? { heal: true, poison: true }
    const victim = view.witchVictim
    const selfVictim = victim === me.name
    const witchVariant = variantFor('witch', view.config).id
    const canHeal = potions.heal && !!victim && (!selfVictim || witchVariant === 'house' || (witchVariant === 'first-night' && view.day === 1))
    return (
      <div className="action-box">
        <p className="action-title">女巫的藥</p>
        <div className={`victim-card ${victim ? 'has-victim' : ''}`}>
          {victim ? `今晚被狼人襲擊：${victim}` : '今晚沒有人被狼人襲擊'}
        </div>
        <div className="potion-row">
          <button
            type="button"
            className={`potion ${heal ? 'on' : ''}`}
            disabled={!canHeal || !!target}
            onClick={() => setHeal((v) => !v)}
          >
            💊 解藥 {potions.heal ? '（可用）' : '（已用）'}
          </button>
          <span className="tiny muted">{selfVictim && !canHeal ? '本局版本不能自救' : ''}</span>
        </div>
        <p className="action-title small-title">毒藥</p>
        <TargetGrid
          players={alive.filter((p) => p.id !== me.id)}
          selected={target}
          onSelect={(id) => {
            setTarget(id)
            setHeal(false)
          }}
          disabled={!potions.poison || heal}
        />
        <div className="row-actions">
          <button
            className="btn btn-primary"
            disabled={!heal && !target}
            onClick={() => send({ t: 'night', heal, target })}
          >
            確認用藥
          </button>
          <button className="btn btn-ghost" onClick={() => send({ t: 'night', skip: true })}>
            今晚不用藥
          </button>
        </div>
      </div>
    )
  }

  if (key === 'cupid' && me.role === 'cupid') {
    return (
      <div className="action-box">
        <p className="action-title">選擇兩位玩家成為情侶</p>
        <TargetGrid
          players={alive}
          selected={target}
          onSelect={(id) => {
            if (target === id) setTarget(null)
            else setTarget(id)
          }}
        />
        <p className="config-label">第二個人</p>
        <TargetGrid
          players={alive.filter((p) => p.id !== target)}
          selected={target2}
          onSelect={setTarget2}
        />
        <button
          className="btn btn-primary"
          disabled={!target || !target2}
          onClick={() => send({ t: 'night', target, target2 })}
        >
          確認連結
        </button>
      </div>
    )
  }

  if (key === 'raven' && me.role === 'raven') {
    return (
      <div className="action-box">
        <p className="action-title">標記一名玩家</p>
        <p className="hint-line">被標記的人明天投票時會額外多一票。</p>
        <TargetGrid
          players={alive.filter((p) => p.id !== me.id)}
          selected={target}
          onSelect={setTarget}
        />
        <button className="btn btn-primary" disabled={!target} onClick={() => send({ t: 'night', target })}>
          確認標記
        </button>
      </div>
    )
  }

  if (key === 'wolfBeauty' && me.role === 'wolfBeauty') {
    return (
      <div className="action-box">
        <p className="action-title">魅惑一名玩家</p>
        <p className="hint-line">你死亡時，被魅惑的玩家會一起死亡。不能魅惑狼人。</p>
        <TargetGrid
          players={alive.filter((p) => view.config.wolfSelfKill || !wolfIds.has(p.id))}
          selected={target}
          onSelect={setTarget}
        />
        <button className="btn btn-primary" disabled={!target} onClick={() => send({ t: 'night', target })}>
          確認魅惑
        </button>
      </div>
    )
  }

  if (key === 'gravekeeper' && me.role === 'gravekeeper') {
    return (
      <div className="action-box">
        <p className="action-title">查驗昨天被放逐的人</p>
        <p className="hint-line">如果昨天沒有人被放逐，今晚就沒有資訊。</p>
        <button className="btn btn-primary" onClick={() => send({ t: 'night' })}>
          開始查驗
        </button>
      </div>
    )
  }

  const mechanic = roleMechanic(me.role)
  const spec = specFor(me.role)
  const specMain = !!spec && view.config.roleVariants?.[me.role!] !== 'house'
  if (key === me.role && mechanic !== 'none') {
    const targetList = specMain
      ? spec!.target === 'dead'
        ? view.players.filter((p) => !p.alive)
        : spec!.target === 'none'
          ? alive.filter((p) => p.id === me.id)
          : alive.filter((p) => (spec!.target === 'other' || !spec!.target ? p.id !== me.id : true))
      : mechanic === 'revive'
        ? view.players.filter((p) => !p.alive)
        : alive.filter((p) => {
            if (mechanic === 'attack' && me.team === 'wolf' && wolfIds.has(p.id)) return false
            return ['investigate', 'attack', 'silence', 'copy', 'convert'].includes(mechanic)
              ? p.id !== me.id
              : true
          })
    const mechanicLabels = {
      investigate: ['查驗一名玩家', '查看目標的角色與陣營', '確認查驗'],
      protect: ['守護一名玩家', '目標可免受今晚的角色攻擊', '確認守護'],
      attack: ['攻擊一名玩家', '攻擊會在夜晚結算時生效', '確認攻擊'],
      voteBonus: ['標記一名玩家', '目標下一次投票額外計一票', '確認標記'],
      silence: ['封鎖一名玩家', '目標明天不能發言或投票', '確認封鎖'],
      copy: ['複製一名玩家', '今晚結算後取得目標角色', '確認複製'],
      convert: ['轉化一名玩家', '目標會轉入你的陣營', '確認轉化'],
      link: ['連結兩名玩家', '任一方死亡時另一方殉情', '確認連結'],
      revive: ['復活一名玩家', '選擇一名已死亡的玩家', '確認復活'],
      none: ['', '', ''],
    } as const
    const [title, hint, submitLabel] = specMain ? ['專屬技能', spec!.desc, '確認發動'] as const : mechanicLabels[mechanic]

    return (
      <div className="action-box">
        <p className="action-title">{title}</p>
        <p className="hint-line">{hint}</p>
        <TargetGrid players={targetList} selected={target} onSelect={setTarget} />
        {(mechanic === 'link' || (specMain && spec!.target === 'two')) && (
          <>
            <p className="config-label">第二位玩家</p>
            <TargetGrid
              players={alive.filter((p) => p.id !== target)}
              selected={target2}
              onSelect={setTarget2}
            />
          </>
        )}
        <button
          className="btn btn-primary"
          disabled={!target || ((mechanic === 'link' || (specMain && spec!.target === 'two')) && !target2)}
          onClick={() => send({ t: 'night', target, ...((mechanic === 'link' || (specMain && spec!.target === 'two')) ? { target2 } : {}) })}
        >
          {submitLabel}
        </button>
        <button className="btn btn-ghost" onClick={() => send({ t: 'night', skip: true })}>
          今晚略過
        </button>
      </div>
    )
  }

  return (
    <div className="action-box idle">
      <p className="action-title">請閉眼等待</p>
      <p className="muted">現在不是你的行動回合。聽到法官點名時再睜眼。</p>
      <ol className="night-steps">
        {view.step &&
          Array.from({ length: view.step.total }).map((_, i) => (
            <li
              key={i}
              className={i === view.step!.index ? 'current' : i < view.step!.index ? 'done' : ''}
            >
              <span>{i + 1}</span>
              {i === view.step!.index ? view.step!.label : '⋯'}
            </li>
          ))}
      </ol>
      {self && me.team === 'wolf' && <p className="tiny muted">狼人可在聊天室使用狼人頻道討論。</p>}
    </div>
  )
}

function NightStage({ view, send }: { view: ClientState; send: Send }) {
  const me = view.you
  return (
    <section className="stage-card night-card">
      <div className="night-moon" aria-hidden />
      <p className="eyebrow">天黑請閉眼</p>
      <h2>{view.step?.label ?? '夜晚'}</h2>
      {me ? (
        <NightAction key={`${view.day}-${view.step?.key}-${me.actedThisStep}`} view={view} send={send} me={me} />
      ) : (
        <p className="muted">你正在旁觀這一局。</p>
      )}
    </section>
  )
}

function DawnStage({ view }: { view: ClientState }) {
  const names = view.deathsTonight
    .map((id) => view.players.find((p) => p.id === id)?.name)
    .filter(Boolean) as string[]
  return (
    <section className="stage-card dawn-card">
      <p className="eyebrow">天亮了</p>
      <h2>{names.length ? `昨晚死亡：${names.join('、')}` : '昨晚是平安夜'}</h2>
      {names.length ? (
        <p className="muted">死者可以在亡者頻道繼續觀戰，其他玩家請準備討論。</p>
      ) : (
        <p className="muted">沒有人死亡。也許是守衛、女巫，或狼人空刀。</p>
      )}
      {view.you && !view.you.alive && <p className="dead-note">你已死亡，仍可繼續觀戰。</p>}
    </section>
  )
}

function DiscussionStage({ view, send }: { view: ClientState; send: Send }) {
  const me = view.you
  const [duelOpen, setDuelOpen] = useState(false)
  const [boomOpen, setBoomOpen] = useState(false)
  const [pick, setPick] = useState<string | null>(null)
  const alive = view.players.filter((p) => p.alive && p.id !== me?.id)

  return (
    <section className="stage-card discussion-card">
      <p className="eyebrow">討論時間</p>
      <h2>{me?.alive ? '輪流發言，找出狼人' : '你已死亡，旁觀討論'}</h2>
      <p className="muted">討論結束後會自動進入投票；房主也可以提前結束討論。</p>

      {me?.canDuel && (
        <div className="ability-box">
          <div>
            <b>騎士決鬥</b>
            <p className="tiny muted">整場限一次。對方是狼人則對方死亡，否則你死亡。</p>
          </div>
          <button className="btn btn-small" onClick={() => setDuelOpen(true)}>
            發起決鬥
          </button>
        </div>
      )}

      {me?.canExplode && (
        <div className="ability-box danger-box">
          <div>
            <b>{me.role === 'whiteWolfKing' ? '白狼王自爆' : '狼人自爆'}</b>
            <p className="tiny muted">{me.role === 'whiteWolfKing' ? '公開身分並帶走一人，今天直接進入夜晚。' : '公開身分自爆，今天直接進入夜晚（不帶人）。'}</p>
          </div>
          <button className="btn btn-small btn-danger" onClick={() => setBoomOpen(true)}>
            自爆
          </button>
        </div>
      )}

      {duelOpen && (
        <Modal title="騎士決鬥" onClose={() => setDuelOpen(false)}>
          <p className="muted">選擇一名玩家發起決鬥。若對方是狼人，對方死亡；否則你死亡。</p>
          <TargetGrid players={alive} selected={pick} onSelect={setPick} />
          <button
            className="btn btn-primary btn-block"
            disabled={!pick}
            onClick={() => {
              if (pick) send({ t: 'duel', target: pick })
              setDuelOpen(false)
              setPick(null)
            }}
          >
            確認決鬥
          </button>
        </Modal>
      )}

      {boomOpen && (
        <Modal title="狼人自爆" onClose={() => setBoomOpen(false)}>
          <p className="warn">{me?.role === 'whiteWolfKing' ? '自爆會公開你的身分、帶走一名玩家，並立刻進入夜晚，跳過今天的投票。' : '自爆會公開你的身分並立刻進入夜晚，不帶走任何人。'}</p>
          {me?.role === 'whiteWolfKing' && (
            <TargetGrid players={alive} selected={pick} onSelect={setPick} />
          )}
          <button
            className="btn btn-danger btn-block"
            disabled={me?.role === 'whiteWolfKing' && !pick}
            onClick={() => {
              send({ t: 'explode', target: pick ?? undefined })
              setBoomOpen(false)
              setPick(null)
            }}
          >
            確認自爆
          </button>
        </Modal>
      )}
    </section>
  )
}

function SheriffStage({ view, send }: { view: ClientState; send: Send }) {
  const me = view.you
  const candidacy = view.phase === 'sheriffCandidacy'
  const candidates = view.players.filter((p) => view.sheriffCandidates.includes(p.id))
  return (
    <section className="stage-card vote-card">
      <p className="eyebrow">警長競選</p>
      <h2>{candidacy ? '要上警競選警長嗎？' : view.sheriffCurrentSpeaker ? '候選人依序發言' : '候選人退水階段'}</h2>
      <p className="muted">
        {candidacy
          ? '上警者發言拉票，之後只有警下玩家能投票；警長擁有 1.5 票，死亡可移交或撕毀警徽。'
          : `目前候選人：${candidates.map((p) => p.name).join('、') || '無'}。退水者不能投票。`}
      </p>
      {me?.alive && (candidacy || me.sheriffCandidate) ? (
        <div className="row-actions">
          {candidacy ? (
            <>
              <button className="btn btn-primary" onClick={() => send({ t: 'sheriffRun', run: true })}>上警</button>
              <button className="btn btn-ghost" onClick={() => send({ t: 'sheriffRun', run: false })}>警下</button>
            </>
          ) : view.sheriffCurrentSpeaker ? (
            me.sheriffSpeaker ? (
              <button className="btn btn-primary" onClick={() => send({ t: 'sheriffSpeechDone' })}>發言完畢</button>
            ) : (
              <p className="muted">等待候選人發言…</p>
            )
          ) : (
            <>
              <button className="btn btn-primary" onClick={() => send({ t: 'sheriffWithdraw', withdraw: false })}>留在警上</button>
              <button className="btn btn-ghost" onClick={() => send({ t: 'sheriffWithdraw', withdraw: true })}>退水</button>
            </>
          )}
        </div>
      ) : (
        <p className="muted">等待其他玩家決定…</p>
      )}
      {me?.canExplode && (
        <button className="btn btn-danger" onClick={() => send({ t: 'explode' })}>
          狼人自爆（吞警徽流程）
        </button>
      )}
    </section>
  )
}

function BadgeStage({ view, send }: { view: ClientState; send: Send }) {
  const [pick, setPick] = useState<string | null>(null)
  const alive = view.players.filter((p) => p.alive)
  return (
    <section className="stage-card vote-card">
      <p className="eyebrow">警徽移交</p>
      <h2>{view.you?.canBadge ? '選擇警徽繼承人，或撕毀警徽' : '警長正在決定警徽去向'}</h2>
      {view.you?.canBadge && (
        <>
          <TargetGrid players={alive} selected={pick} onSelect={setPick} />
          <div className="row-actions">
            <button className="btn btn-primary" disabled={!pick} onClick={() => pick && send({ t: 'badge', target: pick })}>
              移交警徽
            </button>
            <button className="btn btn-danger" onClick={() => send({ t: 'badge', target: null })}>
              撕毀警徽
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function VoteStage({ view, send }: { view: ClientState; send: Send }) {
  const me = view.you
  const isSheriff = view.phase === 'sheriffVote'
  const [pick, setPick] = useState<string | null>(null)
  const [boomOpen, setBoomOpen] = useState(false)
  const [boomPick, setBoomPick] = useState<string | null>(null)
  const pkIds = isSheriff ? view.sheriffPkCandidates : view.votePkCandidates
  const sheriffAllowed =
    isSheriff && view.config.sheriffMode === 'full'
      ? view.sheriffCandidates.filter((id) => !view.sheriffWithdrawn.includes(id))
      : null
  const alive = view.players.filter(
    (p) =>
      p.alive &&
      p.id !== me?.id &&
      (!pkIds.length || pkIds.includes(p.id)) &&
      (!sheriffAllowed || sheriffAllowed.includes(p.id)),
  )
  const iAmCandidate = isSheriff && !!me && view.sheriffCandidates.includes(me.id)
  const voters = view.players.filter(
    (p) => p.alive && p.canVote && !(isSheriff && view.config.sheriffMode === 'full' && view.sheriffCandidates.includes(p.id)),
  )
  const myVoteName =
    view.myVote && view.myVote !== 'skip'
      ? view.players.find((p) => p.id === view.myVote)?.name
      : view.myVote === 'skip'
        ? '棄票'
        : null

  return (
    <section className="stage-card vote-card">
      <p className="eyebrow">{isSheriff ? '警長選舉' : '放逐投票'}</p>
      <h2>{isSheriff ? '選出一位警長' : '你要放逐誰？'}</h2>

      {!me?.alive ? (
        <p className="muted">你已死亡，無法投票。</p>
      ) : iAmCandidate ? (
        <p className="muted">你在警上（候選人），不能投票，請等待警下玩家投票。</p>
      ) : !me.canVote ? (
        <p className="muted">你沒有投票權，只能旁觀。</p>
      ) : view.myVote ? (
        <div className="voted-note">
          <p>
            你投給了 <b>{myVoteName}</b>
          </p>
          <p className="muted">
            已投票 {view.votesCast.length} / {voters.length}
          </p>
        </div>
      ) : (
        <>
          <p className="hint-line">
            {pkIds.length ? '平票 PK：只能投給平票玩家，再平票則無人出局/警徽流失。' : isSheriff ? '警下玩家投票，最高票者當選警長，擁有 1.5 票。' : '最高票者會被放逐；平票進入 PK。'}
          </p>
          <TargetGrid players={alive} selected={pick} onSelect={setPick} />
          <div className="row-actions">
            <button
              className="btn btn-primary"
              disabled={!pick}
              onClick={() => pick && send({ t: 'vote', target: pick })}
            >
              確認投票
            </button>
            <button className="btn btn-ghost" onClick={() => send({ t: 'vote', target: 'skip' })}>
              棄票
            </button>
          </div>
        </>
      )}

      <div className="vote-progress">
        <span>已投票 {view.votesCast.length} / {voters.length}</span>
        <div className="progress-line">
          <div
            className="progress-fill"
            style={{ width: `${voters.length ? (view.votesCast.length / voters.length) * 100 : 0}%` }}
          />
        </div>
      </div>

      {me?.canExplode && (
        <div className="ability-box danger-box">
          <div>
            <b>{me.role === 'whiteWolfKing' ? '白狼王自爆' : '狼人自爆'}</b>
            <p className="tiny muted">{me.role === 'whiteWolfKing' ? '翻牌帶走一人，' : '翻牌自爆，'}今天直接進入夜晚，跳過這次投票。</p>
          </div>
          <button className="btn btn-small btn-danger" onClick={() => setBoomOpen(true)}>
            自爆
          </button>
        </div>
      )}

      {boomOpen && (
        <Modal title="狼人自爆" onClose={() => setBoomOpen(false)}>
          <p className="warn">{me?.role === 'whiteWolfKing' ? '自爆會公開你的身分、帶走一名玩家，並立刻進入夜晚，跳過今天的投票。' : '自爆會公開你的身分並立刻進入夜晚，不帶走任何人。'}</p>
          {me?.role === 'whiteWolfKing' && (
            <TargetGrid players={alive} selected={boomPick} onSelect={setBoomPick} />
          )}
          <button
            className="btn btn-danger btn-block"
            disabled={me?.role === 'whiteWolfKing' && !boomPick}
            onClick={() => {
              send({ t: 'explode', target: boomPick ?? undefined })
              setBoomOpen(false)
              setBoomPick(null)
            }}
          >
            確認自爆
          </button>
        </Modal>
      )}
    </section>
  )
}

function ResultStage({ view }: { view: ClientState }) {
  const s = view.voteSummary
  const max = Math.max(1, ...(s?.counts.map((c) => c.votes) ?? [1]))
  return (
    <section className="stage-card result-card">
      <p className="eyebrow">{s?.label ?? '投票結果'}</p>
      <h2>
        {s?.tie
          ? '平票，今天沒有人被放逐'
          : s?.executed
            ? `${view.players.find((p) => p.id === s.executed)?.name} 被放逐`
            : '沒有人被放逐'}
      </h2>
      <div className="vote-bars">
        {(s?.counts ?? []).map((c) => (
          <div key={c.id} className="vote-bar-row">
            <span className="vote-bar-name">{c.name}</span>
            <div className="vote-bar-track">
              <div className="vote-bar-fill" style={{ width: `${(c.votes / max) * 100}%` }} />
            </div>
            <span className="vote-bar-value">{Number.isInteger(c.votes) ? c.votes : c.votes.toFixed(1)}</span>
          </div>
        ))}
        {!s?.counts.length && <p className="muted">沒有有效票。</p>}
      </div>
      <p className="muted">即將進入夜晚…</p>
    </section>
  )
}

function ShotStage({ view, send }: { view: ClientState; send: Send }) {
  const [pick, setPick] = useState<string | null>(null)
  const alive = view.players.filter((p) => p.alive)
  return (
    <section className="stage-card shot-card">
      <p className="eyebrow">技能發動</p>
      <h2>{view.pendingShotForMe ? '你可以開槍帶走一人' : `${view.pendingShooter ?? '玩家'} 正在選擇開槍目標`}</h2>
      {view.pendingShotForMe ? (
        <>
          <TargetGrid players={alive} selected={pick} onSelect={setPick} />
          <button
            className="btn btn-danger"
            disabled={!pick}
            onClick={() => pick && send({ t: 'shoot', target: pick })}
          >
            確認開槍
          </button>
        </>
      ) : (
        <p className="muted">請稍候，時間到會自動放棄。</p>
      )}
    </section>
  )
}

function OverStage({ view, send }: { view: ClientState; send: Send }) {
  const isAdmin = !!view.you?.isAdmin
  const label =
    view.winner === 'good'
      ? '好人陣營勝利'
      : view.winner === 'wolf'
        ? '狼人陣營勝利'
        : view.winner === 'third'
          ? '第三方陣營勝利'
        : view.winner === 'joker'
          ? '小丑勝利'
          : view.winner === 'lovers'
            ? '情侶陣營勝利'
            : '遊戲結束'
  return (
    <section className={`stage-card over-card winner-${view.winner}`}>
      <p className="eyebrow">GAME OVER</p>
      <h2 className="winner-title">{label}</h2>
      <p className="winner-text">{view.winnerText}</p>
      <div className="reveal-roles">
        {view.players.map((p, i) => {
          const role = p.role ? ROLES[p.role] : null
          return (
            <div key={p.id} className={`reveal-row ${p.alive ? 'alive' : 'dead'}`}>
              <span className="seat-index">{i + 1}</span>
              <span className="reveal-name">{p.name}</span>
              <span className={`reveal-role team-${role?.team ?? 'good'}`}>{role?.name ?? '—'}</span>
              <span className="tiny muted">{p.alive ? '存活' : '死亡'}</span>
            </div>
          )
        })}
      </div>
      {isAdmin && (
        <button className="btn btn-primary" onClick={() => send({ t: 'restart' })}>
          回到大廳，再玩一局
        </button>
      )}
    </section>
  )
}

/* ------------------------------- game shell ------------------------------- */

export function GameScreen({
  view,
  send,
  voice,
}: {
  view: ClientState
  send: Send
  voice: { enabled: boolean; toggle: () => void; speak: (t: string) => void }
}) {
  const now = useNow(500)
  const skew = useMemo(() => view.serverNow - Date.now(), [view.serverNow])
  const remain = view.deadline ? Math.max(0, Math.ceil((view.deadline - (now + skew)) / 1000)) : 0

  return (
    <div className="game">
      <div className="game-main">
        <PhaseHead view={view} remain={remain} />
        <BroadcastFeed view={view} onReplay={voice.speak} canReplay={!!view.you?.isAdmin} />
        {view.phase === 'reveal' && <RevealStage view={view} />}
        {view.phase === 'night' && <NightStage view={view} send={send} />}
        {view.phase === 'dawn' && <DawnStage view={view} />}
        {view.phase === 'discussion' && <DiscussionStage view={view} send={send} />}
        {(view.phase === 'sheriffCandidacy' || view.phase === 'sheriffWithdraw') && <SheriffStage view={view} send={send} />}
        {view.phase === 'badgeTransfer' && <BadgeStage view={view} send={send} />}
        {(view.phase === 'vote' || view.phase === 'sheriffVote') && <VoteStage view={view} send={send} />}
        {view.phase === 'voteResult' && <ResultStage view={view} />}
        {view.phase === 'shot' && <ShotStage view={view} send={send} />}
        {view.phase === 'gameOver' && <OverStage view={view} send={send} />}
        {view.phase !== 'reveal' && <MyRoleCard view={view} />}
        {view.you?.isAdmin && (
          <button className="voice-inline" onClick={voice.toggle}>
            {voice.enabled ? '🔊 法官語音：開啟' : '🔇 法官語音：關閉'}
          </button>
        )}
      </div>
      <aside className="game-side">
        <PlayerBoard view={view} />
        <ChatPanel view={view} send={send} />
        {view.you?.isAdmin && <JudgePanel view={view} send={send} />}
      </aside>
    </div>
  )
}
