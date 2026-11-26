import { addSeat, advance, handleIntent, newLobby, startGame } from '../src/game/engine'
import type { GameState, NightState, RoleId, Intent } from '../src/types'

function setup(roles: RoleId[], opts: { sheriff?: boolean } = {}): GameState {
  let s = newLobby('TST01', 'P0')
  for (let i = 1; i < roles.length; i++) s = addSeat(s, 'P' + i).state
  const counts: Partial<Record<RoleId, number>> = {}
  roles.forEach((r) => (counts[r] = (counts[r] ?? 0) + 1))
  s = {
    ...s,
    config: { ...s.config, roleCounts: counts, autoAdvance: true, sheriff: opts.sheriff ?? false, witchSelfSave: true },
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
      if (s.phase === 'vote' || s.phase === 'sheriffVote') {
        const pending = s.seats.filter((p) => p.alive && p.canVote && !s.votes[p.id])
        if (!pending.length) {
          s = advance(s)
          continue
        }
        const t = s.seats.filter((p) => p.alive && p.id !== pending[0].id)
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
