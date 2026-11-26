import { useMemo, useState } from 'react'
import { CODEX, CATEGORY_LABEL, type CodexEntry } from '../data/codex'
import { ROLE_LIST, TEAM_LABEL, type RoleDef } from '../data/roles'
import { Modal, TeamBadge } from './ui'
import type { Theme } from '../hooks'
import { ThemeButton } from './Landing'

const PLAYABLE = new Map<string, RoleDef>(ROLE_LIST.map((r) => [r.name, r]))

const CATS = [
  ['all', '全部'],
  ['good', '好人陣營'],
  ['wolf', '狼人陣營'],
  ['third', '第三方'],
  ['special', '特殊身分'],
  ['title', '遊戲職位'],
] as const

export function Codex({ onBack, theme, onToggleTheme }: { onBack: () => void; theme: Theme; onToggleTheme: () => void }) {
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<string>('all')
  const [selected, setSelected] = useState<CodexEntry | null>(null)

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    return CODEX.filter((e) => {
      if (cat !== 'all' && e.team !== cat) return false
      if (!q) return true
      return (
        e.name.toLowerCase().includes(q) ||
        e.skill.toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q)
      )
    })
  }, [query, cat])

  const selectedRole = selected ? PLAYABLE.get(selected.name) : undefined

  return (
    <div className="codex">
      <header className="codex-top">
        <button className="btn btn-ghost" onClick={onBack}>
          ← 回到大廳
        </button>
        <div className="codex-title">
          <p className="eyebrow">ROLE CODEX</p>
          <h1>角色圖鑑</h1>
        </div>
        <ThemeButton theme={theme} onToggle={onToggleTheme} />
      </header>

      <div className="codex-intro">
        <p>
          收錄角色清單中的 <b>{CODEX.length}</b> 個角色與職位。技能與注意事項依原始清單整理。
          目前有 <b>{ROLE_LIST.length}</b> 個角色已實裝完整可遊玩規則，會在卡片上標示「可遊玩」。
        </p>
      </div>

      <div className="codex-tools">
        <input
          className="codex-search"
          placeholder="搜尋角色、技能或注意事項…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="cat-tabs">
          {CATS.map(([key, label]) => (
            <button
              key={key}
              className={`cat-tab ${cat === key ? 'active' : ''}`}
              onClick={() => setCat(key)}
            >
              {label}
              <span className="cat-count">
                {key === 'all' ? CODEX.length : CODEX.filter((e) => e.team === key).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="codex-grid">
        {list.map((entry) => {
          const role = PLAYABLE.get(entry.name)
          return (
            <button key={entry.id} className="codex-card" onClick={() => setSelected(entry)}>
              <div className="codex-card-top">
                <span className="codex-num">#{entry.num}</span>
                <TeamBadge team={entry.team} />
                {role && <span className="playable-tag">可遊玩</span>}
              </div>
              <h3>{entry.name}</h3>
              <p className="codex-skill">{entry.skill}</p>
              <p className="codex-note">⚠ {entry.note}</p>
            </button>
          )
        })}
        {!list.length && <p className="empty">找不到符合條件的角色。</p>}
      </div>

      {selected && (
        <Modal title={`#${selected.num} ${selected.name}`} onClose={() => setSelected(null)} wide>
          <div className="codex-detail">
            <div className="detail-badges">
              <TeamBadge team={selected.team} />
              {selectedRole && <span className="playable-tag">可遊玩・完整規則</span>}
              {!selectedRole && <span className="muted-tag">圖鑑資料</span>}
            </div>

            <section>
              <h4>技能</h4>
              <p>{selected.skill}</p>
            </section>
            <section>
              <h4>注意事項</h4>
              <p>{selected.note}</p>
            </section>

            {selectedRole ? (
              <>
                <section>
                  <h4>勝利條件</h4>
                  <p>{selectedRole.win}</p>
                </section>
                <section>
                  <h4>完整規則（本遊戲採用）</h4>
                  <p>{selectedRole.detailed}</p>
                </section>
                <div className="detail-meta">
                  <span>陣營：{TEAM_LABEL[selectedRole.team]}</span>
                  <span>夜間行動：{selectedRole.night ? '有' : '無'}</span>
                </div>
              </>
            ) : (
              <p className="muted">
                這個角色目前收錄在圖鑑中作為參考資料，尚未實裝於可遊玩的角色清單。可遊玩角色請見標示「可遊玩」的卡片。
              </p>
            )}
          </div>
        </Modal>
      )}

      <footer className="landing-foot">
        <span>規則依版本不同會有差異；本作採用圖鑑中標示的規則。</span>
      </footer>
      <div className="codex-count">
        顯示 {list.length} / {CODEX.length}
      </div>
      <div className="cat-legend">
        {(['good', 'wolf', 'third', 'special', 'title'] as const).map((t) => (
          <span key={t} className={`legend team-${t}`}>
            {CATEGORY_LABEL[t]}
          </span>
        ))}
      </div>
    </div>
  )
}
