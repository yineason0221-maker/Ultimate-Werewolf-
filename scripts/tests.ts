import { addSeat, advance, handleIntent, newLobby, startGame, updateConfig } from '../src/game/engine'
import { NIGHT_STEP_DEFS, patchFromRuleSet, sanitizeNightOrder } from '../src/data/ruleSets'
import { CODEX } from '../src/data/codex'
import { codexRoleId, isWolfRole, ROLE_LIST, ROLES, roleMechanic } from '../src/data/roles'
import type { GameState, NightState, RoleId, Intent } from '../src/types'

function setup(roles: RoleId[], opts: { sheriff?: boolean; roleVariants?: Record<string,string> } = {}): GameState {
  let s = newLobby('TST01', 'P0')
  for (let i = 1; i < roles.length; i++) s = addSeat(s, 'P' + i).state
  const counts: Partial<Record<RoleId, number>> = {}
  roles.forEach((r) => (counts[r] = (counts[r] ?? 0) + 1))
  s = {
    ...s,
    config: { ...s.config, roleCounts: counts, autoAdvance: true, sheriff: opts.sheriff ?? false, sheriffMode: opts.sheriff ? 'simple' : 'off', witchSelfSave: true, roleVariants: { witch: 'house', ...(opts.roleVariants ?? {}) } },
  }
  const res = startGame(s)
  if (res.error) throw new Error(res.error)
  return res.state
}
const seat = (s: GameState, name: string) => s.seats.find((p) => p.name === name)!
const isAlive = (s: GameState, name: string) => seat(s, name).alive
const byRole = (s: GameState, role: RoleId) => s.seats.find((p) => p.role === role)!
const nameOfRole = (s: GameState, role: RoleId) => byRole(s, role).name
function assert(c: boolean, msg: string) {
  if (!c) throw new Error('FAIL: ' + msg)
  console.log('  ok -', msg)
}

// 0. 房主切換規則版本與自訂設定
{
  console.log('0. 規則版本設定')
  const lobby = newLobby('RULE1', 'Host')
  const family = updateConfig(lobby, patchFromRuleSet('tw-family'))
  assert(family.config.ruleSetId === 'tw-family', '套用台灣家規版本')
  assert(family.config.nightOrder.indexOf('seer') < family.config.nightOrder.indexOf('witch'), '套用家規夜間順序')

  const custom = updateConfig(family, { roleCounts: { wolf: 2, seer: 1 } })
  assert(custom.config.ruleSetId === 'custom', '手動更改角色後標示為自訂')
  const timed = updateConfig(family, { discussSeconds: 240 })
  assert(timed.config.ruleSetId === 'tw-family', '只調整時間時保留規則版本')

  const defaultOrder = patchFromRuleSet('classic').nightOrder!
  const thirdStep = ROLE_LIST.find((role) => role.id.startsWith('codex') && role.team === 'third')!
  const goodStep = ROLE_LIST.find((role) => role.id.startsWith('codex') && role.team === 'good')!
  const wolfStep = ROLE_LIST.find((role) => role.id.startsWith('codex') && role.team === 'wolf')!
  assert(defaultOrder.indexOf(thirdStep.id) < defaultOrder.indexOf('guard'), '預設先安排第三方行動')
  assert(defaultOrder.indexOf('guard') < defaultOrder.indexOf(goodStep.id), '預設好人角色接續行動')
  assert(defaultOrder.indexOf('wolfBeauty') < defaultOrder.indexOf(wolfStep.id), '預設狼人特殊行動在狼隊後')
  assert(
    sanitizeNightOrder(['guard', 'wolves', 'witch', 'seer']).includes(goodStep.id),
    '舊房間的夜晚順序會補上新增角色',
  )
}

// 0b. 自訂夜晚順序並支援 133 位玩家入座
{
  console.log('0b. 夜晚順序與大型房間')
  let lobby = newLobby('ORDER1', 'Host')
  for (let i = 1; i < 5; i++) lobby = addSeat(lobby, `Order${i}`).state
  const roleCounts: Partial<Record<RoleId, number>> = {
    wolf: 1,
    guard: 1,
    seer: 1,
    witch: 1,
    villager: 1,
  }
  lobby = updateConfig(lobby, {
    ...patchFromRuleSet('tw-family'),
    roleCounts,
    nightOrder: ['guard', 'wolves', 'seer', 'witch'],
  })
  const start = startGame(lobby)
  if (start.error) throw new Error(start.error)
  const night = advance(start.state)
  assert(
    night.night?.steps.map((step) => step.key).join(',') === 'guard,wolves,seer,witch',
    '遊戲夜間依房主設定順序點名',
  )

  let largeLobby = newLobby('MASS1', 'P0')
  for (let i = 1; i < 133; i++) largeLobby = addSeat(largeLobby, `P${i}`).state
  largeLobby = updateConfig(largeLobby, { roleCounts: { wolf: 1, seer: 1, villager: 1 } })
  const largeGame = startGame(largeLobby)
  assert(!largeGame.error && largeGame.state.seats.length === 133, '不設 12 人上限，133 位玩家可開局')
}

// 0c. 角色圖鑑全數可配置，新增角色都有夜間行動步驟
{
  console.log('0c. 133 個角色可玩')
  assert(ROLE_LIST.length === 133 && ROLE_LIST.length === CODEX.length, '133 筆圖鑑角色全部可玩')
  assert(
    CODEX.every((entry) => {
      const id = codexRoleId(entry.num)
      return !!id && ROLES[id]?.id === id
    }),
    '每筆圖鑑資料都對應到可玩角色（包含不同譯名）',
  )
  assert(
    ROLE_LIST.filter((role) => role.id.startsWith('codex') && role.night).every((role) =>
      NIGHT_STEP_DEFS.some((step) => step.role === role.id),
    ),
    '每個新增的夜間角色都有可調整的行動順序項目',
  )
  let allPlayable = true
  let failedRole = ''
  let failureReason = ''
  for (const [index, role] of ROLE_LIST.entries()) {
    let lobby = newLobby(`ROLE${index}`, `Host${index}`)
    for (let player = 1; player < 4; player++) {
      lobby = addSeat(lobby, `P${index}-${player}`).state
    }
    const counts: Partial<Record<RoleId, number>> = { [role.id]: 1 }
    if (!isWolfRole(role.id)) counts.wolf = 1
    const assigned = Object.values(counts).reduce<number>((sum, count) => sum + (count ?? 0), 0)
    counts.villager = (counts.villager ?? 0) + Math.max(0, 4 - assigned)
    lobby = updateConfig(lobby, { roleCounts: counts, autoAdvance: false, roleVariants: { [role.id]: 'house' } })
    const started = startGame(lobby)
    if (started.error || !started.state.seats.some((player) => player.role === role.id)) {
      allPlayable = false
      failedRole = role.id
      failureReason = started.error ?? '角色沒有分配到座位'
      break
    }
    if (role.id.startsWith('codex') && role.id !== 'codex54') { // 黑狼王主流版無夜間行動，死亡槍在 rules-tests 驗證
      const night = advance(started.state)
      if (!night.night?.steps.some((step) => step.key === role.id && step.role === role.id)) {
        allPlayable = false
        failedRole = role.id
        failureReason = '找不到夜間行動步驟'
        break
      }
      let actionState = night
      let stepsChecked = 0
      while (
        actionState.phase === 'night' &&
        actionState.night?.steps[actionState.night.index]?.key !== role.id &&
        stepsChecked++ < 200
      ) {
        actionState = advance(actionState)
      }
      const mechanic = roleMechanic(role.id)
      const actor = actionState.seats.find((player) => player.alive && player.role === role.id)
      const target = actionState.seats.find(
        (player) =>
          player.alive &&
          player.id !== actor?.id &&
          (mechanic !== 'attack' || !isWolfRole(player.role)),
      )
      if (!actor || !target || mechanic === 'none' || actionState.phase !== 'night') {
        allPlayable = false
        failedRole = role.id
        failureReason = `行動前置條件不足（mechanic=${mechanic}, phase=${actionState.phase}）`
        break
      }
      if (mechanic === 'revive') {
        target.alive = false
        target.canVote = false
      }
      const second = actionState.seats.find(
        (player) => player.alive && player.id !== actor.id && player.id !== target.id,
      )
      if (role.id === 'codex18') actionState.day = Math.max(actionState.day, 2)
      const action = handleIntent(actionState, actor.id, {
        t: 'night',
        target: target.id,
        ...((mechanic === 'link' || role.id === 'codex16') && second ? { target2: second.id } : {}),
      })
      if (action.error) {
        allPlayable = false
        failedRole = role.id
        failureReason = action.error
        break
      }
      const nightState = action.state.night!
      const effectApplied =
        mechanic === 'investigate'
          ? action.state.seats.find((player) => player.id === actor.id)!.privateLog.some((entry) =>
              entry.text.includes(target.name),
            )
          : mechanic === 'protect'
            ? nightState.protectedTargets.includes(target.id) || nightState.dreamTarget === target.id
            : mechanic === 'attack'
              ? nightState.roleKills.includes(target.id) || nightState.extraDeaths.length > 0
              : mechanic === 'voteBonus'
                ? nightState.voteBonusTargets.includes(target.id)
                : mechanic === 'silence'
                  ? nightState.silencedTargets.includes(target.id)
                  : mechanic === 'copy' || mechanic === 'convert'
                    ? nightState.roleChanges.some((change) => change.mechanic === mechanic) || (nightState.swaps?.length ?? 0) > 0 || !!action.state.mechLearned?.[actor.id]
                    : mechanic === 'link'
                      ? !!second && seat(action.state, target.name).loverId === second.id
                      : mechanic === 'revive'
                        ? seat(action.state, target.name).alive
                        : false
      if (!effectApplied) {
        allPlayable = false
        failedRole = role.id
        failureReason = `技能沒有套用效果（mechanic=${mechanic}, target=${target.name}, notes=${action.state.seats.find((player) => player.id === actor.id)?.privateLog.map((entry) => entry.text).join(';')})`
        break
      }
    }
  }
  if (!allPlayable) console.error(`角色測試失敗：${failedRole}，${failureReason}`)
  assert(allPlayable, '133 個角色皆可配置，且每個新增角色的夜間技能都能成功送出並產生效果')
}

// 0d. 驗證通用家規技能都能執行
{
  console.log('0d. 通用角色技能')
  const mechanics = [
    'investigate',
    'protect',
    'attack',
    'voteBonus',
    'silence',
    'copy',
    'convert',
    'link',
    'revive',
  ] as const
  for (const mechanic of mechanics) {
    const role = ROLE_LIST.find((candidate) => candidate.id.startsWith('codex') && !['codex12','codex16','codex18','codex54','codex58','codex59','codex60'].includes(candidate.id) && roleMechanic(candidate.id) === mechanic)
    if (!role) throw new Error(`缺少家規技能：${mechanic}`)
    let s = setup([role.id, 'wolf', 'villager', 'villager'], { roleVariants: { [role.id]: 'house' } })
    s = { ...s, config: { ...s.config, autoAdvance: false } }
    s = advance(s)
    while (s.phase === 'night' && s.night?.steps[s.night.index]?.key !== role.id) s = advance(s)
    if (s.phase !== 'night' || s.night?.steps[s.night.index]?.key !== role.id) {
      throw new Error(`找不到技能行動步驟：${mechanic}`)
    }
    const actor = s.seats.find((player) => player.role === role.id && player.alive)!
    const target = s.seats.find(
      (player) =>
        player.alive &&
        player.id !== actor.id &&
        (!['attack', 'protect'].includes(mechanic) || !isWolfRole(player.role)),
    )!
    if (mechanic === 'revive') {
      target.alive = false
      target.deathReason = 'wolf'
    }
    const second = s.seats.find((player) => player.alive && player.id !== actor.id && player.id !== target.id)
    const intent: Intent = {
      t: 'night',
      target: target.id,
      ...((mechanic === 'link' || role.id === 'codex16') && second ? { target2: second.id } : {}),
    }
    if (role.id === 'codex18') s.day = Math.max(s.day, 2)
    const result = handleIntent(s, actor.id, intent)
    if (result.error) throw new Error(`${mechanic} 行動失敗：${result.error}`)
    const n = result.state.night!
    const effectApplied =
      mechanic === 'investigate'
        ? result.state.seats.find((player) => player.id === actor.id)!.privateLog.length > 0
        : mechanic === 'protect'
          ? n.protectedTargets.includes(target.id) || n.dreamTarget === target.id
          : mechanic === 'attack'
            ? n.roleKills.includes(target.id) || n.extraDeaths.length > 0
            : mechanic === 'voteBonus'
              ? n.voteBonusTargets.includes(target.id)
              : mechanic === 'silence'
                ? n.silencedTargets.includes(target.id)
                : mechanic === 'copy' || mechanic === 'convert'
                  ? n.roleChanges.some((change) => change.mechanic === mechanic) || (n.swaps?.length ?? 0) > 0 || !!result.state.mechLearned?.[actor.id]
                  : mechanic === 'link'
                    ? !!second && result.state.seats.find((player) => player.id === target.id)?.loverId === second.id
                    : result.state.seats.find((player) => player.id === target.id)?.alive === true
    if (!effectApplied) throw new Error(`${mechanic} 技能沒有套用效果`)

    if (mechanic === 'protect') {
      const wolf = result.state.seats.find((player) => player.alive && isWolfRole(player.role))!
      result.state.night!.wolfPicks[wolf.id] = target.id
    }
    let resolved = result.state
    let advances = 0
    while (resolved.phase === 'night' && advances++ < 200) resolved = advance(resolved)
    if (advances >= 200) throw new Error(`${mechanic} 夜晚無法結算`)
    const resolvedActor = resolved.seats.find((player) => player.id === actor.id)!
    const resolvedTarget = resolved.seats.find((player) => player.id === target.id)!
    if (mechanic === 'protect' && !resolvedTarget.alive) throw new Error('守護沒有阻止狼刀')
    if (mechanic === 'attack' && resolvedTarget.alive && resolvedActor.alive) throw new Error('攻擊沒有造成死亡')
    if (mechanic === 'silence' && !resolvedTarget.silenced) throw new Error('禁言效果沒有生效')
    if (mechanic === 'copy' && resolvedActor.role !== target.role) throw new Error('複製沒有改變角色')
    if (mechanic === 'convert') {
      const expectedRole = ROLES[actor.role!].team === 'wolf' ? 'wolf' : ROLES[actor.role!].team === 'third' ? 'fox' : 'villager'
      if (resolvedTarget.role !== expectedRole) throw new Error('轉化沒有改變陣營')
    }
    if (mechanic === 'revive' && !resolvedTarget.alive) throw new Error('復活沒有恢復存活狀態')
  }
  assert(true, '查驗、守護、攻擊、投票、禁言、複製、轉化、連結與復活均可執行')
}

// 0e. 第三方最後存活時獲勝
{
  console.log('0e. 第三方勝利')
  let s = setup(['codex82', 'codex83', 'wolf', 'villager'])
  s.config = { ...s.config, thirdPartyWin: 'house', winCondition: 'city' } // 家規第三方勝利
  s.seats.forEach((player) => {
    player.alive = player.role === 'codex82' || player.role === 'codex83'
  })
  s = { ...s, phase: 'voteResult', day: 2 }
  s = advance(s)
  assert(s.phase === 'gameOver' && s.winner === 'third', '狼人與好人退場後第三方獲勝')
}

// 0e2. 狼人必須淘汰所有好人與第三方
{
  console.log('0e2. 狼人勝利條件')
  let s = setup(['wolf', 'wolf', 'villager', 'codex82'])
  s.seats.forEach((player) => {
    player.alive = player.role === 'wolf' || player.role === 'villager'
  })
  s = { ...s, phase: 'voteResult', day: 2 }
  s = advance(s)
  assert(s.phase !== 'gameOver', '狼人數量追平好人時不會提前獲勝')

  s.seats.forEach((player) => {
    player.alive = player.role === 'wolf'
  })
  s = { ...s, phase: 'voteResult', day: 2 }
  s = advance(s)
  assert(s.phase === 'gameOver' && s.winner === 'wolf', '所有好人與第三方淘汰後狼人獲勝')
}

// 0f. 房主席位同時具有玩家行動權
{
  console.log('0f. 房主參與遊戲')
  let s = setup(['seer', 'wolf', 'villager', 'villager'])
  const host = seat(s, 'P0')
  host.role = 'seer'
  s = fakeNight(s, { steps: [{ key: 'seer', label: '預言家（查驗）', role: 'seer' }] })
  const target = s.seats.find((player) => player.alive && player.id !== host.id)!
  const action = handleIntent(s, host.id, { t: 'night', target: target.id })
  assert(host.isAdmin && !action.error, '房主可以使用自己的角色技能')

  s = { ...s, phase: 'vote', votes: {} }
  const vote = handleIntent(s, host.id, { t: 'vote', target: target.id })
  assert(!vote.error && vote.state.votes[host.id] === target.id, '房主可以正常參與投票')
}

function voteAll(s: GameState, targetName: string): GameState {
  s = { ...s, phase: 'vote', day: 1, deadline: Date.now() + 60000, votes: {}, voteSummary: null }
  const target = seat(s, targetName).id
  for (const p of s.seats.filter((x) => x.alive && x.canVote)) {
    const res = handleIntent(s, p.id, { t: 'vote', target })
    if (res.error) throw new Error(res.error)
    s = res.state
  }
  return s
}
function fakeNight(s: GameState, extra: Partial<NightState>): GameState {
  const n: NightState = {
    steps: [{ key: 'quiet', label: '寂靜之夜' }],
    index: 0,
    wolfPicks: {},
    wolfTarget: null,
    guardTarget: null,
    seerTarget: null,
    heal: false,
    poison: null,
    raven: null,
    charm: null,
    cupidA: null,
    cupidB: null,
    graveTarget: null,
    extraDeaths: [],
    protectedTargets: [],
    voteBonusTargets: [],
    silencedTargets: [],
    roleKills: [],
    roleChanges: [],
    acted: {},
    ...extra,
  }
  return { ...s, phase: 'night', day: 2, night: n, deadline: Date.now() + 60000 }
}

// A. 白痴被放逐翻牌
{
  console.log('A. 白痴翻牌')
  let s = setup(['idiot', 'wolf', 'villager', 'villager', 'seer'])
  const idiotName = nameOfRole(s, 'idiot')
  s = voteAll(s, idiotName)
  s = advance(s)
  assert(isAlive(s, idiotName), '白痴存活')
  assert(seat(s, idiotName).revealedIdiot, '白痴翻牌')
  assert(!seat(s, idiotName).canVote, '白痴失去投票權')
}

// B. 小丑被放逐獲勝
{
  console.log('B. 小丑獲勝')
  let s = setup(['joker', 'wolf', 'villager', 'villager', 'seer'])
  s = voteAll(s, nameOfRole(s, 'joker'))
  assert(s.phase === 'voteResult', '進入投票結果')
  s = advance(s)
  assert(s.phase === 'gameOver' && s.winner === 'joker', '小丑被放逐即獲勝')
}

// C. 獵人開槍
{
  console.log('C. 獵人開槍')
  let s = setup(['hunter', 'wolf', 'villager', 'villager', 'seer'])
  const hunter = byRole(s, 'hunter')
  const wolf = byRole(s, 'wolf')
  s = voteAll(s, hunter.name)
  s = advance(s)
  assert(s.phase === 'shot' && s.shotQueue[0] === hunter.id, '獵人死亡後可開槍')
  const res = handleIntent(s, hunter.id, { t: 'shoot', target: wolf.id })
  assert(!res.error, '開槍成功')
  s = res.state
  assert(!isAlive(s, wolf.name), '狼人被帶走')
}

// C2. 獵人夜間被狼人殺死，天亮宣布死訊後仍可開槍
{
  console.log('C2. 獵人夜間死亡開槍')
  let s = setup(['hunter', 'wolf', 'villager', 'villager', 'seer'])
  const hunter = byRole(s, 'hunter')
  const victim = byRole(s, 'villager')
  s = fakeNight(s, { wolfTarget: hunter.id })
  s = advance(s)
  assert(s.phase === 'dawn' && !s.seats.find((p) => p.id === hunter.id)!.alive, '夜間死亡後進入天亮')
  s = advance(s)
  assert(s.phase === 'shot' && s.shotQueue[0] === hunter.id, '天亮後先處理獵人開槍')
  const res = handleIntent(s, hunter.id, { t: 'shoot', target: victim.id })
  assert(!res.error, '天亮時開槍成功')
  s = res.state
  assert(!s.seats.find((p) => p.id === victim.id)!.alive, '獵人帶走一名玩家')
  assert(s.phase === 'discussion', '開槍後回到白天討論，而不是直接天黑')
}

// C3. 多狼人必須在狼人頻道達成共識；可改選，平票則空刀
{
  console.log('C3. 狼人夜間表決')
  let s = setup(['wolf', 'wolf', 'villager', 'villager', 'seer'])
  const wolves = s.seats.filter((p) => p.role === 'wolf')
  const targetA = s.seats.find((p) => p.role === 'villager')!
  const targetB = s.seats.find((p) => p.role === 'seer')!
  s = fakeNight(s, { steps: [{ key: 'wolves', label: '狼人（狩獵）', team: 'wolf' }] })

  let res = handleIntent(s, wolves[0].id, { t: 'night', target: targetA.id })
  assert(!res.error, '第一隻狼人選定目標')
  s = res.state
  res = handleIntent(s, wolves[1].id, { t: 'night', target: targetB.id })
  assert(!res.error, '第二隻狼人可選不同目標')
  s = res.state
  assert(s.phase === 'night', '兩狼目標不同時不會自動結束獵殺')

  res = handleIntent(s, wolves[1].id, { t: 'night', target: targetA.id })
  assert(!res.error, '狼人可以在同一晚更改目標')
  s = res.state
  assert(s.phase === 'dawn' && s.lastNightDeaths.includes(targetA.id), '全體狼人選同一人後自動結算並擊殺')
  assert(s.seats.find((p) => p.id === targetB.id)!.alive, '未被狼隊選中的玩家存活')

  let tie = setup(['wolf', 'wolf', 'villager', 'villager', 'seer'])
  const tieWolves = tie.seats.filter((p) => p.role === 'wolf')
  const a = tie.seats.find((p) => p.role === 'villager')!
  const b = tie.seats.find((p) => p.role === 'seer')!
  tie = fakeNight(tie, { steps: [{ key: 'wolves', label: '狼人（狩獵）', team: 'wolf' }] })
  tie = handleIntent(tie, tieWolves[0].id, { t: 'night', target: a.id }).state
  tie = handleIntent(tie, tieWolves[1].id, { t: 'night', target: b.id }).state
  tie = advance(tie)
  assert(tie.phase === 'dawn' && tie.lastNightDeaths.length === 0, '時間到仍無共識、票數相同時今晚空刀')
}

// D. 白狼王自爆
{
  console.log('D. 白狼王自爆')
  let s = setup(['whiteWolfKing', 'wolf', 'villager', 'villager', 'seer', 'villager'])
  const ww = byRole(s, 'whiteWolfKing')
  const target = byRole(s, 'villager')
  s = { ...s, phase: 'discussion', day: 2, deadline: Date.now() + 60000 }
  const res = handleIntent(s, ww.id, { t: 'explode', target: target.id })
  assert(!res.error, '自爆成功')
  s = res.state
  assert(!ww.alive || !s.seats.find((p) => p.id === ww.id)!.alive, '白狼王死亡')
  assert(!s.seats.find((p) => p.id === target.id)!.alive, '白狼王與目標死亡')
  assert(s.phase === 'night', '自爆後直接進入夜晚')
}

// E. 騎士決鬥
{
  console.log('E. 騎士決鬥')
  let s = setup(['knight', 'wolf', 'villager', 'villager', 'seer', 'villager'])
  const knight = byRole(s, 'knight')
  const wolf = byRole(s, 'wolf')
  s = { ...s, phase: 'discussion', day: 2, deadline: Date.now() + 60000 }
  let res = handleIntent(s, knight.id, { t: 'duel', target: wolf.id })
  assert(!res.error, '決鬥成功')
  let s2 = res.state
  const wolfAlive = s2.seats.find((p) => p.id === wolf.id)!.alive
  const knightAlive = s2.seats.find((p) => p.id === knight.id)!.alive
  assert(!wolfAlive && knightAlive, '決鬥狼人：狼人死亡、騎士存活')

  let s3 = setup(['knight', 'wolf', 'villager', 'villager', 'seer', 'villager'])
  const knight3 = byRole(s3, 'knight')
  const good = byRole(s3, 'villager')
  s3 = { ...s3, phase: 'discussion', day: 2, deadline: Date.now() + 60000 }
  res = handleIntent(s3, knight3.id, { t: 'duel', target: good.id })
  s3 = res.state
  assert(
    !s3.seats.find((p) => p.id === knight3.id)!.alive && s3.seats.find((p) => p.id === good.id)!.alive,
    '決鬥好人：騎士死亡',
  )
}

// F. 情侶最後存活獲勝
{
  console.log('F. 情侶獲勝')
  let s = setup(['cupid', 'wolf', 'villager', 'villager', 'seer'])
  s.seats.forEach((p) => (p.alive = ['P0', 'P2'].includes(p.name)))
  seat(s, 'P0').loverId = seat(s, 'P2').id
  seat(s, 'P2').loverId = seat(s, 'P0').id
  s = { ...s, phase: 'vote', day: 2, deadline: Date.now() + 60000, votes: {} }
  let res = handleIntent(s, seat(s, 'P0').id, { t: 'vote', target: 'skip' })
  s = res.state
  res = handleIntent(s, seat(s, 'P2').id, { t: 'vote', target: 'skip' })
  s = res.state
  s = advance(s)
  s = advance(s)
  assert(s.winner === 'lovers', '情侶陣營獲勝')
}

// G. 女巫救人 / 毒人 / 守衛守護
{
  console.log('G. 女巫與守衛')
  let s = setup(['witch', 'wolf', 'villager', 'villager', 'seer'])
  const witch = byRole(s, 'witch')
  const victim = byRole(s, 'villager')
  s = fakeNight(s, {
    steps: [{ key: 'witch', label: '女巫（解藥與毒藥）', role: 'witch' }],
    wolfTarget: victim.id,
  })
  let res = handleIntent(s, witch.id, { t: 'night', heal: true })
  assert(!res.error, '女巫使用解藥')
  s = res.state
  assert(s.seats.find((p) => p.id === victim.id)!.alive, '被救者存活')
  assert(s.phase === 'dawn', '進入天亮')

  let s2 = setup(['witch', 'wolf', 'villager', 'villager', 'seer'])
  const witch2 = byRole(s2, 'witch')
  const poisoned = byRole(s2, 'villager')
  const wolfVictim = byRole(s2, 'seer')
  s2 = fakeNight(s2, {
    steps: [{ key: 'witch', label: '女巫（解藥與毒藥）', role: 'witch' }],
    wolfTarget: wolfVictim.id,
  })
  res = handleIntent(s2, witch2.id, { t: 'night', target: poisoned.id })
  assert(!res.error, '女巫使用毒藥')
  s2 = res.state
  assert(!s2.seats.find((p) => p.id === poisoned.id)!.alive, '被毒者死亡')
  assert(!s2.seats.find((p) => p.id === wolfVictim.id)!.alive, '狼刀目標仍死亡')

  let s3 = setup(['guard', 'wolf', 'villager', 'villager', 'seer'])
  s3 = fakeNight(s3, {
    steps: [{ key: 'guard', label: '守衛（守護）', role: 'guard' }],
    wolfTarget: seat(s3, 'P2').id,
    guardTarget: seat(s3, 'P2').id,
  })
  s3 = advance(s3)
  assert(isAlive(s3, 'P2'), '守衛成功守護')
}

// H. 預言家查驗隱狼顯示好人；查驗妖狐死亡
{
  console.log('H. 預言家 / 隱狼 / 妖狐')
  let s = setup(['seer', 'hiddenWolf', 'villager', 'villager', 'witch'])
  const seer = byRole(s, 'seer')
  const hidden = byRole(s, 'hiddenWolf')
  s = fakeNight(s, { steps: [{ key: 'seer', label: '預言家（查驗）', role: 'seer' }] })
  const res = handleIntent(s, seer.id, { t: 'night', target: hidden.id })
  assert(!res.error, '查驗成功')
  s = res.state
  const log = s.seats.find((p) => p.id === seer.id)!.privateLog.map((l) => l.text).join('|')
  assert(log.includes('好人'), '隱狼被查驗為好人')
  assert(s.phase === 'dawn' && log.includes(hidden.name), '夜晚立即推進後，預言家仍保留可見的目標查驗筆記')

  let s2 = setup(['seer', 'fox', 'villager', 'wolf', 'witch'])
  const seer2 = byRole(s2, 'seer')
  const fox = byRole(s2, 'fox')
  s2 = fakeNight(s2, { steps: [{ key: 'seer', label: '預言家（查驗）', role: 'seer' }] })
  const res2 = handleIntent(s2, seer2.id, { t: 'night', target: fox.id })
  s2 = res2.state
  s2 = advance(s2)
  assert(!s2.seats.find((p) => p.id === fox.id)!.alive, '妖狐被查驗後死亡')
}

// I. 警長選舉
{
  console.log('I. 警長選舉')
  let s = setup(['villager', 'wolf', 'villager', 'villager', 'seer'], { sheriff: true })
  s = { ...s, phase: 'sheriffVote', day: 1, deadline: Date.now() + 60000, votes: {}, sheriffElected: false }
  for (const p of s.seats) {
    const res = handleIntent(s, p.id, { t: 'vote', target: seat(s, 'P2').id })
    s = res.state
  }
  assert(seat(s, 'P2').sheriff, '最高票當選警長')
}

// K. 白狼王自爆
{
  console.log('K. 白狼王自爆')
  let s = setup(['whiteWolfKing', 'wolf', 'seer', 'guard', 'villager', 'villager'])
  const king = byRole(s, 'whiteWolfKing')
  const prey = byRole(s, 'seer')
  const notWolf = byRole(s, 'villager')
  s = { ...s, phase: 'discussion', day: 1, deadline: Date.now() + 60000 }
  const denied = handleIntent(s, notWolf.id, { t: 'explode', target: king.id })
  assert(!!denied.error, '非白狼王不能自爆')
  const boom = handleIntent(s, king.id, { t: 'explode', target: prey.id })
  assert(!boom.error, '白狼王可在討論階段自爆')
  const afterBoom = boom.state
  assert(!seat(afterBoom, king.name).alive, '自爆後白狼王死亡')
  assert(!seat(afterBoom, prey.name).alive, '自爆帶走指定玩家')
  assert(afterBoom.phase === 'night', '自爆後直接進入夜晚，跳過投票')
  assert(
    afterBoom.broadcasts.some((b) => b.text.includes('白狼王') && b.text.includes(king.name)),
    '自爆會公開翻牌身分',
  )

  let s2 = setup(['whiteWolfKing', 'wolf', 'seer', 'guard', 'villager', 'villager'])
  s2.config = { ...s2.config, roleVariants: { whiteWolfKing: 'house' } }
  const king2 = byRole(s2, 'whiteWolfKing')
  const prey2 = byRole(s2, 'seer')
  s2 = { ...s2, phase: 'vote', day: 1, deadline: Date.now() + 60000, votes: { [king2.id]: prey2.id } }
  const boom2 = handleIntent(s2, king2.id, { t: 'explode', target: prey2.id })
  assert(!boom2.error, '白狼王在投票階段也能自爆')
  assert(boom2.state.phase === 'night' && Object.keys(boom2.state.votes).length === 0, '投票階段自爆會作廢當天投票')

  let s3 = setup(['whiteWolfKing', 'wolf', 'seer', 'guard', 'villager', 'villager'])
  s3.config = { ...s3.config, roleVariants: { whiteWolfKing: 'house' } }
  const king3 = byRole(s3, 'whiteWolfKing')
  const prey3 = byRole(s3, 'seer')
  s3 = { ...s3, phase: 'sheriffVote', day: 1, deadline: Date.now() + 60000 }
  const boom3 = handleIntent(s3, king3.id, { t: 'explode', target: prey3.id })
  assert(!boom3.error && boom3.state.phase === 'night', '警長選舉階段也能自爆並跳過選舉')

  let s4 = setup(['whiteWolfKing', 'wolf', 'seer', 'guard', 'villager', 'villager'])
  const king4 = byRole(s4, 'whiteWolfKing')
  const prey4 = byRole(s4, 'seer')
  s4 = { ...s4, phase: 'discussion', day: 1, deadline: Date.now() + 60000 }
  const first = handleIntent(s4, king4.id, { t: 'explode', target: prey4.id }).state
  const again = { ...first, phase: 'discussion' as const, day: first.day + 1 }
  const twice = handleIntent(again, king4.id, { t: 'explode', target: prey4.id })
  assert(!!twice.error, '自爆整場只能使用一次')
}

// L. 騎士決鬥的連鎖死亡技能
{
  console.log('L. 騎士決鬥')
  let s = setup(['knight', 'wolfKing', 'wolf', 'villager', 'villager'])
  s.config = { ...s.config, roleVariants: { knight: 'house' }, deathSkillSeal: false } // 家規決鬥
  const knight = byRole(s, 'knight')
  const wolfKing = byRole(s, 'wolfKing')
  s = { ...s, phase: 'discussion', day: 1, deadline: Date.now() + 60000 }
  const duel = handleIntent(s, knight.id, { t: 'duel', target: wolfKing.id })
  assert(!duel.error, '騎士發起決鬥')
  assert(duel.state.phase === 'shot', '決鬥殺死狼王後進入開槍階段')
  const shooter = duel.state.shotQueue[0]
  const victim = duel.state.seats.find((p) => p.alive && p.role === 'villager')!
  const shot = handleIntent(duel.state, shooter, { t: 'shoot', target: victim.id })
  assert(!shot.error, '狼王可以開槍')
  assert(shot.state.phase === 'discussion', '開槍後回到白天討論，不直接天黑')
}

// M. 守墓人沒有放逐對象時不會卡住夜晚
{
  console.log('M. 守墓人')
  let s = setup(['gravekeeper', 'wolf', 'villager', 'villager'])
  const keeper = byRole(s, 'gravekeeper')
  s = fakeNight(s, { steps: [{ key: 'gravekeeper', label: '守墓人（查驗）', role: 'gravekeeper' }] })
  const res = handleIntent(s, keeper.id, { t: 'night' })
  assert(!res.error, '沒有放逐對象時守墓人可以直接結束回合')
  assert(res.state.phase !== 'night', '守墓人結束回合後夜晚正常推進')
}

// J. 多次隨機完整對局
{
  console.log('J. 隨機對局 x 20')
  for (let i = 0; i < 20; i++) {
    let s = setup(['wolf', 'wolf', 'seer', 'witch', 'hunter', 'guard', 'idiot', 'villager', 'villager', 'cupid'])
    let loop = 0
    while (s.phase !== 'gameOver' && loop++ < 600) {
      if (s.phase === 'night') {
        const step = s.night!.steps[s.night!.index]
        const acted = s.night!.acted[step.key] ?? []
        const alive = s.seats.filter((p) => p.alive)
        let intent: Intent | null = null
        let actor: GameState['seats'][number] | null = null
        const rnd = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]
        if (step.key === 'wolves') {
          const w = alive.find((p) => p.role === 'wolf' && !acted.includes(p.id))
          if (w) {
            actor = w
            intent = { t: 'night', target: rnd(alive.filter((p) => p.role !== 'wolf')).id }
          }
        } else if (step.key === 'seer') {
          const p = alive.find((x) => x.role === 'seer')
          if (p && !acted.includes(p.id)) {
            actor = p
            intent = { t: 'night', target: rnd(alive.filter((x) => x.id !== p.id)).id }
          }
        } else if (step.key === 'witch') {
          const p = alive.find((x) => x.role === 'witch')
          if (p && !acted.includes(p.id)) {
            actor = p
            intent = { t: 'night', skip: true }
          }
        } else if (step.key === 'guard') {
          const p = alive.find((x) => x.role === 'guard')
          if (p && !acted.includes(p.id)) {
            const options = alive.filter((x) => x.id !== s.guardLast)
            if (options.length) {
              actor = p
              intent = { t: 'night', target: rnd(options).id }
            }
          }
        } else if (step.key === 'cupid') {
          const p = alive.find((x) => x.role === 'cupid')
          if (p && !acted.includes(p.id)) {
            const two = [...alive].sort(() => Math.random() - 0.5)
            actor = p
            intent = { t: 'night', target: two[0].id, target2: two[1].id }
          }
        }
        if (!actor || !intent) {
          s = advance(s)
          continue
        }
        const res = handleIntent(s, actor.id, intent)
        if (res.error) throw new Error(`random night ${step.key} ${actor.role}: ${res.error}`)
        s = res.state
        continue
      }
      if (s.phase === 'sheriffCandidacy' || s.phase === 'sheriffWithdraw') {
        const ids = s.phase === 'sheriffCandidacy' ? s.seats.filter((p) => p.alive).map((p) => p.id) : (s.sheriffCandidates ?? [])
        const pending = ids.filter((id) => !s.sheriffDecisions?.[id])
        if (!pending.length) { s = advance(s); continue }
        const res = s.phase === 'sheriffCandidacy' ? handleIntent(s, pending[0], { t: 'sheriffRun', run: Math.random() < 0.4 }) : handleIntent(s, pending[0], { t: 'sheriffWithdraw', withdraw: Math.random() < 0.5 })
        if (res.error) throw new Error(res.error)
        s = res.state
        continue
      }
      if (s.phase === 'badgeTransfer') {
        const target = s.seats.find((p) => p.alive)
        const res = handleIntent(s, s.pendingBadgeFrom!, { t: 'badge', target: target?.id ?? null })
        if (res.error) throw new Error(res.error)
        s = res.state
        continue
      }
      if (s.phase === 'vote' || s.phase === 'sheriffVote') {
        const pending = s.seats.filter((p) => p.alive && p.canVote && !p.voteBlocked && !s.votes[p.id] && !(s.phase === 'sheriffVote' && s.config.sheriffMode === 'full' && (s.sheriffCandidates ?? []).includes(p.id)))
        if (!pending.length) {
          s = advance(s)
          continue
        }
        const pk = s.phase === 'vote' ? s.votePkCandidates : s.sheriffPkCandidates
        const sheriffAllowed = s.phase === 'sheriffVote' && s.config.sheriffMode === 'full' ? (s.sheriffCandidates ?? []).filter((id) => !(s.sheriffWithdrawn ?? []).includes(id)) : null
        const t = s.seats.filter((p) => p.alive && p.id !== pending[0].id && (!pk?.length || pk.includes(p.id)) && (!sheriffAllowed || sheriffAllowed.includes(p.id)))
        if (!t.length) { const res = handleIntent(s, pending[0].id, { t: 'vote', target: 'skip' }); if (res.error) throw new Error(res.error); s = res.state; continue }
        const res = handleIntent(s, pending[0].id, { t: 'vote', target: t[Math.floor(Math.random() * t.length)].id })
        if (res.error) throw new Error('random vote: ' + res.error)
        s = res.state
        continue
      }
      if (s.phase === 'shot') {
        const t = s.seats.filter((p) => p.alive)
        const res = handleIntent(s, s.shotQueue[0], {
          t: 'shoot',
          target: t[Math.floor(Math.random() * t.length)].id,
        })
        if (res.error) throw new Error('random shot: ' + res.error)
        s = res.state
        continue
      }
      s = advance(s)
    }
    assert(s.phase === 'gameOver', `第 ${i + 1} 局正常結束 (winner=${s.winner})`)
  }
}

console.log('\nALL TESTS PASSED')
