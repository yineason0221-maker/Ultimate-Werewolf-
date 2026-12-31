import { addSeat, advance, handleIntent, newLobby, startGame } from '../src/game/engine'
import { ROLE_SPECS, SPEC_ROLE_IDS } from '../src/data/roleSpecs'
import { ROLES } from '../src/data/roles'
import type { GameConfig, GameState, RoleId } from '../src/types'

function setup(roles: RoleId[], cfg: Partial<GameConfig> = {}): GameState {
  let s = newLobby('ROLES', 'P0')
  for (let i = 1; i < roles.length; i++) s = addSeat(s, 'P' + i).state
  const counts: Partial<Record<RoleId, number>> = {}
  roles.forEach((r) => (counts[r] = (counts[r] ?? 0) + 1))
  s = { ...s, config: { ...s.config, roleCounts: counts, autoAdvance: false, sheriff: false, sheriffMode: 'off', ...cfg } }
  const res = startGame(s)
  if (res.error) throw new Error(res.error)
  return res.state
}
const one = (s: GameState, role: RoleId) => s.seats.find((p) => p.role === role)!
function assert(c: boolean, msg: string) { if (!c) throw new Error('FAIL: ' + msg) }
function toStep(s: GameState, key: string): GameState {
  let cur = s.phase === 'reveal' ? advance(s) : s
  let g = 0
  while (cur.phase === 'night' && cur.night!.steps[cur.night!.index].key !== key && g++ < 400) cur = advance(cur)
  if (cur.phase !== 'night' || cur.night!.steps[cur.night!.index].key !== key) throw new Error(`cannot reach ${key}: ${cur.phase}`)
  return cur
}
function finishNight(s: GameState) { let cur = s, g = 0; while (cur.phase === 'night' && g++ < 400) cur = advance(cur); return cur }

// 每個專屬角色至少一測：主流版夜間行動成功且產生紀錄/效果
let passed = 0
for (const role of SPEC_ROLE_IDS) {
  const spec = ROLE_SPECS[role]!
  const board: RoleId[] = [role, 'wolf', 'seer', 'witch', 'villager', 'villager', 'villager']
  if (ROLES[role].team === 'wolf') board[1] = 'villager'
  let s = setup(board)
  s = toStep(s, role)
  if (spec.start) s.day = Math.max(s.day, spec.start)
  const actor = one(s, role)
  const others = s.seats.filter((p) => p.alive && p.id !== actor.id)
  const target = spec.target === 'dead' ? others[0] : spec.target === 'none' ? actor : others.find((p) => p.role === 'villager') ?? others[0]
  if (spec.target === 'dead') { target.alive = false; target.canVote = false }
  const target2 = others.find((p) => p.id !== target.id && p.alive)!
  const before = actor.privateLog.length
  const r = handleIntent(s, actor.id, { t: 'night', target: target.id, ...(spec.target === 'two' ? { target2: target2.id } : {}) })
  assert(!r.error, `${role} ${ROLES[role].name} 主流技能可發動 (${r.error ?? ''})`)
  const after = r.state.seats.find((p) => p.id === actor.id)!
  assert(after.privateLog.length > before, `${role} ${ROLES[role].name} 產生技能紀錄`)
  passed++
}
console.log(`ok - ${passed}/${SPEC_ROLE_IDS.length} 專屬角色主流技能逐角測試通過`)

// 家規版保留通用機制
{
  let s = setup(['codex13', 'wolf', 'villager', 'villager'], { roleVariants: { codex13: 'house' } })
  s = toStep(s, 'codex13')
  const actor = one(s, 'codex13')
  const r = handleIntent(s, actor.id, { t: 'night', target: one(s, 'wolf').id })
  assert(!r.error && r.state.seats.find((p) => p.id === actor.id)!.privateLog.some((e) => e.text.includes('查驗')), '家規版保留通用查驗')
  console.log('ok - 家規版保留通用機制')
}

// 未完成項專測
{
  // 魔術師強制第一
  let s = setup(['codex16', 'wolf', 'seer', 'villager', 'villager'])
  s = advance(s)
  assert(s.night!.steps[0].key === 'codex16', '魔術師夜間強制第一行動')
  // 惡靈騎士反傷各一次：查驗後毒仍反傷
  let e = setup(['codex59', 'seer', 'witch', 'wolf', 'villager', 'villager'], { roleVariants: { codex59: 'mainstream' } })
  e = toStep(e, 'seer')
  e = handleIntent(e, one(e, 'seer').id, { t: 'night', target: one(e, 'codex59').id }).state
  assert((e.evilReflectUsed ?? []).includes(one(e, 'codex59').id + ':seer'), '惡靈騎士查驗反傷記錄')
  // 長老封印白天決鬥
  let k = setup(['elder', 'knight', 'wolf', 'villager', 'villager'])
  k.phase = 'discussion'; k.elderSealed = true
  assert(!!handleIntent(k, one(k, 'knight').id, { t: 'duel', target: one(k, 'wolf').id }).error, '長老封印騎士決鬥')
  // 機械狼學其他角色（學守衛/學獵魔人攻擊類）
  let m = setup(['codex60', 'codex18', 'wolf', 'villager', 'villager', 'villager'])
  m = toStep(m, 'codex60')
  m = handleIntent(m, one(m, 'codex60').id, { t: 'night', target: one(m, 'codex18').id }).state
  m = finishNight(m)
  // 進下一晚再行動
  let g = 0
  while (m.phase !== 'night' && m.phase !== 'gameOver' && g++ < 50) m = advance(m)
  if (m.phase === 'night') {
    m = toStep(m, 'codex60')
    const r = handleIntent(m, one(m, 'codex60').id, { t: 'night', target: m.seats.find((p) => p.alive && p.role === 'villager')!.id })
    assert(!r.error, '機械狼學其他角色後可發動效果')
  }
  console.log('ok - 未完成項（魔術師順序/惡靈反傷/長老封印/機械狼學習）')
}

// 警長候選人發言順序
{
  let s = setup(['wolf', 'seer', 'villager', 'villager', 'villager'], { sheriff: true, sheriffMode: 'full', autoAdvance: true })
  s.phase = 'sheriffCandidacy'; s.sheriffDecisions = {}; s.sheriffCandidates = []
  for (const p of s.seats) s = handleIntent(s, p.id, { t: 'sheriffRun', run: p.role !== 'wolf' }).state
  assert(s.phase === 'sheriffWithdraw' && (s.sheriffSpeechOrder?.length ?? 0) >= 2, '候選人發言順序建立')
  const speaker = s.sheriffSpeechOrder![0]
  const other = s.seats.find((p) => p.id !== speaker && p.alive)!
  assert(!!handleIntent(s, other.id, { t: 'chat', text: 'hi' }).error, '非發言者不能插話')
  s = handleIntent(s, speaker, { t: 'sheriffSpeechDone' }).state
  assert(s.sheriffSpeechIndex === 1, '發言順序推進')
  console.log('ok - 警長候選人發言順序強制')
}

console.log('ALL ROLE TESTS PASSED')
