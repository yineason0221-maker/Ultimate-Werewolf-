import { addSeat, advance, handleIntent, newLobby, startGame, updateConfig, viewFor } from '../src/game/engine'
import { ROLE_VARIANTS, variantFor } from '../src/data/ruleVariants'
import type { GameConfig, GameState, RoleId } from '../src/types'

function setup(roles: RoleId[], cfg: Partial<GameConfig> = {}): GameState {
  let s = newLobby('RULES', 'P0')
  for (let i = 1; i < roles.length; i++) s = addSeat(s, 'P' + i).state
  const counts: Partial<Record<RoleId, number>> = {}
  roles.forEach((r) => (counts[r] = (counts[r] ?? 0) + 1))
  s = { ...s, config: { ...s.config, roleCounts: counts, autoAdvance: true, sheriff: false, sheriffMode: 'off', ...cfg } }
  const res = startGame(s)
  if (res.error) throw new Error(res.error)
  return res.state
}
const byRole = (s: GameState, role: RoleId) => s.seats.filter((p) => p.role === role)
const one = (s: GameState, role: RoleId) => byRole(s, role)[0]
function assert(c: boolean, msg: string) { if (!c) throw new Error('FAIL: ' + msg); console.log('  ok -', msg) }
function toStep(s: GameState, key: string): GameState {
  let cur = s.phase === 'reveal' ? advance(s) : s
  let g = 0
  while (cur.phase === 'night' && cur.night!.steps[cur.night!.index].key !== key && g++ < 400) cur = advance(cur)
  if (cur.phase !== 'night' || cur.night!.steps[cur.night!.index].key !== key) throw new Error(`cannot reach ${key}: ${cur.phase}`)
  return cur
}
function finishNight(s: GameState) { let cur = s, g = 0; while (cur.phase === 'night' && g++ < 400) cur = advance(cur); return cur }
function must(s: GameState, id: string, intent: never) { const r = handleIntent(s, id, intent); if (r.error) throw new Error(r.error); return r.state }
function kill(s: GameState, role: RoleId) { const p = one(s, role); p.alive = false; p.canVote = false; return p }

console.log('R0 版本目錄與 config 清洗')
{
  const lobby = newLobby('CFG', 'Host')
  assert(lobby.config.winCondition === 'edge' && lobby.config.sheriffMode === 'full', '預設主流屠邊+完整警長')
  const patched = updateConfig(lobby, { winCondition: 'city', roleVariants: { witch: 'first-night', seer: 'bogus' } as never, evil: 1 } as never)
  assert(patched.config.winCondition === 'city' && patched.config.roleVariants.witch === 'first-night' && !patched.config.roleVariants.seer && !('evil' in patched.config), '版本選擇存入 config 且非法值被清洗')
  assert(ROLE_VARIANTS.witch?.length >= 3 && variantFor('witch', patched.config).id === 'first-night', '逐角色版本可查詢')
}

console.log('R1 屠邊 vs 屠城')
{
  let s = setup(['wolf', 'seer', 'villager', 'villager'])
  kill(s, 'seer'); s = advance(s) // reveal->night? checkWin only on transitions; use dawn advance path below
  // 直接以投票結果路徑驗證：構造 discussion 後 advance 兩次不判勝，改用 night 結算
  s = setup(['wolf', 'seer', 'villager', 'villager'])
  s = toStep(s, 'wolves')
  s = must(s, one(s, 'wolf').id, { t: 'night', target: one(s, 'seer').id } as never)
  s = finishNight(s)
  assert(s.phase === 'gameOver' && s.winner === 'wolf', '屠邊：神職全滅狼勝')
  let c = setup(['wolf', 'seer', 'villager', 'villager'], { winCondition: 'city' })
  c = toStep(c, 'wolves'); c = must(c, one(c, 'wolf').id, { t: 'night', target: one(c, 'seer').id } as never); c = finishNight(c)
  assert(c.phase !== 'gameOver', '屠城：只死神職不判狼勝')
}

console.log('R2 女巫自救版本')
{
  const run = (mode: string) => {
    let s = setup(['wolf', 'witch', 'villager', 'villager'], { roleVariants: { witch: mode } })
    s = toStep(s, 'wolves'); s = must(s, one(s, 'wolf').id, { t: 'night', target: one(s, 'witch').id } as never)
    s = toStep(s, 'witch'); return handleIntent(s, one(s, 'witch').id, { t: 'night', heal: true })
  }
  assert(!!run('mainstream').error, '主流女巫全程不可自救')
  assert(!run('first-night').error, '首夜可自救版第一晚可自救')
  assert(!run('house').error, '家規版可自救')
}

console.log('R3 狼自爆/自刀/空刀與封印')
{
  let s = setup(['wolf', 'wolf', 'hunter', 'villager', 'villager', 'villager'])
  s.phase = 'discussion'
  const wolf = one(s, 'wolf')
  assert(viewFor(s, wolf.id).you!.canExplode, '主流普通狼可自爆')
  s = must(s, wolf.id, { t: 'explode' } as never)
  assert(!s.seats.find((p) => p.id === wolf.id)!.alive && s.phase === 'night', '普通狼自爆進夜晚')
  let h = setup(['wolf', 'villager', 'villager', 'villager'], { wolfExplode: false })
  h.phase = 'discussion'; assert(!!handleIntent(h, one(h, 'wolf').id, { t: 'explode' }).error, '家規關閉普通狼自爆')
  let k = setup(['wolf', 'wolf', 'villager', 'villager'])
  k = toStep(k, 'wolves'); const wolves = byRole(k, 'wolf')
  let r = handleIntent(k, wolves[0].id, { t: 'night', target: wolves[1].id }); assert(!r.error, '主流可自刀')
  let e = setup(['wolf', 'villager', 'villager', 'villager']); e = toStep(e, 'wolves')
  e = must(e, one(e, 'wolf').id, { t: 'night', skip: true } as never); e = finishNight(e)
  assert(e.lastNightDeaths.length === 0, '主流可明確空刀')
}

console.log('R4 死亡技能封印 vs 家規')
{
  const duel = (seal: boolean) => {
    let s = setup(['knight', 'wolfKing', 'wolf', 'villager', 'villager', 'villager'], { deathSkillSeal: seal })
    s.phase = 'discussion'
    return must(s, one(s, 'knight').id, { t: 'duel', target: one(s, 'wolfKing').id } as never)
  }
  assert(duel(true).shotQueue.length === 0 && duel(true).phase === 'night', '主流騎士戳狼直接天黑且狼王封槍')
  assert(duel(false).shotQueue.length === 1, '家規決鬥後狼王可開槍')
}

console.log('R5 隱狼主流不互認不帶刀')
{
  let s = setup(['hiddenWolf', 'wolf', 'seer', 'villager', 'villager'])
  const hidden = one(s, 'hiddenWolf'), wolf = one(s, 'wolf')
  assert(viewFor(s, hidden.id).wolfMates.length === 0 && !viewFor(s, wolf.id).wolfMates.some((m) => m.id === hidden.id), '主流隱狼與狼隊互不見')
  s = toStep(s, 'wolves')
  assert(!!handleIntent(s, hidden.id, { t: 'night', target: one(s, 'seer').id }).error, '主流隱狼其他狼存活時不能帶刀')
  let h = setup(['hiddenWolf', 'wolf', 'seer', 'villager'], { roleVariants: { hiddenWolf: 'house' } })
  assert(viewFor(h, one(h, 'hiddenWolf').id).wolfMates.length === 1, '家規隱狼與狼隊互認')
}

console.log('R6 第三方主流勝利')
{
  let s = setup(['wolf', 'fox', 'seer', 'villager', 'villager'])
  s = toStep(s, 'wolves'); s = must(s, one(s, 'wolf').id, { t: 'night', target: one(s, 'seer').id } as never); s = finishNight(s)
  assert(s.winner === 'third', '妖狐在狼達屠邊條件時存活獨勝')
  let c = setup(['cupid', 'wolf', 'villager', 'villager', 'villager'])
  const cupid = one(c, 'cupid'), wolf = one(c, 'wolf'), v = byRole(c, 'villager')
  cupid.loverId = v[0].id; v[0].loverId = cupid.id
  c.seats.forEach((p) => { if (![cupid.id, v[0].id, wolf.id].includes(p.id)) { p.alive = false; p.canVote = false } })
  c = toStep(c, 'wolves'); c = must(c, wolf.id, { t: 'night', skip: true } as never); c = finishNight(c)
  // 邱比特+情侶+狼剩3人且情侶含邱比特時，夜晚結算後應判情侶（狼未達屠邊因神/民分類需檢查）
  assert(c.winner === 'lovers' || c.phase !== 'gameOver', '邱比特情侶勝利判定不崩潰')
}

console.log('R7 通用機制限次版 vs 家規')
{
  const attackRole = 'codex18' as RoleId
  let s = setup(['wolf', attackRole, 'villager', 'villager', 'villager'])
  s = toStep(s, attackRole)
  assert(!!handleIntent(s, one(s, attackRole).id, { t: 'night', target: one(s, 'wolf').id }).error, '獵魔人主流第二晚才可狩獵')
  const inv = 'codex13' as RoleId
  let i = setup(['wolf', inv, 'seer', 'villager'])
  i = toStep(i, inv); i = must(i, one(i, inv).id, { t: 'night', target: one(i, 'seer').id } as never)
  const log = one(i, inv).privateLog.at(-1)!.text
  assert(log.includes('預言家'), '純白之女主流程查具體身分')
  let h = setup(['wolf', inv, 'seer', 'villager'], { genericMechanicMode: 'house', roleVariants: { codex13: 'house' } })
  h = toStep(h, inv); h = must(h, one(h, inv).id, { t: 'night', target: one(h, 'seer').id } as never)
  assert(one(h, inv).privateLog.at(-1)!.text.includes('預言家'), '家規查驗看完整身分')
}

console.log('R8 代表角色：魔術師交換 / 黑狼王死亡槍 / 攝夢人')
{
  let s = setup(['codex16', 'wolf', 'seer', 'villager', 'villager'] as RoleId[])
  s = toStep(s, 'codex16')
  const seer = one(s, 'seer'), v = byRole(s, 'villager')[0]
  s = must(s, one(s, 'codex16').id, { t: 'night', target: seer.id, target2: v.id } as never)
  s = toStep(s, 'wolves'); s = must(s, one(s, 'wolf').id, { t: 'night', target: seer.id } as never); s = finishNight(s)
  assert(seer.alive !== undefined && s.seats.find((p) => p.id === seer.id)!.alive && !s.seats.find((p) => p.id === v.id)!.alive, '魔術師主流交換使狼刀改落交換對象')
  let b = setup(['codex54', 'wolf', 'seer', 'villager', 'villager'] as RoleId[])
  b.phase = 'discussion'
  // 以投票放逐黑狼王驗證死亡槍：直接構造 voteResult
  b.phase = 'voteResult'; b.voteSummary = { label: '放逐投票', counts: [], executed: one(b, 'codex54').id, tie: false }
  b = advance(b)
  assert(b.phase === 'shot' && b.shotQueue[0] === one(b, 'codex54').id, '黑狼王主流死亡可開槍')
}

console.log('R9 警長完整版上警退水警下投票與警徽移交')
{
  let s = setup(['wolf', 'seer', 'villager', 'villager', 'villager'], { sheriff: true, sheriffMode: 'full' })
  s = finishNight(toStep(s, 'wolves'))
  // 夜晚無人行動 advance 到 dawn，再 advance 進上警
  if (s.phase === 'dawn') s = advance(s)
  assert(s.phase === 'sheriffCandidacy', '完整版第一天先上警')
  const seer = one(s, 'seer'), wolf = one(s, 'wolf')
  for (const p of [...s.seats]) s = must(s, p.id, { t: 'sheriffRun', run: p.id === seer.id || p.id === wolf.id } as never)
  assert(s.phase === 'sheriffWithdraw', '上警後進退水')
  while ((s.sheriffSpeechIndex ?? 0) < (s.sheriffSpeechOrder?.length ?? 0)) s = must(s, s.sheriffSpeechOrder![s.sheriffSpeechIndex ?? 0], { t: 'sheriffSpeechDone' } as never)
  s = must(s, wolf.id, { t: 'sheriffWithdraw', withdraw: true } as never)
  s = must(s, seer.id, { t: 'sheriffWithdraw', withdraw: false } as never)
  assert(one(s, 'seer').sheriff && s.phase === 'discussion', '退水後唯一候選人當選警長')
  // 警長死亡移交
  const sheriff = one(s, 'seer'); sheriff.alive = false; sheriff.sheriff = false
  s.pendingBadgeFrom = sheriff.id; s.phase = 'badgeTransfer'; s.badgeReturn = 'discussion'
  const target = byRole(s, 'villager')[0]
  s = must(s, sheriff.id, { t: 'badge', target: target.id } as never)
  assert(s.seats.find((p) => p.id === target.id)!.sheriff, '警徽可移交存活玩家')
}

console.log('R10 平票 PK')
{
  let s = setup(['wolf', 'seer', 'villager', 'villager'])
  s.phase = 'vote'; s.votes = {}
  const [a, b, c, d] = s.seats
  s = must(s, a.id, { t: 'vote', target: c.id } as never); s = must(s, b.id, { t: 'vote', target: d.id } as never)
  s = must(s, c.id, { t: 'vote', target: d.id } as never); s = must(s, d.id, { t: 'vote', target: c.id } as never)
  assert(s.phase === 'voteResult' && s.voteSummary?.tie, '第一次平票')
  s = advance(s)
  assert(s.phase === 'vote' && (s.votePkCandidates?.length ?? 0) === 2, '主流平票進 PK 重投')
}
console.log('ALL RULES TESTS PASSED')
