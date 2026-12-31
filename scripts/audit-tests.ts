import { addSeat, advance, handleIntent, newLobby, startGame, updateConfig, viewFor } from '../src/game/engine'
import { ROLE_LIST, roleMechanic } from '../src/data/roles'
import type { GameState, RoleId } from '../src/types'

function setup(roles: RoleId[], cfg: Record<string, unknown> = {}): GameState {
  let s = newLobby('AUDIT', 'P0')
  for (let i = 1; i < roles.length; i++) s = addSeat(s, 'P' + i).state
  const counts: Partial<Record<RoleId, number>> = {}
  roles.forEach((r) => (counts[r] = (counts[r] ?? 0) + 1))
  s = { ...s, config: { ...s.config, roleCounts: counts, autoAdvance: true, sheriff: false, witchSelfSave: false, ...cfg } as typeof s.config }
  const res = startGame(s)
  if (res.error) throw new Error(res.error)
  return res.state
}
const byRole = (s: GameState, role: RoleId) => s.seats.filter((p) => p.role === role)
function assert(c: boolean, msg: string) {
  if (!c) throw new Error('FAIL: ' + msg)
  console.log('  ok -', msg)
}
function toStep(s: GameState, key: string): GameState {
  let cur = s.phase === 'reveal' ? advance(s) : s
  let guard = 0
  while (cur.phase === 'night' && cur.night!.steps[cur.night!.index].key !== key && guard++ < 300) {
    cur = advance(cur)
  }
  if (cur.phase !== 'night' || cur.night!.steps[cur.night!.index].key !== key) {
    throw new Error(`cannot reach step ${key}, phase=${cur.phase}`)
  }
  return cur
}
function finishNight(s: GameState): GameState {
  let cur = s
  let guard = 0
  while (cur.phase === 'night' && guard++ < 300) cur = advance(cur)
  return cur
}
const codexWith = (mechanic: string) => ROLE_LIST.find((r) => r.id.startsWith('codex') && !['codex12','codex16','codex18','codex54','codex58','codex59','codex60'].includes(r.id) && roleMechanic(r.id) === mechanic)!.id

console.log('A1. guardLast 不外洩給非守衛')
{
  let s = setup(['wolf', 'guard', 'villager', 'villager'])
  const villager = byRole(s, 'villager')[0]
  s = { ...s, guardLast: villager.id }
  const wolfView = viewFor(s, byRole(s, 'wolf')[0].id)
  const guardView = viewFor(s, byRole(s, 'guard')[0].id)
  assert(wolfView.you!.guardLast === null, '狼人看不到守衛上一晚守護目標')
  assert(guardView.you!.guardLast === villager.id, '守衛自己看得到上一晚守護目標')
}

console.log('A2. 雙守衛各自守護都生效')
{
  let s = setup(['wolf', 'guard', 'guard', 'villager', 'villager', 'villager'])
  s = toStep(s, 'guard')
  const guards = byRole(s, 'guard')
  const villagers = byRole(s, 'villager')
  let r = handleIntent(s, guards[0].id, { t: 'night', target: villagers[0].id })
  if (r.error) throw new Error(r.error)
  r = handleIntent(r.state, guards[1].id, { t: 'night', target: villagers[1].id })
  if (r.error) throw new Error(r.error)
  const night = r.state.night!
  const protectedIds = [...(night.protectedTargets ?? []), ...Object.values(night.guardTargets ?? {}), night.guardTarget].filter(Boolean)
  assert(protectedIds.includes(villagers[0].id) && protectedIds.includes(villagers[1].id), '兩位守衛的守護目標都被記錄')
}

console.log('A3. 雙女巫各自毒藥都生效')
{
  let s = setup(['wolf', 'witch', 'witch', 'villager', 'villager', 'villager', 'villager'])
  s = toStep(s, 'wolves')
  const villagers = byRole(s, 'villager')
  let r = handleIntent(s, byRole(s, 'wolf')[0].id, { t: 'night', target: villagers[0].id })
  if (r.error) throw new Error(r.error)
  s = toStep(r.state, 'witch')
  const witches = byRole(s, 'witch')
  r = handleIntent(s, witches[0].id, { t: 'night', target: villagers[1].id })
  if (r.error) throw new Error(r.error)
  r = handleIntent(r.state, witches[1].id, { t: 'night', target: villagers[2].id })
  if (r.error) throw new Error(r.error)
  s = finishNight(r.state)
  const alive = (id: string) => s.seats.find((p) => p.id === id)!.alive
  assert(!alive(villagers[1].id) && !alive(villagers[2].id), '兩位女巫的毒藥目標都死亡')
}

console.log('A4. 連結技能不能拆散既有情侶')
{
  const linkRole = codexWith('link')
  let s = setup(['wolf', linkRole, 'villager', 'villager', 'villager', 'villager'])
  const villagers = byRole(s, 'villager')
  villagers[0].loverId = villagers[1].id
  villagers[1].loverId = villagers[0].id
  s = toStep(s, linkRole)
  const actor = byRole(s, linkRole)[0]
  const r = handleIntent(s, actor.id, { t: 'night', target: villagers[0].id, target2: villagers[2].id })
  assert(!!r.error, '連結已有戀人者被拒絕')
}

console.log('A5. 復活廣播不洩漏施術者身分')
{
  const reviveRole = codexWith('revive')
  let s = setup(['wolf', reviveRole, 'villager', 'villager', 'villager'], { roleVariants: { [reviveRole]: 'house' } })
  const dead = byRole(s, 'villager')[0]
  dead.alive = false
  dead.canVote = false
  s = toStep(s, reviveRole)
  const actor = byRole(s, reviveRole)[0]
  const r = handleIntent(s, actor.id, { t: 'night', target: dead.id })
  if (r.error) throw new Error(r.error)
  assert(r.state.seats.find((p) => p.id === dead.id)!.alive, '復活成功')
  assert(!r.state.broadcasts.some((b) => b.text.includes(actor.name)), '廣播不出現復活施術者名字')
}

console.log('A6. 複製女巫後取得藥水')
{
  const copyRole = codexWith('copy')
  let s = setup(['wolf', copyRole, 'witch', 'villager', 'villager'], { roleVariants: { [copyRole]: 'house' } })
  s = toStep(s, copyRole)
  const actor = byRole(s, copyRole)[0]
  const witch = byRole(s, 'witch')[0]
  const r = handleIntent(s, actor.id, { t: 'night', target: witch.id })
  if (r.error) throw new Error(r.error)
  s = finishNight(r.state)
  const copied = s.seats.find((p) => p.id === actor.id)!
  assert(copied.role === 'witch', '複製後角色變為女巫')
  assert(!!s.potions[actor.id]?.heal && !!s.potions[actor.id]?.poison, '複製女巫後有解藥與毒藥可用')
}

console.log('A7. 亡者頻道與 config 白名單')
{
  let s = setup(['wolf', 'villager', 'villager', 'villager'])
  s.chat.push({ id: 'x', from: 'a', name: 'A', text: 'dead secret', at: Date.now(), channel: 'dead' })
  assert(!viewFor(s, null).chat.some((c) => c.text === 'dead secret'), '無身分檢視者看不到亡者頻道')
  const lobby = newLobby('CFG01', 'Host')
  const patched = updateConfig(lobby, { discussSeconds: 240, evil: 'x' } as never)
  assert(!('evil' in patched.config), 'config 未知欄位被過濾')
}
console.log('A8. 女巫解藥用完後看不到刀口、烏鴉不能連咒')
{
  let s = setup(['wolf', 'witch', 'raven', 'villager', 'villager', 'villager'])
  s = toStep(s, 'wolves')
  const villagers = byRole(s, 'villager')
  let r = handleIntent(s, byRole(s, 'wolf')[0].id, { t: 'night', target: villagers[0].id })
  if (r.error) throw new Error(r.error)
  s = toStep(r.state, 'witch')
  const witch = byRole(s, 'witch')[0]
  assert(viewFor(s, witch.id).witchVictim === villagers[0].name, '解藥還在時女巫看得到刀口')
  s.potions[witch.id].heal = false
  assert(viewFor(s, witch.id).witchVictim === null, '解藥用完後女巫看不到刀口')
  s.ravenLast = villagers[1].id
  s = toStep(s, 'raven')
  const bad = handleIntent(s, byRole(s, 'raven')[0].id, { t: 'night', target: villagers[1].id })
  assert(!!bad.error, '烏鴉不能連續兩晚詛咒同一人')
}
console.log('ALL AUDIT TESTS PASSED')
