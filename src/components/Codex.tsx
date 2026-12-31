import { useMemo, useState } from 'react'
import { CODEX, CATEGORY_LABEL, type CodexEntry } from '../data/codex'
import { codexRoleId, ROLE_LIST, ROLES, TEAM_LABEL } from '../data/roles'
import { codexArt } from '../data/roleArt'
import { ROLE_VARIANTS } from '../data/ruleVariants'
import { Modal, TeamBadge } from './ui'
import type { Theme } from '../hooks'
import { ThemeButton } from './Landing'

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

  const selectedRoleId = selected ? codexRoleId(selected.num) : undefined
  const selectedRole = selectedRoleId ? ROLES[selectedRoleId] : undefined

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
          全部 <b>{ROLE_LIST.length}</b> 個角色皆可配置與遊玩；沒有一致公開版本的角色採用本遊戲家規，會在詳細資料中註明。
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
          const roleId = codexRoleId(entry.num)
          const role = roleId ? ROLES[roleId] : undefined
          return (
            <button key={entry.id} className="codex-card" onClick={() => setSelected(entry)}>
              <div className="codex-card-top">
                <span className="codex-num">#{entry.num}</span>
                <TeamBadge team={entry.team} />
                {role && <span className="playable-tag">可遊玩</span>}
              </div>
              <div className="codex-card-main">
                <img
                  className="codex-thumb"
                  src={codexArt(entry.num)}
                  alt={entry.name}
                  loading="lazy"
                  decoding="async"
                  width={64}
                  height={64}
                />
                <div className="codex-card-body">
                  <h3>{entry.name}</h3>
                  <p className="codex-skill">{entry.skill}</p>
                </div>
              </div>
              <p className="codex-note">⚠ {entry.note}</p>
            </button>
          )
        })}
        {!list.length && <p className="empty">找不到符合條件的角色。</p>}
      </div>

      {selected && (
        <Modal title={`#${selected.num} ${selected.name}`} onClose={() => setSelected(null)} wide>
          <div className="codex-detail">
            <div className="codex-detail-hero">
              <img
                className="codex-portrait"
                src={codexArt(selected.num)}
                alt={selected.name}
                decoding="async"
                width={132}
                height={132}
              />
              <div className="codex-detail-head">
                <h3 className="codex-detail-name">{selected.name}</h3>
                <div className="detail-badges">
                  <TeamBadge team={selected.team} />
                  {selectedRole && (
                    <span className="playable-tag">
                      可遊玩・{selectedRole.mechanic ? '本遊戲家規' : '既有規則'}
                    </span>
                  )}
                  {!selectedRole && <span className="muted-tag">圖鑑資料</span>}
                </div>
              </div>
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
                  <h4>{selectedRole.mechanic ? '自動化家規' : '完整規則（本遊戲採用）'}</h4>
                  <p>{selectedRole.detailed}</p>
                  {ROLE_VARIANTS[selectedRole.id] && (
                    <div>
                      <h4>規則版本（開房選角色時可切換，預設第一項）</h4>
                      <ul>
                        {ROLE_VARIANTS[selectedRole.id]!.map((v, i) => (
                          <li key={v.id}>
                            <b>
                              {v.name}
                              {i === 0 ? '（預設）' : ''}
                            </b>
                            ：{v.desc}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
                <div className="detail-meta">
                  <span>陣營：{TEAM_LABEL[selectedRole.team]}</span>
                  <span>夜間行動：{selectedRole.night ? '有' : '無'}</span>
                </div>
              </>
            ) : (
              <p className="muted">
                這個項目目前沒有可用的角色資料。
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
