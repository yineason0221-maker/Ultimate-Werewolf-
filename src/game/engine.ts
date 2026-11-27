import type {
  ChatMsg,
  ClientState,
  DeathReason,
  GameConfig,
  GameState,
  Intent,
  NightState,
  Phase,
  RoleId,
  Seat,
  VoteSummary,
} from '../types.ts'
import { ROLES, isWolfRole, roleMechanic } from '../data/roles.ts'
import {
  DEFAULT_NIGHT_ORDER,
  NIGHT_STEP_BY_KEY,
  patchFromRuleSet,
  sanitizeNightOrder,
  type NightStepKey,
} from '../data/ruleSets.ts'

export const MIN_SEATS = 4

const uid = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

export function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T
}

export function defaultConfig(): GameConfig {
  const pack = patchFromRuleSet('classic')
  return {
    roleCounts: pack.roleCounts ?? { wolf: 2, seer: 1, witch: 1, villager: 2 },
    revealSeconds: 20,
    stepSeconds: 30,
    dawnSeconds: 15,
    discussSeconds: 180,
    voteSeconds: 60,
    shotSeconds: 25,
    sheriff: pack.sheriff ?? true,
    witchSelfSave: pack.witchSelfSave ?? false,
    autoAdvance: true,
    revealDeathRole: false,
    ruleSetId: pack.ruleSetId ?? 'classic',
    nightOrder: sanitizeNightOrder(pack.nightOrder ?? DEFAULT_NIGHT_ORDER),
    sameGuardHealKills: pack.sameGuardHealKills ?? true,
  }
}

export function makeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let out = ''
  for (let i = 0; i < 5; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)]
  return out
}

function baseSeat(name: string, isAdmin: boolean): Seat {
  return {
    id: uid(),
    token: uid(),
    name,
    role: null,
    alive: true,
    connected: true,
    isAdmin,
    sheriff: false,
    revealedIdiot: false,
    canVote: true,
    extraLives: 0,
    loverId: null,
    charmed: false,
    silenced: false,
    deathReason: null,
    deathDay: null,
    privateLog: [],
    voteFor: null,
    actionDone: [],
  }
}

export function newLobby(code: string, hostName: string): GameState {
  return {
    code,
    createdAt: Date.now(),
    phase: 'lobby',
    day: 0,
    deadline: 0,
    config: defaultConfig(),
    seats: [baseSeat(hostName, true)],
    night: null,
    guardLast: null,
    potions: {},
    votes: {},
    broadcasts: [],
    chat: [],
    logs: [],
    shotQueue: [],
    winner: null,
    winnerText: '',
    voteSummary: null,
    sheriffElected: false,
    lastNightDeaths: [],
    lastExecuted: null,
    knightUsed: false,
    explodeUsed: false,
    revealAll: false,
    shotFrom: null,
  }
}

export function seatById(s: GameState, id: string | null | undefined): Seat | undefined {
  if (!id) return undefined
  return s.seats.find((p) => p.id === id)
}

function note(p: Seat, text: string) {
  p.privateLog.push({ id: uid(), text, at: Date.now() })
}

function pushCast(s: GameState, text: string, kind: 'system' | 'judge' = 'judge') {
  s.broadcasts.push({ id: uid(), text, at: Date.now(), kind })
  if (s.broadcasts.length > 80) s.broadcasts.splice(0, s.broadcasts.length - 80)
}

function pushLog(s: GameState, text: string) {
  s.logs.push(`${new Date().toLocaleTimeString('zh-TW', { hour12: false })} ${text}`)
  if (s.logs.length > 300) s.logs.splice(0, s.logs.length - 300)
}

function nameOf(s: GameState, id: string | null | undefined): string {
  return seatById(s, id)?.name ?? '？'
}

export function addSeat(
  s0: GameState,
  nameRaw: string,
  token?: string | null,
): { state: GameState; seatId?: string; error?: string } {
  const s = clone(s0)
  const name = nameRaw.trim().slice(0, 12)
  if (!name) return { state: s0, error: '請輸入名字。' }

  if (token) {
    const existing = s.seats.find((p) => p.token === token)
    if (existing) {
      existing.connected = true
      return { state: s, seatId: existing.id }
    }
    if (s.phase !== 'lobby') return { state: s0, error: '遊戲已經開始，無法加入。' }
  }

  if (s.phase !== 'lobby') return { state: s0, error: '遊戲已經開始，無法加入。' }
  if (s.seats.some((p) => p.name === name)) return { state: s0, error: '這個名字已經有人使用。' }

  const seat = baseSeat(name, false)
  s.seats.push(seat)
  pushLog(s, `${name} 加入了房間`)
  return { state: s, seatId: seat.id }
}

export function setConnected(s0: GameState, playerId: string, connected: boolean): GameState {
  const s = clone(s0)
  const p = seatById(s, playerId)
  if (p) p.connected = connected
  return s
}

export function updateConfig(s0: GameState, patch: Partial<GameConfig>): GameState {
  const s = clone(s0)
  if (s.phase !== 'lobby') return s0
  const next = { ...s.config, ...patch }
  const changesRules = ['roleCounts', 'sheriff', 'witchSelfSave', 'nightOrder', 'sameGuardHealKills'].some(
    (key) => key in patch,
  )
  const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(v || 0)))
  s.config = {
    ...next,
    revealSeconds: clamp(next.revealSeconds, 5, 180),
    stepSeconds: clamp(next.stepSeconds, 10, 300),
    dawnSeconds: clamp(next.dawnSeconds, 5, 120),
    discussSeconds: clamp(next.discussSeconds, 30, 1800),
    voteSeconds: clamp(next.voteSeconds, 15, 600),
    shotSeconds: clamp(next.shotSeconds, 10, 120),
    ruleSetId:
      typeof patch.ruleSetId === 'string' && patch.ruleSetId
        ? patch.ruleSetId
        : changesRules
          ? 'custom'
          : s.config.ruleSetId,
    nightOrder: sanitizeNightOrder(next.nightOrder),
    sameGuardHealKills: !!next.sameGuardHealKills,
  }
  return s
}

/* ---------------------------------- setup --------------------------------- */

function buildNightSteps(s: GameState): NightState['steps'] {
  const alive = s.seats.filter((p) => p.alive)
  const has = (r: RoleId) => alive.some((p) => p.role === r)
  const order = sanitizeNightOrder(s.config.nightOrder)
  const steps: NightState['steps'] = []
  for (const key of order) {
    const def = NIGHT_STEP_BY_KEY[key as NightStepKey]
    if (!def) continue
    if (def.firstNightOnly && s.day !== 1) continue
    if (key === 'wolves') {
      if (!alive.some((p) => isWolfRole(p.role))) continue
    } else if (def.role && !has(def.role)) continue
    steps.push({ key: def.key, label: def.label, role: def.role, team: def.team })
  }
  if (!steps.length) steps.push({ key: 'quiet', label: '寂靜之夜' })
  return steps
}

function stepCast(key: string): string {
  if (key === 'quiet') return '今夜風平浪靜。'
  return NIGHT_STEP_BY_KEY[key as NightStepKey]?.cast ?? key
}

function enterStep(s: GameState) {
  const n = s.night!
  const step = n.steps[n.index]
  s.deadline = Date.now() + s.config.stepSeconds * 1000
  if (!n.acted[step.key]) n.acted[step.key] = []
  pushCast(s, `第 ${s.day} 夜｜${stepCast(step.key)}`)
}

export function startNight(s0: GameState): GameState {
  const s = clone(s0)
  const first = s.day === 0
  s.day += 1
  s.votes = {}
  s.voteSummary = null
  s.shotFrom = null
  s.night = {
    steps: buildNightSteps(s),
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
  }
  s.seats.forEach((p) => (p.silenced = false))
  s.phase = 'night'
  s.deadline = Date.now() + s.config.stepSeconds * 1000
  pushCast(s, first ? `遊戲開始！共 ${s.seats.length} 位玩家。天黑請閉眼。` : `第 ${s.day} 夜，天黑請閉眼。`)
  s.night.acted[s.night.steps[0].key] = []
  pushCast(s, `第 ${s.day} 夜｜${stepCast(s.night.steps[0].key)}`)
  pushLog(s, `第 ${s.day} 夜開始`)
  return s
}

export function startGame(s0: GameState): { state: GameState; error?: string } {
  const s = clone(s0)
  if (s.phase !== 'lobby') return { state: s0, error: '遊戲已經開始。' }
  if (s.seats.length < MIN_SEATS) return { state: s0, error: `至少需要 ${MIN_SEATS} 位玩家。` }

  const counts: Partial<Record<RoleId, number>> = {}
  let total = 0
  for (const [k, v] of Object.entries(s.config.roleCounts)) {
    if (!ROLES[k as RoleId]) {
      return { state: s0, error: `角色設定包含未知角色：${k}` }
    }
    const n = Math.max(0, Math.floor(v || 0))
    if (n > 0) {
      counts[k as RoleId] = n
      total += n
    }
  }
  if (total > s.seats.length) {
    return { state: s0, error: `角色數量（${total}）超過玩家數量（${s.seats.length}），請減少角色。` }
  }
  const hasWolf = Object.entries(counts).some(
    ([role, count]) => (count ?? 0) > 0 && ROLES[role as RoleId]?.team === 'wolf',
  )
  if (!hasWolf) {
    return { state: s0, error: '至少需要一名狼人陣營角色。' }
  }
  if (s.seats.length - total > 0) {
    counts.villager = (counts.villager ?? 0) + (s.seats.length - total)
  }
  s.config.roleCounts = counts

  const pool: RoleId[] = []
  for (const [k, v] of Object.entries(counts)) {
    for (let i = 0; i < (v ?? 0); i++) pool.push(k as RoleId)
  }
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }

  s.seats.forEach((p, i) => {
    p.role = (pool[i] ?? 'villager') as RoleId
    p.alive = true
    p.canVote = true
    p.sheriff = false
    p.revealedIdiot = false
    p.extraLives = p.role === 'elder' ? 1 : 0
    p.loverId = null
    p.charmed = false
    p.silenced = false
    p.deathReason = null
    p.deathDay = null
    p.privateLog = []
    p.voteFor = null
    p.actionDone = []
  })

  s.potions = {}
  for (const p of s.seats) {
    if (p.role === 'witch') s.potions[p.id] = { heal: true, poison: true }
    const def = p.role ? ROLES[p.role] : null
    if (def) note(p, `你的角色是「${def.name}」：${def.skill}`)
  }

  s.phase = 'reveal'
  s.day = 0
  s.deadline = Date.now() + s.config.revealSeconds * 1000
  s.broadcasts = []
  s.chat = []
  s.logs = []
  s.shotQueue = []
  s.winner = null
  s.winnerText = ''
  s.revealAll = false
  s.voteSummary = null
  s.sheriffElected = false
  s.guardLast = null
  s.lastNightDeaths = []
  s.lastExecuted = null
  s.knightUsed = false
  s.explodeUsed = false
  s.shotFrom = null
  s.phase = 'reveal'
  pushCast(s, `遊戲開始！共 ${s.seats.length} 位玩家。請確認自己的角色，天黑請閉眼。`)
  pushLog(s, `遊戲開始，玩家 ${s.seats.length} 人`)
  return { state: s }
}

/* -------------------------------- night flow ------------------------------- */

function requiredActors(s: GameState, key: string): string[] {
  const alive = s.seats.filter((p) => p.alive)
  if (key === 'wolves') return alive.filter((p) => isWolfRole(p.role)).map((p) => p.id)
  if (key === 'quiet') return []
  const step = s.night?.steps.find((x) => x.key === key)
  const role = step?.role
  if (!role) return []
  return alive.filter((p) => p.role === role).map((p) => p.id)
}

function markActed(s: GameState, playerId: string, key: string) {
  const n = s.night
  if (!n) return
  const arr = n.acted[key] ?? (n.acted[key] = [])
  if (!arr.includes(playerId)) arr.push(playerId)
}

export function allActed(s: GameState): boolean {
  const n = s.night
  if (!n || s.phase !== 'night') return false
  const step = n.steps[n.index]
  const required = requiredActors(s, step.key)
  if (!required.length) return false
  // 狼人不是各投各的：所有存活狼人都選了同一個目標，狼隊才算表決完成。
  if (step.key === 'wolves') {
    const picks = required.map((id) => n.wolfPicks[id])
    if (picks.some((pick) => !pick)) return false
    return new Set(picks).size === 1
  }
  const acted = n.acted[step.key] ?? []
  return required.every((id) => acted.includes(id))
}

function finalizeWolves(s: GameState) {
  const n = s.night
  if (!n) return
  const picks = Object.values(n.wolfPicks)
  if (!picks.length) {
    n.wolfTarget = null
    return
  }
  const counts = new Map<string, number>()
  for (const p of picks) counts.set(p, (counts.get(p) ?? 0) + 1)
  let best = 0
  let top: string[] = []
  for (const [id, c] of counts) {
    if (c > best) {
      best = c
      top = [id]
    } else if (c === best) top.push(id)
  }
  n.wolfTarget = top.length === 1 ? top[0] : null
  for (const p of s.seats.filter((x) => isWolfRole(x.role) && x.alive)) {
    note(p, n.wolfTarget ? `狼隊今晚的目標：${nameOf(s, n.wolfTarget)}` : '狼隊意見分歧，今晚空刀。')
  }
  if (n.wolfTarget) pushLog(s, `狼人目標：${nameOf(s, n.wolfTarget)}`)
  else pushLog(s, '狼人空刀')
}

function nightAdvance(s: GameState): GameState {
  const n = s.night
  if (!n) return s
  const step = n.steps[n.index]
  if (step.key === 'wolves') finalizeWolves(s)
  if (n.index >= n.steps.length - 1) return endNight(s)
  n.index += 1
  enterStep(s)
  return s
}

function endNight(s: GameState): GameState {
  const n = s.night
  if (!n) return s
  const deaths: { id: string; reason: DeathReason }[] = []
  const protectedTargets = n.protectedTargets ?? []

  const victimId = n.wolfTarget
  if (victimId) {
    const victim = seatById(s, victimId)
    if (victim?.alive) {
      const guarded = n.guardTarget === victimId || protectedTargets.includes(victimId)
      const healed = n.heal
      const isFox = victim.role === 'fox'
      if (isFox) {
        note(victim, '你免疫了今晚的狼人襲擊。')
      } else if (s.config.sameGuardHealKills && guarded && healed) {
        deaths.push({ id: victimId, reason: 'wolf' })
        pushLog(s, `${victim.name} 同守同救，藥性相沖而死亡`)
      } else if (!guarded && !healed) {
        if (victim.role === 'elder' && victim.extraLives > 0) {
          victim.extraLives -= 1
          note(victim, '你承受了一次狼人襲擊，但沒有死亡。')
          pushLog(s, '長老擋下狼刀')
        } else {
          deaths.push({ id: victimId, reason: 'wolf' })
        }
      }
      if (guarded && !(s.config.sameGuardHealKills && healed)) pushLog(s, `${victim.name} 被守衛守護`)
      if (healed && !(s.config.sameGuardHealKills && guarded)) pushLog(s, `${victim.name} 被女巫救回`)
    }
  }
  if (n.poison) {
    const p = seatById(s, n.poison)
    if (p?.alive) deaths.push({ id: p.id, reason: 'poison' })
  }
  for (const id of n.roleKills ?? []) {
    const p = seatById(s, id)
    if (p?.alive && !protectedTargets.includes(id) && n.guardTarget !== id) {
      deaths.push({ id, reason: 'roleSkill' })
    }
  }
  for (const id of n.extraDeaths) {
    const p = seatById(s, id)
    if (p?.alive) deaths.push({ id, reason: 'seer' })
  }
  if (n.guardTarget) s.guardLast = n.guardTarget

  const died = applyDeaths(s, deaths)
  s.lastNightDeaths = [...died]

  for (const targetId of n.silencedTargets ?? []) {
    const target = seatById(s, targetId)
    if (target?.alive) target.silenced = true
  }
  for (const change of n.roleChanges ?? []) {
    const actor = seatById(s, change.actorId)
    const target = seatById(s, change.targetId)
    if (!actor?.alive || !target?.role) continue
    if (change.mechanic === 'copy') {
      actor.role = target.role
      note(actor, `你複製了 ${target.name} 的角色：${ROLES[target.role].name}。`)
    } else {
      const actorTeam = ROLES[actor.role!].team
      const convertedRole = actorTeam === 'wolf' ? 'wolf' : actorTeam === 'third' ? 'fox' : 'villager'
      target.role = convertedRole
      note(target, `你被轉化為${ROLES[convertedRole].name}。`)
    }
  }

  const names = [...died].map((id) => nameOf(s, id))
  if (!names.length) {
    pushCast(s, '天亮了。昨晚是平安夜，沒有人死亡。')
  } else {
    const extra = s.config.revealDeathRole
      ? '（' + [...died].map((id) => `${nameOf(s, id)}：${roleName(s, id)}`).join('、') + '）'
      : ''
    pushCast(s, `天亮了。昨晚死亡的是：${names.join('、')}。${extra}`)
  }
  pushLog(s, names.length ? `夜晚死亡：${names.join('、')}` : '平安夜')

  // 馴熊師：檢查左右相鄰存活玩家
  const bear = s.seats.find((p) => p.alive && p.role === 'bearTamer')
  if (bear) {
    const aliveOrder = s.seats.filter((p) => p.alive)
    const idx = aliveOrder.findIndex((p) => p.id === bear.id)
    let roar = false
    if (idx >= 0 && aliveOrder.length > 1) {
      const left = aliveOrder[(idx - 1 + aliveOrder.length) % aliveOrder.length]
      const right = aliveOrder[(idx + 1) % aliveOrder.length]
      roar = [left, right].some((p) => p.id !== bear.id && isWolfRole(p.role))
    }
    pushCast(s, roar ? '🐻 馴熊師的熊咆哮了！' : '🐻 馴熊師的熊安靜無聲。')
  }

  if (checkWin(s)) return s

  s.phase = 'dawn'
  s.deadline = Date.now() + s.config.dawnSeconds * 1000
  return s
}

function roleName(s: GameState, id: string): string {
  const p = seatById(s, id)
  return p?.role ? ROLES[p.role].name : '？'
}

function applyDeaths(s: GameState, deaths: { id: string; reason: DeathReason }[]): Set<string> {
  const queue = [...deaths]
  const died = new Set<string>()
  while (queue.length) {
    const d = queue.shift()!
    const p = seatById(s, d.id)
    if (!p || !p.alive) continue
    p.alive = false
    p.deathReason = d.reason
    p.deathDay = s.day
    p.canVote = false
    p.revealedIdiot = false
    p.voteFor = null
    if (p.sheriff) {
      p.sheriff = false
      pushCast(s, `警長 ${p.name} 已經死亡，警徽失效。`)
    }
    died.add(p.id)
    note(p, `你已死亡（${reasonLabel(d.reason)}）。`)
    pushLog(s, `${p.name} 死亡（${reasonLabel(d.reason)}）`)

    if (p.loverId) {
      const lover = seatById(s, p.loverId)
      if (lover?.alive) {
        pushCast(s, `${lover.name} 因戀人 ${p.name} 死亡而殉情。`)
        queue.push({ id: lover.id, reason: 'lover' })
      }
    }
    if (p.role === 'wolfBeauty') {
      const charmed = s.seats.find((x) => x.alive && x.charmed)
      if (charmed) {
        pushCast(s, `${charmed.name} 受到狼美人的魅惑，隨之死亡。`)
        queue.push({ id: charmed.id, reason: 'charm' })
      }
    }
    if ((p.role === 'hunter' || p.role === 'wolfKing') && d.reason !== 'poison') {
      s.shotQueue.push(p.id)
    }
  }
  return died
}

function reasonLabel(r: DeathReason): string {
  const map: Record<DeathReason, string> = {
    wolf: '狼人襲擊',
    poison: '女巫毒藥',
    vote: '投票放逐',
    duel: '騎士決鬥',
    shot: '開槍帶走',
    lover: '戀人殉情',
    seer: '被預言家查驗',
    explode: '白狼王自爆',
    charm: '狼美人魅惑',
    roleSkill: '角色技能',
  }
  return map[r]
}

/* ------------------------------- day phases -------------------------------- */

function beginSheriffVote(s: GameState): GameState {
  s.phase = 'sheriffVote'
  s.votes = {}
  s.deadline = Date.now() + s.config.voteSeconds * 1000
  pushCast(s, '現在進行警長選舉，請投票給一位玩家。最高票者當選警長（1.5 票）。')
  pushLog(s, '警長選舉開始')
  return s
}

function beginDiscussion(s: GameState): GameState {
  s.phase = 'discussion'
  s.votes = {}
  s.voteSummary = null
  s.deadline = Date.now() + s.config.discussSeconds * 1000
  pushCast(s, `請開始討論。發言結束後將進入投票（${Math.round(s.config.discussSeconds / 60)} 分鐘）。`)
  pushLog(s, '白天討論')
  return s
}

function beginVote(s: GameState): GameState {
  s.phase = 'vote'
  s.votes = {}
  s.voteSummary = null
  s.deadline = Date.now() + s.config.voteSeconds * 1000
  pushCast(s, '投票開始，請選擇你想放逐的玩家。')
  pushLog(s, '投票開始')
  return s
}

function tally(s: GameState, label: string, weighted: boolean): VoteSummary {
  const counts: Record<string, number> = {}
  for (const p of s.seats) {
    if (!p.alive || !p.canVote || p.silenced) continue
    const target = s.votes[p.id]
    if (!target || target === 'skip') continue
    const w = weighted && p.sheriff ? 1.5 : 1
    counts[target] = (counts[target] ?? 0) + w
  }
  if (weighted && s.night?.raven) {
    const r = s.night.raven
    if (seatById(s, r)?.alive) counts[r] = (counts[r] ?? 0) + 1
  }
  if (weighted && s.night?.voteBonusTargets?.length) {
    for (const id of s.night.voteBonusTargets) {
      if (seatById(s, id)?.alive) counts[id] = (counts[id] ?? 0) + 1
    }
  }
  const list = Object.entries(counts)
    .map(([id, votes]) => ({ id, name: nameOf(s, id), votes }))
    .sort((a, b) => b.votes - a.votes)
  const max = list[0]?.votes ?? 0
  const tied = list.filter((x) => x.votes === max)
  const tie = max > 0 && tied.length > 1
  const executed = max > 0 && !tie ? tied[0].id : null
  return { label, counts: list, executed, tie }
}

function tallyVote(s: GameState): GameState {
  const summary = tally(s, '放逐投票', true)
  s.voteSummary = summary
  s.phase = 'voteResult'
  s.deadline = Date.now() + 12000
  if (summary.tie) {
    pushCast(s, `投票結果：平票（${summary.counts.filter((c) => c.votes === summary.counts[0].votes).map((c) => c.name).join('、')}），今天沒有人被放逐。`)
  } else if (summary.executed) {
    pushCast(s, `投票結果：${nameOf(s, summary.executed)} 以 ${summary.counts[0].votes} 票被放逐。`)
  } else {
    pushCast(s, '投票結果：沒有人獲得有效票數，今天沒有人被放逐。')
  }
  pushLog(s, `投票結果 ${JSON.stringify(summary.counts)}`)
  return s
}

function afterVote(s: GameState): GameState {
  const ex = s.voteSummary?.executed
  if (ex) {
    const p = seatById(s, ex)
    if (p?.role === 'joker') {
      setWin(s, 'joker', '小丑被投票放逐，小丑陣營獲勝！')
      return s
    }
    if (p?.role === 'idiot' && !p.revealedIdiot) {
      p.revealedIdiot = true
      p.canVote = false
      pushCast(s, `${p.name} 翻開白痴身分牌，免於被放逐，但失去投票權。`)
      pushLog(s, '白痴翻牌免死')
    } else {
      s.lastExecuted = ex
      applyDeaths(s, [{ id: ex, reason: 'vote' }])
    }
  }
  if (checkWin(s)) return s
  if (s.shotQueue.length) return beginShot(s, 'day')
  return startNight(s)
}

function beginShot(s: GameState, from: NonNullable<GameState['shotFrom']> = 'day'): GameState {
  if (!s.shotQueue.length) return afterShots(s)
  s.shotFrom = from
  const shooter = seatById(s, s.shotQueue[0])
  s.phase = 'shot'
  s.deadline = Date.now() + s.config.shotSeconds * 1000
  pushCast(s, `${shooter?.name ?? '玩家'} 可以開槍，請選擇要帶走的玩家。`)
  pushLog(s, `${shooter?.name} 開槍`)
  return s
}

function skipShot(s: GameState): GameState {
  if (!s.shotQueue.length) return afterShots(s)
  const shooter = seatById(s, s.shotQueue.shift()!)
  pushCast(s, `${shooter?.name ?? '玩家'} 放棄了開槍。`)
  if (s.shotQueue.length) return beginShot(s, s.shotFrom ?? 'day')
  if (checkWin(s)) return s
  return afterShots(s)
}

/** 開槍結束後回到原本的流程：夜間死亡 → 繼續天亮行程；白天放逐 → 天黑。 */
function afterShots(s: GameState): GameState {
  const from = s.shotFrom
  s.shotFrom = null
  if (from === 'dawn') {
    return s.config.sheriff && s.day === 1 && !s.sheriffElected ? beginSheriffVote(s) : beginDiscussion(s)
  }
  // 白天決鬥造成的死亡只開槍，不中斷當天的討論與投票。
  if (from === 'duel') return beginDiscussion(s)
  return startNight(s)
}

function sheriffResult(s: GameState): GameState {
  const summary = tally(s, '警長選舉', false)
  s.voteSummary = summary
  s.sheriffElected = true
  if (summary.executed) {
    const p = seatById(s, summary.executed)
    if (p) {
      p.sheriff = true
      pushCast(s, `${p.name} 當選警長！擁有 1.5 票的投票權。`)
      pushLog(s, `警長：${p.name}`)
    }
  } else {
    pushCast(s, '警長選舉平票或無效，本局沒有警長。')
  }
  return beginDiscussion(s)
}

/* --------------------------------- victory -------------------------------- */

function setWin(s: GameState, winner: GameState['winner'], text: string): boolean {
  s.winner = winner
  s.winnerText = text
  s.phase = 'gameOver'
  s.deadline = 0
  s.revealAll = true
  pushCast(s, text, 'system')
  pushLog(s, text)
  return true
}

function checkWin(s: GameState): boolean {
  const alive = s.seats.filter((p) => p.alive)
  if (alive.length === 2 && alive[0].loverId === alive[1].id && alive[1].loverId === alive[0].id) {
    return setWin(s, 'lovers', '最後只剩這對戀人存活，情侶陣營獲勝！')
  }
  const wolves = alive.filter((p) => isWolfRole(p.role))
  const others = alive.filter((p) => !isWolfRole(p.role))
  if (wolves.length === 0) {
    if (alive.length > 0 && alive.every((p) => ROLES[p.role!].team === 'third')) {
      return setWin(s, 'third', '狼人與好人都已退場，存活的第三方獲勝！')
    }
    return setWin(s, 'good', '所有狼人都已被淘汰，好人陣營獲勝！')
  }
  if (others.length === 0) {
    return setWin(s, 'wolf', '所有好人與第三方角色都已被淘汰，狼人陣營獲勝！')
  }
  return false
}

/* --------------------------------- advance -------------------------------- */

export function advance(s0: GameState): GameState {
  const s = clone(s0)
  switch (s.phase) {
    case 'reveal':
      return startNight(s)
    case 'night':
      return nightAdvance(s)
    case 'dawn':
      // 夜間死亡（例如獵人）要在宣布死訊後先開槍，才進入白天的投票流程。
      if (s.shotQueue.length) return beginShot(s, 'dawn')
      return s.config.sheriff && s.day === 1 && !s.sheriffElected ? beginSheriffVote(s) : beginDiscussion(s)
    case 'sheriffVote':
      return sheriffResult(s)
    case 'discussion':
      return beginVote(s)
    case 'vote':
      return tallyVote(s)
    case 'voteResult':
      return afterVote(s)
    case 'shot':
      return skipShot(s)
    default:
      return s
  }
}

export function tick(s0: GameState, now = Date.now()): GameState {
  if (!s0.config.autoAdvance) return s0
  if (s0.phase === 'lobby' || s0.phase === 'gameOver') return s0
  if (!s0.deadline || now < s0.deadline) return s0
  return advance(s0)
}

/* -------------------------------- intents -------------------------------- */

export function handleIntent(
  s0: GameState,
  playerId: string,
  intent: Intent,
): { state: GameState; error?: string } {
  const originalMe = seatById(s0, playerId)
  if (!originalMe) return { state: s0, error: '找不到玩家。' }

  if (intent.t !== 'night' && intent.t !== 'vote' && intent.t !== 'chat' && intent.t !== 'shoot' && intent.t !== 'duel' && intent.t !== 'explode') {
    if (!originalMe.isAdmin) return { state: s0, error: '只有管理員可以操作。' }
  }

  const s = clone(s0)
  const me = seatById(s, playerId)!

  switch (intent.t) {
    case 'start': {
      const res = startGame(s)
      return { state: res.state, error: res.error }
    }
    case 'next': {
      if (s.phase === 'lobby' || s.phase === 'gameOver') return { state: s0, error: '現在無法推進。' }
      return { state: advance(s) }
    }
    case 'restart': {
      const next = clone(s)
      next.phase = 'lobby'
      next.day = 0
      next.deadline = 0
      next.night = null
      next.votes = {}
      next.broadcasts = []
      next.chat = []
      next.logs = []
      next.shotQueue = []
      next.winner = null
      next.winnerText = ''
      next.voteSummary = null
      next.sheriffElected = false
      next.guardLast = null
      next.lastNightDeaths = []
      next.lastExecuted = null
      next.knightUsed = false
      next.explodeUsed = false
      next.revealAll = false
      next.shotFrom = null
      next.potions = {}
      next.seats.forEach((p) => {
        p.alive = true
        p.role = null
        p.sheriff = false
        p.revealedIdiot = false
        p.canVote = true
        p.loverId = null
        p.charmed = false
        p.silenced = false
        p.extraLives = 0
        p.deathReason = null
        p.deathDay = null
        p.privateLog = []
        p.voteFor = null
        p.actionDone = []
      })
      return { state: next }
    }
    case 'broadcast': {
      if (!me.isAdmin) return { state: s0, error: '只有管理員可以廣播。' }
      const text = intent.text.trim().slice(0, 300)
      if (!text) return { state: s0, error: '廣播內容不能為空。' }
      pushCast(s, text)
      return { state: s }
    }
    case 'kick': {
      if (!me.isAdmin) return { state: s0, error: '只有管理員可以踢人。' }
      if (s.phase !== 'lobby') return { state: s0, error: '遊戲開始後無法踢人。' }
      const target = seatById(s, intent.target)
      if (!target || target.isAdmin) return { state: s0, error: '無法踢出該玩家。' }
      s.seats = s.seats.filter((p) => p.id !== target.id)
      pushLog(s, `${target.name} 被移出房間`)
      return { state: s }
    }
    case 'config': {
      if (!me.isAdmin) return { state: s0, error: '只有管理員可以設定。' }
      return { state: updateConfig(s, intent.config) }
    }
    case 'chat': {
      const text = intent.text.trim().slice(0, 400)
      if (!text) return { state: s0 }
      if (me.silenced && me.alive && s.phase !== 'night') {
        return { state: s0, error: '你今晚被禁言，白天無法發言。' }
      }
      const last = [...s.chat].reverse().find((c) => c.from === me.id)
      if (last && Date.now() - last.at < 350) return { state: s0, error: '訊息送得太快了。' }
      let channel: ChatMsg['channel'] = 'day'
      if (!me.alive) channel = 'dead'
      else if (s.phase === 'night') {
        if (!isWolfRole(me.role)) return { state: s0, error: '夜晚請閉眼，無法發言。' }
        channel = 'wolf'
      }
      s.chat.push({ id: uid(), from: me.id, name: me.name, text, at: Date.now(), channel })
      if (s.chat.length > 500) s.chat.splice(0, s.chat.length - 500)
      return { state: s }
    }
    case 'vote': {
      if (s.phase !== 'vote' && s.phase !== 'sheriffVote') return { state: s0, error: '現在不是投票時間。' }
      if (!me.alive || !me.canVote || me.silenced) return { state: s0, error: '你沒有投票權。' }
      if (intent.target !== 'skip') {
        const target = seatById(s, intent.target)
        if (!target?.alive) return { state: s0, error: '該玩家無法被投票。' }
      }
      s.votes[me.id] = intent.target
      me.voteFor = intent.target
      if (allVoted(s) && s.config.autoAdvance) return { state: advance(s) }
      return { state: s }
    }
    case 'shoot': {
      if (s.phase !== 'shot') return { state: s0, error: '現在不是開槍時間。' }
      if (s.shotQueue[0] !== me.id) return { state: s0, error: '不是你的開槍時機。' }
      const target = seatById(s, intent.target)
      if (!target?.alive) return { state: s0, error: '請選擇存活的玩家。' }
      s.shotQueue.shift()
      pushCast(s, `${me.name} 開槍帶走了 ${target.name}。`)
      applyDeaths(s, [{ id: target.id, reason: 'shot' }])
      if (checkWin(s)) return { state: s }
      if (s.shotQueue.length) return { state: beginShot(s, s.shotFrom ?? 'day') }
      return { state: afterShots(s) }
    }
    case 'duel': {
      if (s.phase !== 'discussion') return { state: s0, error: '只能白天討論時決鬥。' }
      if (me.role !== 'knight' || !me.alive) return { state: s0, error: '你不是騎士。' }
      if (s.knightUsed) return { state: s0, error: '決鬥已經使用過了。' }
      const target = seatById(s, intent.target)
      if (!target?.alive || target.id === me.id) return { state: s0, error: '請選擇其他存活玩家。' }
      s.knightUsed = true
      const targetIsWolf = isWolfRole(target.role)
      pushCast(s, `騎士 ${me.name} 向 ${target.name} 發起決鬥！`)
      if (targetIsWolf) {
        pushCast(s, `${target.name} 是狼人，決鬥失敗當場死亡。`)
        applyDeaths(s, [{ id: target.id, reason: 'duel' }])
      } else {
        pushCast(s, `${target.name} 是好人，騎士 ${me.name} 壯烈犧牲。`)
        applyDeaths(s, [{ id: me.id, reason: 'duel' }])
      }
      if (checkWin(s)) return { state: s }
      if (s.shotQueue.length) return { state: beginShot(s, 'duel') }
      s.deadline = Date.now() + s.config.discussSeconds * 1000
      return { state: s }
    }
    case 'explode': {
      // 白狼王在白天發言或投票階段都能自爆；自爆即結束這一天，跳過投票。
      if (!['discussion', 'vote', 'sheriffVote'].includes(s.phase)) {
        return { state: s0, error: '只能白天發言或投票階段自爆。' }
      }
      if (me.role !== 'whiteWolfKing' || !me.alive) return { state: s0, error: '你不是白狼王。' }
      if (s.explodeUsed) return { state: s0, error: '自爆已經使用過了。' }
      const target = seatById(s, intent.target)
      if (!target?.alive || target.id === me.id) return { state: s0, error: '請選擇其他存活玩家。' }
      s.explodeUsed = true
      pushCast(s, `白狼王 ${me.name} 自爆，翻開身分牌，並帶走了 ${target.name}。今天直接進入夜晚，跳過投票。`)
      applyDeaths(s, [
        { id: target.id, reason: 'explode' },
        { id: me.id, reason: 'explode' },
      ])
      if (checkWin(s)) return { state: s }
      if (s.shotQueue.length) return { state: beginShot(s, 'day') }
      return { state: startNight(s) }
    }
    case 'night': {
      if (s.phase !== 'night' || !s.night) return { state: s0, error: '現在不是夜晚。' }
      const n = s.night
      const step = n.steps[n.index]
      if (!me.alive) return { state: s0, error: '你已經死亡。' }
      const done = (n.acted[step.key] ?? []).includes(me.id)
      // 狼人可以在時限內改選目標，直到全隊達成共識或時間到。
      if (done && step.key !== 'wolves') return { state: s0, error: '你已經行動過了。' }
      const t = intent.target ? seatById(s, intent.target) : undefined
      const t2 = intent.target2 ? seatById(s, intent.target2) : undefined
      if (step.role && !['wolves'].includes(step.key) && me.role !== step.role) {
        return { state: s0, error: '現在不是你的行動回合。' }
      }

      switch (step.key) {
        case 'guard': {
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (s.guardLast === t.id) return { state: s0, error: '不能連續兩晚守護同一人。' }
          n.guardTarget = t.id
          break
        }
        case 'wolves': {
          if (!isWolfRole(me.role)) return { state: s0, error: '你不是狼人。' }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (isWolfRole(t.role)) return { state: s0, error: '不能殺害狼隊友。' }
          n.wolfPicks[me.id] = t.id
          break
        }
        case 'seer': {
          if (me.role !== 'seer') return { state: s0, error: '你不是預言家。' }
          if (!t?.alive || t.id === me.id) return { state: s0, error: '請選擇其他存活玩家。' }
          n.seerTarget = t.id
          const wolf = isWolfRole(t.role) && t.role !== 'hiddenWolf'
          note(me, `查驗結果：${t.name} 是${wolf ? '狼人' : '好人'}。`)
          if (t.role === 'fox') {
            note(me, `你查驗到妖狐 ${t.name}，妖狐即刻死亡。`)
            n.extraDeaths.push(t.id)
          }
          break
        }
        case 'witch': {
          if (me.role !== 'witch') return { state: s0, error: '你不是女巫。' }
          const potions = s.potions[me.id] ?? { heal: true, poison: true }
          const wantHeal = !!intent.heal
          if (wantHeal) {
            if (!potions.heal) return { state: s0, error: '解藥已經用過了。' }
            if (!n.wolfTarget) return { state: s0, error: '今晚沒有人被狼人襲擊。' }
            if (n.wolfTarget === me.id && !s.config.witchSelfSave) return { state: s0, error: '本局女巫不能自救。' }
            if (n.wolfTarget === n.poison) return { state: s0, error: '不能同時救人與毒人。' }
            potions.heal = false
            n.heal = true
            note(me, `你使用解藥救了 ${nameOf(s, n.wolfTarget)}。`)
          }
          if (intent.target) {
            if (!potions.poison) return { state: s0, error: '毒藥已經用過了。' }
            if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
            if (wantHeal) return { state: s0, error: '同一晚不能同時使用兩種藥。' }
            if (t.id === me.id) return { state: s0, error: '不能毒自己。' }
            potions.poison = false
            n.poison = t.id
            note(me, `你使用毒藥毒了 ${t.name}。`)
          }
          s.potions[me.id] = potions
          break
        }
        case 'raven': {
          if (me.role !== 'raven') return { state: s0, error: '你不是烏鴉。' }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          n.raven = t.id
          note(me, `你在 ${t.name} 頭上留下了記號。`)
          break
        }
        case 'cupid': {
          if (me.role !== 'cupid') return { state: s0, error: '你不是邱比特。' }
          if (!t?.alive || !t2?.alive) return { state: s0, error: '請選擇兩位存活玩家。' }
          if (t.id === t2.id) return { state: s0, error: '請選擇兩位不同的玩家。' }
          n.cupidA = t.id
          n.cupidB = t2.id
          t.loverId = t2.id
          t2.loverId = t.id
          note(t, `你是情侶，戀人是 ${t2.name}。`)
          note(t2, `你是情侶，戀人是 ${t.name}。`)
          break
        }
        case 'wolfBeauty': {
          if (me.role !== 'wolfBeauty') return { state: s0, error: '你不是狼美人。' }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (isWolfRole(t.role)) return { state: s0, error: '不能魅惑狼人。' }
          n.charm = t.id
          s.seats.forEach((p) => (p.charmed = false))
          t.charmed = true
          note(me, `你魅惑了 ${t.name}。`)
          break
        }
        case 'gravekeeper': {
          if (me.role !== 'gravekeeper') return { state: s0, error: '你不是守墓人。' }
          // 昨天沒有人被放逐時沒有資訊可查，直接結束這一回合，避免整夜卡住。
          if (!s.lastExecuted || intent.skip) {
            note(me, '昨天沒有人被放逐，今晚沒有可查驗的對象。')
            break
          }
          if (t && t.id !== s.lastExecuted) return { state: s0, error: '只能查驗昨天被放逐的人。' }
          const target = seatById(s, s.lastExecuted)
          if (!target) return { state: s0, error: '找不到目標。' }
          n.graveTarget = target.id
          note(me, `查驗結果：昨天被放逐的 ${target.name} 是${isWolfRole(target.role) ? '狼人' : '好人'}。`)
          break
        }
        default: {
          const mechanic = roleMechanic(me.role)
          if (mechanic === 'none') return { state: s0, error: '這個角色沒有夜間行動。' }
          if (intent.skip) {
            note(me, '你選擇略過今晚的角色技能。')
            break
          }
          if (mechanic === 'revive') {
            if (!t || t.alive) return { state: s0, error: '請選擇一名已死亡的玩家。' }
            t.alive = true
            t.canVote = true
            t.silenced = false
            t.deathReason = null
            t.deathDay = null
            note(me, `你復活了 ${t.name}。`)
            pushCast(s, `${me.name} 的技能使 ${t.name} 復活。`)
            break
          }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (['investigate', 'attack', 'silence', 'copy', 'convert'].includes(mechanic) && t.id === me.id) {
            return { state: s0, error: '請選擇其他玩家。' }
          }
          if (mechanic === 'investigate') {
            note(me, `查驗結果：${t.name} 是「${ROLES[t.role!].name}」（${ROLES[t.role!].team === 'wolf' ? '狼人' : ROLES[t.role!].team === 'third' ? '第三方' : '好人'}）。`)
          } else if (mechanic === 'protect') {
            n.protectedTargets.push(t.id)
            note(me, `你守護了 ${t.name}，使其免受今晚的攻擊。`)
          } else if (mechanic === 'attack') {
            if (isWolfRole(me.role) && isWolfRole(t.role)) {
              return { state: s0, error: '不能攻擊狼隊友。' }
            }
            n.roleKills.push(t.id)
            note(me, `你對 ${t.name} 發動了攻擊。`)
          } else if (mechanic === 'voteBonus') {
            n.voteBonusTargets.push(t.id)
            note(me, `你標記了 ${t.name}，其下一次投票將額外計一票。`)
          } else if (mechanic === 'silence') {
            n.silencedTargets.push(t.id)
            note(me, `你封鎖了 ${t.name}，使其明天不能發言或投票。`)
          } else if (mechanic === 'copy' || mechanic === 'convert') {
            n.roleChanges.push({ actorId: me.id, targetId: t.id, mechanic })
            note(me, mechanic === 'copy' ? `你將在今晚複製 ${t.name} 的角色。` : `你將在今晚把 ${t.name} 轉化到自己的陣營。`)
          } else if (mechanic === 'link') {
            if (!t2?.alive || t.id === t2.id) return { state: s0, error: '請選擇兩位不同的存活玩家。' }
            t.loverId = t2.id
            t2.loverId = t.id
            note(t, `你是情侶，戀人是 ${t2.name}。`)
            note(t2, `你是情侶，戀人是 ${t.name}。`)
          } else {
            return { state: s0, error: '目前無法執行這個角色技能。' }
          }
          break
        }
        case 'quiet':
          break
      }

      markActed(s, me.id, step.key)
      if (allActed(s) && s.config.autoAdvance) return { state: advance(s) }
      return { state: s }
    }
    default:
      return { state: s0, error: '未知的操作。' }
  }
}

function allVoted(s: GameState): boolean {
  const voters = s.seats.filter((p) => p.alive && p.canVote && !p.silenced)
  return voters.length > 0 && voters.every((p) => !!s.votes[p.id])
}

/* ------------------------------- visibility ------------------------------- */

export function viewFor(s: GameState, viewerId: string | null): ClientState {
  const me = s.seats.find((p) => p.id === viewerId) ?? null
  const reveal = s.revealAll
  const isWolf = isWolfRole(me?.role)
  const step = s.phase === 'night' && s.night ? s.night.steps[s.night.index] : null
  const night = s.night

  const players = s.seats.map((p) => ({
    id: p.id,
    name: p.name,
    alive: p.alive,
    connected: p.connected,
    isAdmin: p.isAdmin,
    sheriff: p.sheriff,
    revealedIdiot: p.revealedIdiot,
    canVote: p.canVote,
    role:
      reveal || p.id === me?.id || (s.config.revealDeathRole && !p.alive) ? p.role : undefined,
    deathReason: reveal ? p.deathReason : undefined,
    deathDay: p.deathDay,
  }))

  const you = me
    ? {
        id: me.id,
        name: me.name,
        role: me.role,
        team: me.role ? ROLES[me.role].team : null,
        alive: me.alive,
        isAdmin: me.isAdmin,
        sheriff: me.sheriff,
        canVote: me.canVote,
        privateLog: me.privateLog,
        lover: me.loverId
          ? { id: me.loverId, name: seatById(s, me.loverId)?.name ?? '？' }
          : null,
        potions: me.role === 'witch' ? s.potions[me.id] ?? null : null,
        actedThisStep: !!(step && night?.acted[step.key]?.includes(me.id)),
        guardLast: s.guardLast,
        canDuel: s.phase === 'discussion' && me.alive && me.role === 'knight' && !s.knightUsed,
        canExplode:
          ['discussion', 'vote', 'sheriffVote'].includes(s.phase) &&
          me.alive &&
          me.role === 'whiteWolfKing' &&
          !s.explodeUsed,
      }
    : null

  const chat = s.chat.filter(
    (c) => c.channel === 'day' || (c.channel === 'dead' && (!me ? true : !me.alive || reveal)),
  )
  const wolfChat = isWolf || reveal ? s.chat.filter((c) => c.channel === 'wolf') : []

  const witchVictim =
    me?.role === 'witch' && step?.key === 'witch' && night?.wolfTarget
      ? nameOf(s, night.wolfTarget)
      : null

  const wolfPicks =
    isWolf && step?.key === 'wolves' && night
      ? Object.entries(night.wolfPicks).map(([voter, target]) => ({
          voter,
          voterName: nameOf(s, voter),
          target,
          targetName: nameOf(s, target),
        }))
      : []

  return {
    code: s.code,
    phase: s.phase,
    day: s.day,
    deadline: s.deadline,
    serverNow: Date.now(),
    config: s.config,
    players,
    you,
    step: step ? { key: step.key, label: step.label, index: s.night!.index, total: s.night!.steps.length } : null,
    wolfMates: isWolf
      ? s.seats.filter((p) => p.role && isWolfRole(p.role) && p.id !== me?.id).map((p) => ({ id: p.id, name: p.name, alive: p.alive }))
      : [],
    wolfPicks,
    wolfChat,
    chat,
    votesCast: s.phase === 'vote' || s.phase === 'sheriffVote' || s.phase === 'voteResult' ? Object.keys(s.votes) : [],
    myVote: me ? s.votes[me.id] ?? null : null,
    voteSummary: s.phase === 'voteResult' || s.phase === 'gameOver' ? s.voteSummary : null,
    witchVictim,
    deathsTonight: s.phase === 'dawn' ? s.lastNightDeaths : [],
    broadcasts: s.broadcasts,
    pendingShotForMe: s.phase === 'shot' && !!me && s.shotQueue[0] === me.id,
    pendingShooter:
      s.phase === 'shot' && s.shotQueue[0] !== me?.id ? nameOf(s, s.shotQueue[0]) : null,
    winner: s.winner,
    winnerText: s.winnerText,
    seatOrder: s.seats.map((p) => p.id),
  }
}

export function phaseLabel(phase: Phase, day: number): string {
  switch (phase) {
    case 'lobby':
      return '等待開始'
    case 'reveal':
      return '確認角色'
    case 'night':
      return `第 ${day} 夜`
    case 'dawn':
      return `第 ${day} 天・天亮`
    case 'sheriffVote':
      return '警長選舉'
    case 'discussion':
      return `第 ${day} 天・討論`
    case 'vote':
      return `第 ${day} 天・投票`
    case 'voteResult':
      return `第 ${day} 天・結果`
    case 'shot':
      return '技能發動'
    case 'gameOver':
      return '遊戲結束'
  }
}
