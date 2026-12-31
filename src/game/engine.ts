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
  Team,
  VoteSummary,
} from '../types.ts'
import { ROLES, isWolfRole, roleMechanic } from '../data/roles.ts'
import { specFor } from '../data/roleSpecs.ts'
import { isHouse, sanitizeRoleVariants, variantFor } from '../data/ruleVariants.ts'
import {
  DEFAULT_NIGHT_ORDER,
  NIGHT_STEP_BY_KEY,
  patchFromRuleSet,
  sanitizeNightOrder,
  type NightStepKey,
} from '../data/ruleSets.ts'

export const MIN_SEATS = 4

const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6)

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
    winCondition: pack.winCondition ?? 'edge',
    sheriffMode: pack.sheriffMode ?? 'full',
    wolfExplode: pack.wolfExplode ?? true,
    wolfSelfKill: pack.wolfSelfKill ?? true,
    deathSkillSeal: pack.deathSkillSeal ?? true,
    tieVote: pack.tieVote ?? 'pk',
    thirdPartyWin: pack.thirdPartyWin ?? 'mainstream',
    genericMechanicMode: pack.genericMechanicMode ?? 'limited',
    roleVariants: pack.roleVariants ?? {},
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
const variantId = (s: GameState, role: RoleId) => variantFor(role, s.config).id
const houseRole = (s: GameState, role: RoleId) => isHouse(role, s.config)
function isGodRole(role: RoleId | null | undefined): boolean {
  return !!role && ROLES[role]?.team === 'good' && role !== 'villager' && role !== 'elder'
}
function isCivilianRole(role: RoleId | null | undefined): boolean {
  return role === 'villager' || role === 'elder'
}
/** 主流版不與狼隊互認/帶刀的狼角色（其他狼全滅後繼承刀）。 */
function wolfIsolated(s: GameState, p: Seat): boolean {
  if (!p.role) return false
  const isolatedRole = ((p.role === 'hiddenWolf' || p.role === 'codex60' || p.role === 'codex58') && !houseRole(s, p.role)) || (p.role === 'codex108' && specActive(s,p.role)) || (p.role === 'codex113' && specActive(s,p.role) && !(s.roleData?.[p.id]?.knifeOn))
  if (!isolatedRole) return false
  return s.seats.some((x) => x.alive && x.id !== p.id && isWolfRole(x.role) && !((x.role === 'hiddenWolf' || x.role === 'codex60' || x.role === 'codex58') && !houseRole(s, x.role!)))
}
function wolfCanKnife(s: GameState, p: Seat): boolean {
  return p.alive && isWolfRole(p.role) && !wolfIsolated(s, p)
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
  const allowed: (keyof GameConfig)[] = ['roleCounts','revealSeconds','stepSeconds','dawnSeconds','discussSeconds','voteSeconds','shotSeconds','sheriff','witchSelfSave','autoAdvance','revealDeathRole','ruleSetId','nightOrder','sameGuardHealKills','winCondition','sheriffMode','wolfExplode','wolfSelfKill','deathSkillSeal','tieVote','thirdPartyWin','genericMechanicMode','roleVariants']
  const cleanPatch: Partial<GameConfig> = {}
  for (const key of allowed) if (key in patch) (cleanPatch as Record<string, unknown>)[key] = patch[key]
  const next = { ...s.config, ...cleanPatch }
  const changesRules = ['roleCounts', 'sheriff', 'witchSelfSave', 'nightOrder', 'sameGuardHealKills','winCondition','sheriffMode','wolfExplode','wolfSelfKill','deathSkillSeal','tieVote','thirdPartyWin','genericMechanicMode','roleVariants'].some(
    (key) => key in cleanPatch,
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
      typeof cleanPatch.ruleSetId === 'string' && cleanPatch.ruleSetId
        ? cleanPatch.ruleSetId
        : changesRules
          ? 'custom'
          : s.config.ruleSetId,
    nightOrder: sanitizeNightOrder(next.nightOrder),
    sameGuardHealKills: !!next.sameGuardHealKills,
    winCondition: next.winCondition === 'city' ? 'city' : 'edge',
    sheriffMode: 'sheriffMode' in cleanPatch && ['full','simple','off'].includes(next.sheriffMode) ? next.sheriffMode : 'sheriff' in cleanPatch ? (next.sheriff ? 'simple' : 'off') : (['full','simple','off'].includes(next.sheriffMode) ? next.sheriffMode : 'off'),
    sheriff: ('sheriffMode' in cleanPatch ? next.sheriffMode !== 'off' : 'sheriff' in cleanPatch ? !!next.sheriff : next.sheriffMode !== 'off'),
    wolfExplode: !!next.wolfExplode,
    wolfSelfKill: !!next.wolfSelfKill,
    deathSkillSeal: !!next.deathSkillSeal,
    tieVote: next.tieVote === 'none' ? 'none' : 'pk',
    thirdPartyWin: next.thirdPartyWin === 'house' ? 'house' : 'mainstream',
    genericMechanicMode: next.genericMechanicMode === 'house' ? 'house' : 'limited',
    roleVariants: sanitizeRoleVariants(next.roleVariants),
    witchSelfSave: variantFor('witch', { roleVariants: sanitizeRoleVariants(next.roleVariants) }).id !== 'mainstream',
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
      if (!alive.some((p) => wolfCanKnife(s, p))) continue
    } else if (def.role && !has(def.role)) continue
    if (key === 'codex54' && !houseRole(s, 'codex54')) continue
    steps.push({ key: def.key, label: def.label, role: def.role, team: def.team })
  }
  // 魔術師/交換師/噩夢之影/占卜師主流版最先行動
  const priority = ['codex16', 'codex40', 'codex61', 'codex21']
  steps.sort((a, b) => {
    const pa = priority.indexOf(a.key), pb = priority.indexOf(b.key)
    return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb)
  })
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
    guardTargets: {},
    seerTarget: null,
    heal: false,
    poison: null,
    poisons: [],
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
    blocked: [], silenceOnly: [], voteBlockOnly: [], actions: [], protectedAll: [], substitutes: [],
  }
  s.seats.forEach((p) => { p.silenced = p.id ? !!(s.roleData?.[p.id]?.permaSilenced) : false; p.voteBlocked = !!(s.roleData?.[p.id]?.permaSilenced) })
  // 血月封印 / 野孩子覺醒 / 狼王子繼承（夜晚開始處理）
  for (const p of s.seats) {
    const d = s.roleData?.[p.id]
    if (!d) continue
    if (d.pendingSeal) { s.night.sealGood = true; d.pendingSeal = false }
    if (p.alive && p.role === 'codex105' && specActive(s, p.role) && d.modelId && !seatById(s, d.modelId as string)?.alive && !d.awakened) {
      d.awakened = true; p.role = 'wolf'; note(p, '榜樣已死亡，你覺醒為狼人。')
    }
  }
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
  s.genericUses = {}; s.genericLast = {}; s.swappedIds = []; s.dreamLast = null
  s.mechLearned = {}; s.mechPoisonUsed = []; s.mechKnifeUsed = []; s.evilReflectUsed = []
  s.elderSealed = false; s.sheriffCandidates = []; s.sheriffWithdrawn = []; s.sheriffDecisions = {}
  s.sheriffPkCandidates = []; s.sheriffPkRound = 0; s.sheriffExplodeCount = 0; s.sheriffResume = false; s.sheriffLost = false
  s.pendingBadgeFrom = null; s.badgeReturn = null; s.votePkCandidates = []; s.votePkRound = 0
  s.knightUsedBy = []; s.explodeUsedBy = []; s.guardLastBy = {}; s.ravenLast = null
  s.roleData = {}; s.delayedDeaths = []; s.lastVotes = {}; s.extraVoteRound = false; s.bloodMoonFinal = null; s.sheriffSpeechOrder = []; s.sheriffSpeechIndex = 0
  s.phase = 'reveal'
  pushCast(s, `遊戲開始！共 ${s.seats.length} 位玩家。請確認自己的角色，天黑請閉眼。`)
  pushLog(s, `遊戲開始，玩家 ${s.seats.length} 人`)
  return { state: s }
}

/* -------------------------------- night flow ------------------------------- */

function requiredActors(s: GameState, key: string): string[] {
  const alive = s.seats.filter((p) => p.alive)
  if (key === 'wolves') return alive.filter((p) => wolfCanKnife(s, p)).map((p) => p.id)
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
  const picks = Object.values(n.wolfPicks).filter((x) => x !== 'skip')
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
  for (const p of s.seats.filter((x) => wolfCanKnife(s, x))) {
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

  const victimId = n.wolfTarget && n.wolfWhitelist?.length && !n.wolfWhitelist.includes(n.wolfTarget) ? null : n.wolfTarget
  if (victimId) {
    const victim = seatById(s, victimId)
    if (victim?.alive) {
      const guarded = !n.doomHowl && (n.guardTarget === victimId || Object.values(n.guardTargets ?? {}).includes(victimId) || protectedTargets.includes(victimId))
      const healed = n.heal && !n.doomHowl
      const isFox = victim.role === 'fox'
      if (n.dreamTarget === victimId) {
        note(victim, '你昨晚在夢中，免疫了夜間傷害。')
      } else if (victim.role === 'codex59' && !houseRole(s, 'codex59')) {
        note(victim, '惡靈騎士免疫了夜間襲擊。')
      } else if (victim.role === 'codex86' && specActive(s, victim.role)) {
        note(victim, '殺人狂免疫了狼刀。')
      } else if ((victim.role === 'codex88' || victim.role === 'codex90') && specActive(s, victim.role)) {
        note(victim, '你免疫了狼刀。')
      } else if (victim.role === 'codex98' && specActive(s, victim.role) && s.day === 1) {
        note(victim, '旅人首夜免疫狼刀。')
      } else if (victim.role === 'codex93' && specActive(s, victim.role) && !s.roleData?.[victim.id]?.lonerShieldUsed) {
        rd(s, victim.id).lonerShieldUsed = true; note(victim, '獨行者免疫了一次狼刀。')
      } else if (s.roleData?.[victim.id]?.shield) {
        rd(s, victim.id).shield = false; note(victim, '護盾抵擋了狼刀。')
      } else if (isFox) {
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
  for (const poisonId of new Set([n.poison, ...(n.poisons ?? [])].filter(Boolean) as string[])) {
    const p = seatById(s, poisonId)
    if (p?.alive) {
      if (p.role === 'codex18' && !houseRole(s, 'codex18')) { note(p, '你免疫了女巫的毒藥。'); continue }
      if (n.dreamTarget === poisonId) continue
      if ((n.protectedAll ?? []).includes(poisonId)) continue
      if (s.roleData?.[poisonId]?.shield) { rd(s, poisonId).shield = false; continue }
      deaths.push({ id: p.id, reason: 'poison' })
    }
  }
  if (n.dreamTarget) {
    const dreamer = seatById(s, n.dreamTarget)
    if (dreamer?.alive && s.dreamLast === n.dreamTarget) deaths.push({ id: dreamer.id, reason: 'roleSkill' })
    s.dreamLast = n.dreamTarget
  } else s.dreamLast = null
  for (const id of n.roleKills ?? []) {
    const p = seatById(s, id)
    if (p?.alive && n.dreamTarget !== id && !protectedTargets.includes(id) && n.guardTarget !== id && !Object.values(n.guardTargets ?? {}).includes(id)) {
      deaths.push({ id, reason: 'roleSkill' })
    }
  }
  for (const id of n.extraDeaths) {
    const p = seatById(s, id)
    if (p?.alive) deaths.push({ id, reason: 'seer' })
  }
  s.guardLastBy = { ...(n.guardTargets ?? {}) }
  s.guardLast = n.guardTarget ?? null

  s.ravenLast = n.raven ?? null
  for (const dd of [...(s.delayedDeaths ?? [])]) {
    if (dd.day <= s.day) {
      const p = seatById(s, dd.id)
      if (p?.alive) { deaths.push({ id: dd.id, reason: 'roleSkill' }); const a = seatById(s, dd.actor); if (a) rd(s, a.id).reapCount = (typeof rd(s, a.id).reapCount === 'number' ? rd(s, a.id).reapCount as number : 0) + 1 }
      s.delayedDeaths = (s.delayedDeaths ?? []).filter((x) => x !== dd)
    }
  }
  // 護衛代替死亡 / 幻影替身 / 流浪者連坐
  for (let i = 0; i < deaths.length; i++) {
    const sub = (n.substitutes ?? []).find((x) => x.target === deaths[i].id && seatById(s, x.sub)?.alive)
    if (sub) deaths[i] = { id: sub.sub, reason: deaths[i].reason }
    const phantom = s.seats.find((p) => p.alive && p.role === 'codex94' && specActive(s, p.role) && s.roleData?.[p.id]?.decoyId)
    if (phantom && deaths[i].id === phantom.id) { deaths[i] = { id: s.roleData![phantom.id].decoyId as string, reason: deaths[i].reason }; rd(s, phantom.id).phantomKill = true }
  }
  const died = applyDeaths(s, deaths)
  for (const p of s.seats) {
    if (p.alive && p.role === 'codex97' && specActive(s, p.role)) {
      const host = s.roleData?.[p.id]?.visitingId as string | undefined
      if (host && died.has(host)) { applyDeaths(s, [{ id: p.id, reason: 'roleSkill' }]); died.add(p.id) }
    }
  }
  if (s.bloodMoonFinal) {
    const bm = seatById(s, s.bloodMoonFinal); s.bloodMoonFinal = null
    if (bm?.alive) { applyDeaths(s, [{ id: bm.id, reason: 'vote' }]); died.add(bm.id) }
  }
  s.lastNightDeaths = [...died]

  for (const targetId of n.silencedTargets ?? []) {
    const target = seatById(s, targetId)
    if (target?.alive) {
      target.silenced = true
      if (s.config.genericMechanicMode === 'house') target.voteBlocked = true
    }
  }
  for (const id of n.silenceOnly ?? []) { const x = seatById(s, id); if (x?.alive && s.roleData?.[id]?.clanProtected !== s.day + 1) x.silenced = true }
  for (const id of n.voteBlockOnly ?? []) { const x = seatById(s, id); if (x?.alive && s.roleData?.[id]?.clanProtected !== s.day + 1) x.voteBlocked = true }
  for (const change of n.roleChanges ?? []) {
    const actor = seatById(s, change.actorId)
    const target = seatById(s, change.targetId)
    if (!actor?.alive || !target?.alive || !target?.role) continue
    if (change.mechanic === 'copy') {
      actor.role = target.role
      if (target.role === 'witch' && !s.potions[actor.id]) s.potions[actor.id] = { heal: true, poison: true }
      if (target.role === 'elder') actor.extraLives = Math.max(actor.extraLives, 1)
      note(actor, `你複製了 ${target.name} 的角色：${ROLES[target.role].name}。`)
    } else {
      const actorTeam = ROLES[actor.role!].team
      const convertedRole = actorTeam === 'wolf' ? 'wolf' : actorTeam === 'third' ? 'fox' : 'villager'
      target.role = convertedRole
      delete s.potions[target.id]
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
  if (bear && houseRole(s, 'bearTamer')) {
    const idx = s.seats.findIndex((p) => p.id === bear.id)
    const left = s.seats[(idx - 1 + s.seats.length) % s.seats.length]
    const right = s.seats[(idx + 1) % s.seats.length]
    const roar = [left, right].some((p) => p.id !== bear.id && p.alive && isWolfRole(p.role))
    pushCast(s, roar ? '🐻 馴熊師的熊咆哮了！' : '🐻 馴熊師的熊安靜無聲。')
  } else if (bear) {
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
      if (s.config.sheriffMode === 'full' && !s.sheriffLost) {
        s.pendingBadgeFrom = p.id
        pushCast(s, `警長 ${p.name} 已經死亡，請決定警徽移交或撕毀。`)
      } else {
        pushCast(s, `警長 ${p.name} 已經死亡，警徽失效。`)
      }
    }
    if (p.role === 'elder' && !houseRole(s, 'elder') && d.reason !== 'wolf' && !s.elderSealed) {
      s.elderSealed = true
      pushCast(s, '長老被非狼方式殺死，好人陣營技能被封印。')
    }
    died.add(p.id)
    if (p.role === 'codex91' && specActive(s, p.role) && s.day === 1 && (d.reason === 'vote' || d.reason === 'wolf')) {
      setWin(s, 'third', '天使在首回合死亡，天使獨自獲勝！')
    }
    note(p, `你已死亡（${reasonLabel(d.reason)}）。`)
    pushLog(s, `${p.name} 死亡（${reasonLabel(d.reason)}）`)

    if (p.loverId) {
      const lover = seatById(s, p.loverId)
      if (lover?.alive) {
        pushCast(s, `${lover.name} 因戀人 ${p.name} 死亡而殉情。`)
        queue.push({ id: lover.id, reason: 'lover' })
      }
    }
    if (p.role === 'codex12' && !houseRole(s, 'codex12') && s.night?.dreamTarget) {
      const dreamer = seatById(s, s.night.dreamTarget)
      if (dreamer?.alive && d.reason !== 'vote') queue.push({ id: dreamer.id, reason: 'roleSkill' })
    }
    if (p.role === 'wolfBeauty') {
      const charmed = s.seats.find((x) => x.alive && x.charmed)
      if (charmed) {
        pushCast(s, `${charmed.name} 受到狼美人的魅惑，隨之死亡。`)
        queue.push({ id: charmed.id, reason: 'charm' })
      }
    }
    // 專屬被動：繼承/榜樣/傀儡/雙生/尾巴/副警長
    for (const x of s.seats) {
      if (!x.alive || x.id === p.id) continue
      const xd = s.roleData?.[x.id]
      if (!xd) continue
      if ((x.role === 'codex39' || x.role === 'codex110') && specActive(s, x.role) && xd.modelId === p.id && !xd.inherited) {
        xd.inherited = true; x.role = p.role; giveSkillState(s, x, p.role!); note(x, `你繼承了 ${p.name} 的身分：${ROLES[p.role!].name}。`)
      }
      if (x.role === 'codex83' && specActive(s, x.role) && xd.puppetId === p.id) { /* 傀儡死吸血鬼不陪葬 */ }
      if (p.role === 'codex83' && specActive(s, p.role) && s.roleData?.[p.id]?.puppetId === x.id) queue.push({ id: x.id, reason: 'charm' })
      if (xd.twinId === p.id) queue.push({ id: x.id, reason: 'lover' })
      if (x.role === 'codex70' && specActive(s, x.role) && isWolfRole(p.role) && !xd.inherited) {
        xd.inherited = true; xd.learnedRole = p.role; note(x, `你繼承了 ${p.name} 的技能。`)
      }
      if (x.role === 'codex109' && specActive(s, x.role) && isWolfRole(p.role)) xd.cubReady = true
    }
    if (ROLES[p.role!]?.team === 'good') {
      for (const x of s.seats.filter((y) => y.alive && y.role === 'codex82' && specActive(s, y.role))) {
        const xd = rd(s, x.id); const tails = (typeof xd.tails === 'number' ? xd.tails : 9) - (isCivilianRole(p.role) ? 1 : 2)
        xd.tails = tails; note(x, `你剩下 ${Math.max(0, tails)} 條尾巴。`)
        if (tails <= 0) queue.push({ id: x.id, reason: 'roleSkill' })
      }
    }
    if (p.sheriff === false && s.pendingBadgeFrom === p.id) {
      const deputy = s.seats.find((y) => y.alive && y.role === 'codex125' && specActive(s, y.role))
      if (deputy) { deputy.sheriff = true; s.pendingBadgeFrom = null; pushCast(s, `副警長 ${deputy.name} 繼承了警徽。`) }
    }
    const sealReasons: DeathReason[] = ['poison', 'lover', 'charm', 'duel', 'explode']
    const sealed = s.config.deathSkillSeal && sealReasons.includes(d.reason)
    const shooterRole = (p.role === 'hunter' || p.role === 'wolfKing' || (p.role === 'codex54' && !houseRole(s, 'codex54')) || (p.role === 'codex26' && specActive(s, p.role)) || (p.role === 'codex60' && !houseRole(s, 'codex60') && s.mechLearned?.[p.id] === 'hunter')) && !(s.elderSealed && ROLES[p.role!]?.team === 'good')
    if (shooterRole && d.reason !== 'poison' && !sealed) {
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
  if (s.config.sheriffMode === 'full' && !s.sheriffResume) {
    s.phase = 'sheriffCandidacy'
    s.sheriffCandidates = []
    s.sheriffWithdrawn = []
    s.sheriffDecisions = {}
    s.deadline = Date.now() + s.config.voteSeconds * 1000
    pushCast(s, '現在進行警長競選：想上警的玩家請選擇「上警」，其餘玩家選擇「警下」。')
    pushLog(s, '警長上警開始')
    return s
  }
  s.phase = 'sheriffVote'
  s.votes = {}
  s.deadline = Date.now() + s.config.voteSeconds * 1000
  pushCast(s, s.config.sheriffMode === 'full' ? '警長競選繼續：警下玩家請投票，退水玩家無投票權。' : '現在進行警長選舉，請投票給一位玩家。最高票者當選警長（1.5 票）。')
  pushLog(s, '警長選舉開始')
  return s
}
function sheriffCandidatesAlive(s: GameState): string[] {
  return (s.sheriffCandidates ?? []).filter((id) => seatById(s, id)?.alive && !(s.sheriffWithdrawn ?? []).includes(id))
}
function finishSheriff(s: GameState, winnerId: string | null): GameState {
  s.sheriffElected = true
  s.sheriffResume = false
  if (winnerId) {
    const p = seatById(s, winnerId)
    if (p?.alive) { p.sheriff = true; pushCast(s, `${p.name} 當選警長！擁有 1.5 票與歸票權。`); pushLog(s, `警長：${p.name}`) }
  } else {
    s.sheriffLost = true
    pushCast(s, '本局警徽流失，沒有警長。')
  }
  return beginDiscussion(s)
}
function maybeBadge(s: GameState, ret: NonNullable<GameState['badgeReturn']>): GameState | null {
  if (s.config.sheriffMode !== 'full' || !s.pendingBadgeFrom || s.phase === 'gameOver') return null
  s.badgeReturn = ret
  s.phase = 'badgeTransfer'
  s.deadline = Date.now() + s.config.shotSeconds * 1000
  pushCast(s, '請已故警長決定警徽移交給一位存活玩家，或撕毀警徽。')
  return s
}
function resumeAfterBadge(s: GameState): GameState {
  const ret = s.badgeReturn
  s.badgeReturn = null
  s.pendingBadgeFrom = null
  if (checkWin(s)) return s
  if (ret === 'dawn') {
    s.phase = 'dawn'; s.deadline = Date.now() + s.config.dawnSeconds * 1000; return s
  }
  if (ret === 'discussion') return beginDiscussion(s)
  if (ret === 'afterVote') return s.shotQueue.length ? beginShot(s, 'day') : startNight(s)
  if (ret === 'afterShots') return afterShots(s)
  return startNight(s)
}

function beginDiscussion(s: GameState): GameState {
  s.votePkCandidates = []; s.votePkRound = 0
  s.phase = 'discussion'
  s.votes = {}
  s.voteSummary = null
  s.deadline = Date.now() + s.config.discussSeconds * 1000
  pushCast(s, `請開始討論。發言結束後將進入投票（${Math.round(s.config.discussSeconds / 60)} 分鐘）。`)
  pushLog(s, '白天討論')
  return s
}

function beginVote(s: GameState): GameState {
  s.lastExecuted = null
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
    if (!p.alive || !p.canVote || p.voteBlocked) continue
    const target = s.votes[p.id]
    if (!target || target === 'skip') continue
    let w = weighted && p.sheriff ? 1.5 : 1
    if (weighted && specActive(s, p.role) && ['codex77','codex124','codex127'].includes(p.role!)) w += 1
    if (weighted && specActive(s, p.role) && p.role === 'codex126') w += 0.5
    if (weighted && specActive(s, p.role) && p.role === 'codex131' && (s.votePkRound ?? 0) > 0) w += 1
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
  s.lastVotes = { ...s.votes }
  let summary = tally(s, '放逐投票', true)
  if (summary.tie) {
    const goat = s.seats.find((p) => p.alive && p.role === 'codex14' && specActive(s, p.role))
    if (goat) summary = { ...summary, executed: goat.id, tie: false }
  }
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
    if (p?.role === 'joker' && !houseRole(s, 'joker')) {
      setWin(s, 'joker', '小丑被投票放逐，小丑陣營獲勝！')
      return s
    }
    if (p && (p.role === 'codex19' || p.role === 'codex87') && specActive(s, p.role)) {
      const voters = s.seats.filter((x) => x.alive && s.votes[x.id] === ex)
      s.lastExecuted = ex
      applyDeaths(s, [{ id: ex, reason: 'vote' }, ...voters.map((v) => ({ id: v.id, reason: 'roleSkill' as const }))])
      pushCast(s, `${p.name} 爆炸，帶走了所有投票給他的人！`)
      if (s.seats.filter((x) => x.alive).length === 0) { setWin(s, 'third', '炸彈人炸死所有人，獨自獲勝！'); return s }
    } else if (p?.role === 'codex57' && specActive(s, p.role) && s.seats.filter((x) => x.alive && isWolfRole(x.role)).length === 1) {
      s.bloodMoonFinal = ex; s.lastExecuted = ex
      pushCast(s, '血月使徒作為最後一狼被放逐，將延後一晚出局。')
    } else if (p?.role === 'idiot' && !p.revealedIdiot && !s.elderSealed) {
      p.revealedIdiot = true
      p.canVote = houseRole(s, 'idiot')
      pushCast(s, `${p.name} 翻開白痴身分牌，免於被放逐${houseRole(s, 'idiot') ? '' : '，但失去投票權'}。`)
      pushLog(s, '白痴翻牌免死')
    } else {
      s.lastExecuted = ex
      applyDeaths(s, [{ id: ex, reason: 'vote' }])
    }
  }
  if (checkWin(s)) return s
  const badge = maybeBadge(s, 'afterVote'); if (badge) return badge
  if (s.shotQueue.length) return beginShot(s, 'day')
  if (s.extraVoteRound) { s.extraVoteRound = false; pushCast(s, '法官/時空之力追加一輪投票！'); return beginVote(s) }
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
  const badge = maybeBadge(s, 'afterShots'); if (badge) return badge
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
  if (s.config.sheriffMode === 'full' && summary.tie && !(s.sheriffPkRound ?? 0)) {
    const max = summary.counts[0].votes
    s.sheriffPkCandidates = summary.counts.filter((c) => c.votes === max).map((c) => c.id)
    s.sheriffPkRound = 1
    s.votes = {}
    s.phase = 'sheriffVote'
    s.deadline = Date.now() + s.config.voteSeconds * 1000
    pushCast(s, '警長選舉平票，進入 PK 重投；再平票警徽流失。')
    return s
  }
  return finishSheriff(s, summary.executed)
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
  if (s.phase === 'gameOver') return true
  const alive = s.seats.filter((p) => p.alive)
  // 專屬第三方勝利
  for (const p of alive) {
    if (!specActive(s, p.role)) continue
    const d = s.roleData?.[p.id] ?? {}
    const marks = Array.isArray(d.marks) ? d.marks as string[] : []
    if ((p.role === 'codex84' || p.role === 'codex83') && alive.length > 1 && alive.every((x) => x.id === p.id || marks.includes(x.id) || d.puppetId === x.id))
      return setWin(s, 'third', `${ROLES[p.role!].name} 標記了所有存活者，獨自獲勝！`)
    if ((p.role === 'codex86' || p.role === 'codex88') && alive.length === 1)
      return setWin(s, 'third', `${ROLES[p.role!].name} 最後存活，獨自獲勝！`)
    if (p.role === 'codex89' && typeof d.reapCount === 'number' && d.reapCount >= 3)
      return setWin(s, 'third', '死神收割三人，獨自獲勝！')
    if (p.role === 'codex96' && typeof d.begCount === 'number' && d.begCount >= 3)
      return setWin(s, 'third', '乞丐成功乞討三次，獨自獲勝！')
    if (p.role === 'codex100' && typeof d.ghoulCount === 'number' && d.ghoulCount >= 3)
      return setWin(s, 'third', '食屍鬼吞噬三具屍體，獨自獲勝！')
    if (p.role === 'codex97' && Array.isArray(d.visited) && alive.every((x) => x.id === p.id || (d.visited as string[]).includes(x.id)) && alive.length > 1)
      return setWin(s, 'third', '流浪者拜訪了所有存活者，獨自獲勝！')
  }
  const lovers = alive.filter((p) => p.loverId && alive.some((x) => x.id === p.loverId))
  if (alive.length === 2 && lovers.length === 2) {
    return setWin(s, 'lovers', '最後只剩這對戀人存活，情侶陣營獲勝！')
  }
  if (s.config.thirdPartyWin === 'mainstream' && alive.length === 3 && lovers.length === 2 && alive.some((p) => p.role === 'cupid')) {
    return setWin(s, 'lovers', '最後只剩情侶與邱比特存活，情侶陣營獲勝！')
  }
  const wolves = alive.filter((p) => isWolfRole(p.role))
  const others = alive.filter((p) => !isWolfRole(p.role))
  const godsAlive = alive.filter((p) => isGodRole(p.role)).length
  const civiliansAlive = alive.filter((p) => isCivilianRole(p.role)).length
  const hadGods = Object.entries(s.config.roleCounts).some(([r, c]) => (c ?? 0) > 0 && isGodRole(r as RoleId))
  const hadCivilians = Object.entries(s.config.roleCounts).some(([r, c]) => (c ?? 0) > 0 && isCivilianRole(r as RoleId)) || alive.length > 0
  const wolfCondition = wolves.length > 0 && (s.config.winCondition === 'edge'
    ? (hadGods && godsAlive === 0) || (hadCivilians && civiliansAlive === 0 && s.seats.some((p) => isCivilianRole(p.role)))
    : others.length === 0)
  const foxAlive = alive.some((p) => p.role === 'fox' && !houseRole(s, 'fox'))
  if (s.config.thirdPartyWin === 'mainstream' && foxAlive && (wolves.length === 0 || wolfCondition)) {
    return setWin(s, 'third', '妖狐在勝負決定時仍存活，妖狐獨自獲勝！')
  }
  const soloAlive = alive.some((p) => (p.role === 'codex86' || p.role === 'codex88') && specActive(s, p.role))
  if (wolves.length === 0 && soloAlive && alive.length > 1) return false
  if ((wolves.length === 0 || wolfCondition) && s.config.thirdPartyWin === 'mainstream') {
    const survivor = alive.find((p) => specActive(s, p.role) && ['codex82','codex90','codex93','codex98'].includes(p.role!))
    if (survivor) return setWin(s, 'third', `${ROLES[survivor.role!].name} 在勝負決定時仍存活，獨自獲勝！`)
    const gambler = alive.find((p) => p.role === 'codex92' && specActive(s, p.role) && s.roleData?.[p.id]?.modelId)
    if (gambler) {
      const model = seatById(s, s.roleData![gambler.id].modelId as string)
      const winningTeam = wolves.length === 0 ? 'good' : 'wolf'
      if (model && ROLES[model.role!].team === winningTeam) return setWin(s, 'third', '賭徒押注正確，獨自獲勝！')
    }
  }
  if (wolves.length === 0) {
    if (s.config.thirdPartyWin === 'house' && alive.length > 0 && alive.every((p) => ROLES[p.role!].team === 'third')) {
      return setWin(s, 'third', '狼人與好人都已退場，存活的第三方獲勝！')
    }
    return setWin(s, 'good', '所有狼人都已被淘汰，好人陣營獲勝！')
  }
  if (wolfCondition) {
    return setWin(s, 'wolf', s.config.winCondition === 'edge' ? '神職或平民已被屠邊，狼人陣營獲勝！' : '所有好人與第三方角色都已被淘汰，狼人陣營獲勝！')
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
    case 'dawn': {
      const badge = maybeBadge(s, 'dawn'); if (badge) return badge
      if (s.shotQueue.length) return beginShot(s, 'dawn')
      if (s.sheriffResume && s.config.sheriffMode === 'full' && !s.sheriffElected) {
        s.phase = 'sheriffWithdraw'; s.sheriffDecisions = {}
        s.deadline = Date.now() + s.config.voteSeconds * 1000
        pushCast(s, '警長競選恢復：請警上玩家決定是否退水。')
        return s
      }
      return s.config.sheriff && s.day === 1 && !s.sheriffElected ? beginSheriffVote(s) : beginDiscussion(s)
    }
    case 'sheriffCandidacy': {
      const cands = sheriffCandidatesAlive(s)
      if (!cands.length) return finishSheriff(s, null)
      if (cands.length === 1) return finishSheriff(s, cands[0])
      s.phase = 'sheriffWithdraw'; s.sheriffDecisions = {}
      // 候選人依座位序發言（隨機起點）
      const ordered = s.seats.filter((p) => cands.includes(p.id)).map((p) => p.id)
      const startAt = ordered.length ? Math.floor(Math.random() * ordered.length) : 0
      s.sheriffSpeechOrder = [...ordered.slice(startAt), ...ordered.slice(0, startAt)]
      s.sheriffSpeechIndex = 0
      s.deadline = Date.now() + s.config.voteSeconds * 1000
      pushCast(s, `警長候選人依序發言：${s.sheriffSpeechOrder.map((id) => nameOf(s, id)).join(' → ')}。第一位：${nameOf(s, s.sheriffSpeechOrder[0])}。`)
      return s
    }
    case 'sheriffWithdraw': {
      const cands = sheriffCandidatesAlive(s)
      if (!cands.length) return finishSheriff(s, null)
      if (cands.length === 1) return finishSheriff(s, cands[0])
      const voters = s.seats.filter((p) => p.alive && !(s.sheriffCandidates ?? []).includes(p.id))
      if (!voters.length) return finishSheriff(s, null)
      s.sheriffResume = false
      return beginSheriffVote(s)
    }
    case 'sheriffVote':
      return sheriffResult(s)
    case 'badgeTransfer':
      pushCast(s, '警徽被撕毀，本局之後沒有警長。')
      s.sheriffLost = true
      return resumeAfterBadge(s)
    case 'discussion':
      return beginVote(s)
    case 'vote':
      return tallyVote(s)
    case 'voteResult': {
      if (s.config.tieVote === 'pk' && s.voteSummary?.tie && !(s.votePkRound ?? 0)) {
        const max = s.voteSummary.counts[0].votes
        s.votePkCandidates = s.voteSummary.counts.filter((c) => c.votes === max).map((c) => c.id)
        s.votePkRound = 1
        pushCast(s, '平票進入 PK 重投；再平票無人出局。')
        return beginVote(s)
      }
      s.votePkCandidates = []
      s.votePkRound = 0
      return afterVote(s)
    }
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

/* ------------------------- 專屬角色技能（roleSpecs） ------------------------- */
type RD = Record<string, unknown>
function rd(s: GameState, id: string): RD {
  s.roleData ??= {}
  return (s.roleData[id] ??= {})
}
function rdArr(s: GameState, id: string, key: string): string[] {
  const d = rd(s, id)
  if (!Array.isArray(d[key])) d[key] = []
  return d[key] as string[]
}
function specActive(s: GameState, role: RoleId | null | undefined): boolean {
  return !!role && !!specFor(role) && !houseRole(s, role)
}
function teamLabel(t: Team) { return t === 'wolf' ? '狼人' : t === 'third' ? '第三方' : '好人' }
function seerShowsWolf(s: GameState, t: Seat): boolean {
  if (!t.role) return false
  if (t.role === 'hiddenWolf' && !houseRole(s, 'hiddenWolf')) return false
  if (t.role === 'codex67' && specActive(s, t.role)) return false
  if (t.role === 'codex127' && specActive(s, t.role)) return true
  if (t.role === 'codex106' && specActive(s, t.role) && rd(s, t.id).disguised) return !isWolfRole(t.role)
  if (t.role === 'codex113' && specActive(s, t.role)) return false
  return isWolfRole(t.role)
}
function neighbors(s: GameState, p: Seat): Seat[] {
  const alive = s.seats.filter((x) => x.alive)
  const i = alive.findIndex((x) => x.id === p.id)
  if (i < 0 || alive.length < 2) return []
  return [alive[(i - 1 + alive.length) % alive.length], alive[(i + 1) % alive.length]].filter((x) => x.id !== p.id)
}
function giveSkillState(s: GameState, p: Seat, role: RoleId) {
  if (role === 'witch' && !s.potions[p.id]) s.potions[p.id] = { heal: true, poison: true }
  if (role === 'elder') p.extraLives = Math.max(p.extraLives, 1)
}

/** 回傳 error 字串或 null（成功，已套用效果並記錄行動） */
function handleSpecNight(s: GameState, me: Seat, intent: { target?: string | null; target2?: string | null; skip?: boolean }): string | null {
  const n = s.night!
  const spec = specFor(me.role)!
  const d = rd(s, me.id)
  if (intent.skip) { note(me, '你選擇略過今晚的角色技能。'); return null }
  if (spec.start && s.day < spec.start) return `此技能第 ${spec.start} 晚起才能使用。`
  const uses = typeof d.uses === 'number' ? d.uses : 0
  if (spec.uses && uses >= spec.uses) return '此技能次數已用完。'
  const t = intent.target ? seatById(s, intent.target) : undefined
  const t2 = intent.target2 ? seatById(s, intent.target2) : undefined
  const needTarget = spec.target !== 'none'
  if (needTarget && !t) return '請選擇目標。'
  if (t && spec.target !== 'dead' && !t.alive && !['inspectDead'].includes(spec.k)) return '請選擇存活的玩家。'
  if (t && spec.target === 'dead' && t.alive) return '請選擇已死亡的玩家。'
  if (t && spec.target === 'other' && t.id === me.id) return '請選擇其他玩家。'
  if (spec.target === 'two' && (!t2?.alive || t2.id === t?.id)) return '請選擇兩位不同的存活玩家。'
  if (spec.noRepeat && t && d.lastTarget === t.id) return '不能連續兩晚選同一人。'
  if (t && spec.k === 'inspectFull' && spec.noRepeat && rdArr(s, me.id, 'inspected').includes(t.id)) return '不能重複查驗同一人。'
  const done = (msg: string) => { note(me, msg); if (spec.uses) d.uses = uses + 1; if (t) d.lastTarget = t.id; return null }
  const full = (x: Seat) => `「${ROLES[x.role!].name}」（${teamLabel(ROLES[x.role!].team)}）`
  switch (spec.k) {
    case 'pureWhite': {
      if (t!.role === 'codex59' && !houseRole(s, 'codex59') && !(s.evilReflectUsed ?? []).includes(t!.id + ':seer')) { (s.evilReflectUsed ??= []).push(t!.id + ':seer'); n.extraDeaths.push(me.id) }
      if (s.day >= 2 && isWolfRole(t!.role)) { n.roleKills.push(t!.id); return done(`查驗結果：${t!.name} 是${full(t!)}，純白之光令其出局。`) }
      return done(`查驗結果：${t!.name} 是${full(t!)}。`)
    }
    case 'inspectFull': rdArr(s, me.id, 'inspected').push(t!.id); return done(`查驗結果：${t!.name} 是${full(t!)}。`)
    case 'inspectTeam': return done(`查驗結果：${t!.name} 是${seerShowsWolf(s, t!) ? '狼人' : teamLabel(ROLES[t!.role!].team)}。`)
    case 'inspectExecuted': {
      const ex = s.lastExecuted ? seatById(s, s.lastExecuted) : undefined
      return done(ex ? `昨天被放逐的 ${ex.name} 是${full(ex)}。` : '昨天沒有人被放逐，今晚沒有資訊。')
    }
    case 'inspectAction': return done(`${t!.name} 今晚${(n.actions ?? []).some((a) => a.actor === t!.id) ? '有' : '沒有'}發動夜間技能。`)
    case 'inspectVote': {
      const v = s.lastVotes?.[t!.id]; const vt = v ? seatById(s, v) : undefined
      return done(vt ? `${t!.name} 昨日投票${isWolfRole(vt.role) ? '投中了狼人' : '沒有投中狼人'}。` : `${t!.name} 昨日沒有有效投票紀錄。`)
    }
    case 'inspectVisit': {
      const a = [...(n.actions ?? [])].reverse().find((x) => x.actor === t!.id)
      return done(a ? `${t!.name} 今晚造訪了 ${nameOf(s, a.target)}。` : `${t!.name} 今晚沒有造訪任何人。`)
    }
    case 'inspectActionTypes': {
      const kinds = [...new Set((n.actions ?? []).filter((a) => a.target === t!.id).map((a) => a.kind))]
      return done(kinds.length ? `${t!.name} 今晚被施加了：${kinds.join('、')}。` : `${t!.name} 今晚沒有被施加任何行動。`)
    }
    case 'inspectVisitors': return done(`今晚有 ${(n.actions ?? []).filter((a) => a.target === t!.id).length} 人造訪 ${t!.name}。`)
    case 'inspectNeighbors': return done(`${t!.name} 的鄰居是：${neighbors(s, t!).map((x) => `${x.name}（${ROLES[x.role!].name}）`).join('、')}。`)
    case 'inspectAura': return done(`${t!.name} ${t!.role === 'villager' || t!.role === 'wolf' ? '沒有特殊能力' : '有特殊能力'}。`)
    case 'delayedSeer': case 'awakener': return done(spec.k === 'awakener' ? `查驗結果：${t!.name} 是${full(t!)}。` : `查驗結果：${t!.name} 是${seerShowsWolf(s, t!) ? '狼人' : '好人'}。`)
    case 'apprenticeSeer': {
      if (s.seats.some((p) => p.alive && p.role === 'seer')) return done('預言家還活著，你尚未繼承查驗能力。')
      if (!t?.alive || t.id === me.id) return '請選擇其他存活玩家。'
      return done(`查驗結果：${t.name} 是${seerShowsWolf(s, t) ? '狼人' : '好人'}。`)
    }
    case 'research': {
      const samples = rdArr(s, me.id, 'samples')
      if (!samples.includes(t!.id)) samples.push(t!.id)
      return done(samples.length >= 2 ? `研究完成：${t!.name} 是${full(t!)}。` : `已採集 ${t!.name} 的樣本（${samples.length}/2）。`)
    }
    case 'soulMessenger': return done(`${t!.name} 的身分是${full(t!)}。`)
    case 'titleInspector': {
      const v = s.lastVotes?.[t!.id]
      return done(v ? `${t!.name} 昨日投票給 ${nameOf(s, v)}。` : `${t!.name} 昨日沒有有效投票紀錄。`)
    }
    case 'traveler': {
      const alive = s.seats.filter((p) => p.alive); const i = alive.findIndex((p) => p.id === me.id)
      let dir = '附近沒有狼人'
      for (let step = 1; step < alive.length; step++) {
        const L = alive[(i - step + alive.length) % alive.length], R = alive[(i + step) % alive.length]
        if (isWolfRole(L.role) && isWolfRole(R.role)) { dir = '左右兩邊都有狼人'; break }
        if (isWolfRole(L.role)) { dir = '左邊'; break }
        if (isWolfRole(R.role)) { dir = '右邊'; break }
      }
      return done(`離你最近的狼人在${dir}。`)
    }
    case 'protect': case 'protectAdjacent': case 'dreamProtect': case 'titleGuardCaptain': case 'wolfPriest':
      n.protectedTargets.push(t!.id); return done(`你守護了 ${t!.name}。`)
    case 'protectAll': n.protectedTargets.push(t!.id); (n.protectedAll ??= []).push(t!.id); return done(`你守護了 ${t!.name}，使其免於任何夜間死亡。`)
    case 'protectSubstitute': case 'wolfStandin':
      (n.substitutes ??= []).push({ target: t!.id, sub: me.id }); return done(`你守護了 ${t!.name}，他夜死將由你代替。`)
    case 'blessShield': case 'merchant': {
      if (spec.k === 'merchant' && isWolfRole(t!.role)) { n.extraDeaths.push(me.id); return done(`你把技能贈給了狼人 ${t!.name}，遭到反噬。`) }
      rd(s, t!.id).shield = true; return done(`你給了 ${t!.name} 一面免死護盾。`)
    }
    case 'trade': rd(s, t!.id).giftInspect = true; return done(`你贈送了 ${t!.name} 一次性查驗技能。`)
    case 'titlePriest': n.protectedTargets.push(t!.id); return done(`儀式保護了 ${t!.name}。`)
    case 'titleClan': rd(s, t!.id).clanProtected = s.day + 1; return done(`你庇護了族人 ${t!.name}。`)
    case 'apothecary': {
      if (t!.role === 'witch') {
        const pot = s.potions[t!.id] ?? { heal: true, poison: true }; pot.heal = true; s.potions[t!.id] = pot
        return done(`你補充了女巫 ${t!.name} 的解藥。`)
      }
      rd(s, t!.id).permaSilenced = true; t!.silenced = true; t!.voteBlocked = true
      return done(`你對 ${t!.name} 使用迷魂藥，其永久禁言禁票。`)
    }
    case 'wizard': {
      const pot = (d.potions as { heal: boolean; poison: boolean }) ?? { heal: true, poison: true }
      if (t!.id === me.id) {
        if (!pot.heal) return '解藥已用完。'
        if (!n.wolfTarget) return '今晚沒有狼刀目標可救。'
        pot.heal = false; d.potions = pot; n.heal = true; return done(`你使用解藥救了 ${nameOf(s, n.wolfTarget)}。`)
      }
      if (!pot.poison) return '毒藥已用完。'
      pot.poison = false; d.potions = pot; (n.poisons ??= []).push(t!.id); return done(`你使用毒藥毒了 ${t!.name}。`)
    }
    case 'silence': (n.silenceOnly ??= []).push(t!.id); return done(`你封鎖了 ${t!.name}，使其明天不能發言。`)
    case 'voteBan': (n.voteBlockOnly ??= []).push(t!.id); return done(`你封鎖了 ${t!.name}，使其明天不能投票。`)
    case 'curse': n.voteBonusTargets.push(t!.id); return done(`你詛咒了 ${t!.name}，其明天多承受一票。`)
    case 'fear': case 'blockSkill': (n.blocked ??= []).push(t!.id); return done(`你封鎖了 ${t!.name} 今晚的技能。`)
    case 'hypnotize': (n.blocked ??= []).push(t!.id); n.protectedTargets.push(t!.id); (n.protectedAll ??= []).push(t!.id); return done(`你催眠了 ${t!.name}。`)
    case 'control': rd(s, t!.id).controlledTo = t2!.id; (n.blocked ??= []).push(t!.id); return done(`你改向了 ${t!.name} 的技能目標。`)
    case 'wolfPuppet': rd(s, t!.id).puppetVote = t2!.id; return done(`你操控了 ${t!.name} 明天的投票。`)
    case 'wolfIllusion': rd(s, t!.id).illusion = s.day; return done(`你對 ${t!.name} 製造了幻象。`)
    case 'diviner': n.wolfWhitelist = [t!.id, ...neighbors(s, t!).map((x) => x.id)]; return done(`你標記了 ${t!.name}，今晚狼人只能刀他或其鄰居。`)
    case 'tribunal': {
      // 簡化共識：參會者 t 與被裁決者 t2；參會者存活即視為同意（報告註明）
      n.roleKills.push(t2!.id); return done(`審判庭裁決 ${t2!.name}，其今晚死亡。`)
    }
    case 'judge': case 'timeRewind': s.extraVoteRound = true; return done('你宣告隔天放逐後追加一輪投票。')
    case 'amplifyBlock': {
      if (t!.id === me.id) { d.amplifyNext = true; return done('你增幅了自己的下一次技能。') }
      (n.blocked ??= []).push(t!.id); return done(`你削弱封鎖了 ${t!.name} 今晚的技能。`)
    }
    case 'reviveStrip': {
      t!.alive = true; t!.canVote = true; t!.deathReason = null; t!.deathDay = null
      rd(s, t!.id).skillStripped = true
      pushCast(s, `${t!.name} 復活了。`); return done(`你復活了 ${t!.name}（失去技能）。`)
    }
    case 'necro': case 'ghoul': {
      d.learnedRole = t!.role
      if (spec.k === 'ghoul') d.ghoulCount = (typeof d.ghoulCount === 'number' ? d.ghoulCount : 0) + 1
      return done(`你獲得了 ${t!.name} 的技能：${ROLES[t!.role!].name}，下一晚起可使用。`)
    }
    case 'copySkill': case 'stealSkill': {
      d.learnedRole = t!.role
      if (spec.k === 'stealSkill') (n.blocked ??= []).push(t!.id)
      return done(`你${spec.k === 'stealSkill' ? '偷取' : '複製'}了 ${t!.name} 的技能：${ROLES[t!.role!].name}，下一晚起可使用。`)
    }
    case 'inheritModel': case 'modelFollow': case 'modelWolf': case 'gambler':
      d.modelId = t!.id; return done(`你選擇了 ${t!.name} 作為榜樣/押注對象。`)
    case 'thief': case 'thiefWolf': case 'transform': {
      const old = me.role; me.role = t!.role; giveSkillState(s, me, t!.role!)
      return done(`你成為了${full(t!)}（原角色 ${ROLES[old!].name}）。`)
    }
    case 'shapeshifter': {
      const old = me.role; me.role = t!.role; t!.role = old; giveSkillState(s, me, me.role!)
      return done(`你與死者 ${t!.name} 交換了身分，成為${full(me)}。`)
    }
    case 'swapNumbers': {
      if ((s.swappedIds ?? []).some((id) => id === t!.id || id === t2!.id)) return '每人整局只能被交換一次。'
      ;(n.swaps ??= []).push([t!.id, t2!.id]); (s.swappedIds ??= []).push(t!.id, t2!.id)
      return done(`你交換了 ${t!.name} 與 ${t2!.name} 今晚的號碼。`)
    }
    case 'loversCard': {
      if (t!.loverId || t2!.loverId) return '其中一位已經有戀人了。'
      t!.loverId = t2!.id; t2!.loverId = t!.id
      note(t!, `你是情侶，戀人是 ${t2!.name}。`); note(t2!, `你是情侶，戀人是 ${t!.name}。`)
      return done(`你指定 ${t!.name} 與 ${t2!.name} 成為情侶。`)
    }
    case 'twins': {
      d.twinId = t!.id; rd(s, t!.id).twinId = me.id
      note(t!, `你是雙生者，另一位是 ${me.name}。`)
      return done(`你與 ${t!.name} 成為雙生者。`)
    }
    case 'chameleon': d.disguised = !d.disguised; return done(`你${d.disguised ? '開啟' : '關閉'}了偽裝陣營。`)
    case 'twoFace': d.knifeOn = !d.knifeOn; return done(`你${d.knifeOn ? '切換為狼面，今晚可參與狼刀' : '切換為人面'}。`)
    case 'wolfClaw': case 'doubleKnife': case 'soloKill': case 'titleJudge': {
      if (spec.k === 'titleJudge' && !isWolfRole(t!.role)) n.extraDeaths.push(me.id)
      n.roleKills.push(t!.id); return done(`你對 ${t!.name} 發動了攻擊。`)
    }
    case 'poisonWolf': rd(s, t!.id).skillStripped = true; return done(`你毒封了 ${t!.name} 的技能。`)
    case 'whiteEyeWolf': return done(`${t!.name} 是${ROLES[t!.role!].team === 'good' && t!.role !== 'villager' ? '神職' : '非神職'}。`)
    case 'wolfWitch': {
      if (t!.role === 'codex13') n.roleKills.push(t!.id)
      return done(`查驗結果：${t!.name} 是${full(t!)}。`)
    }
    case 'wolfTracker': {
      const a = [...(n.actions ?? [])].reverse().find((x) => x.actor === t!.id)
      return done(a ? `${t!.name} 今晚造訪了 ${nameOf(s, a.target)}。` : `${t!.name} 今晚沒有造訪任何人。`)
    }
    case 'doomHowl': n.doomHowl = true; return done('末日嚎叫響起，今晚狼刀無視守護與解藥。')
    case 'vampire': {
      if (!d.puppetId) { d.puppetId = t!.id; rdArr(s, me.id, 'marks').push(t!.id); return done(`你選擇 ${t!.name} 為傀儡。`) }
      if (!rdArr(s, me.id, 'marks').includes(t!.id)) rdArr(s, me.id, 'marks').push(t!.id)
      return done(`你吸噬標記了 ${t!.name}。`)
    }
    case 'piper': {
      const marks = rdArr(s, me.id, 'marks')
      const targets = s.day === 1 ? [t!] : [t!, t2!].filter(Boolean) as Seat[]
      for (const x of targets) if (!marks.includes(x.id)) marks.push(x.id)
      const charmed = s.seats.filter((p) => p.alive && marks.includes(p.id))
      for (const c of charmed) note(c, `被迷惑者互認：${charmed.map((x) => x.name).join('、')}。`)
      return done(`你迷惑了 ${targets.map((x) => x.name).join('、')}。`)
    }
    case 'arsonist': {
      if (t!.id === me.id) {
        const marks = rdArr(s, me.id, 'marks')
        for (const id of marks) if (seatById(s, id)?.alive) n.roleKills.push(id)
        d.marks = []
        return done('你點火燒死了所有被淋油的人。')
      }
      if (!rdArr(s, me.id, 'marks').includes(t!.id)) rdArr(s, me.id, 'marks').push(t!.id)
      return done(`你對 ${t!.name} 淋了油。`)
    }
    case 'reaper': {
      ;(s.delayedDeaths ??= []).push({ id: t!.id, day: s.day + 1, actor: me.id })
      return done(`你標記了 ${t!.name}，其將於隔晚被收割。`)
    }
    case 'demon': return done(`${t!.name} 是${ROLES[t!.role!].team === 'good' && t!.role !== 'villager' ? '神職' : '平民/非神'}。`)
    case 'beggar': {
      const kinds = ['查驗', '守護', '禁言'] as const
      const kind = kinds[(typeof d.begCount === 'number' ? d.begCount : 0) % 3]
      d.begCount = (typeof d.begCount === 'number' ? d.begCount : 0) + 1
      if (kind === '查驗') return done(`你乞討到查驗：${t!.name} 是${teamLabel(ROLES[t!.role!].team)}。`)
      if (kind === '守護') { n.protectedTargets.push(t!.id); return done(`你乞討到守護，保護了 ${t!.name}。`) }
      ;(n.silenceOnly ??= []).push(t!.id); return done(`你乞討到禁言，封鎖了 ${t!.name}。`)
    }
    case 'wanderer': {
      d.visitingId = t!.id
      if (!rdArr(s, me.id, 'visited').includes(t!.id)) rdArr(s, me.id, 'visited').push(t!.id)
      return done(`你今晚拜訪 ${t!.name} 家避開狼刀。`)
    }
    case 'phantom': d.decoyId = t!.id; return done(`你設置 ${t!.name} 為替身。`)
    case 'revengeGhost': {
      if (me.alive) return done('你還活著，復仇尚未觸發。')
      n.roleKills.push(t!.id); d.revenged = true; return done(`你向 ${t!.name} 復仇。`)
    }
    default:
      // 被動/職位類：記錄狀態即可
      return done(`「${ROLES[me.role!].name}」技能已確認：${spec.desc}`)
  }
}

/* -------------------------------- intents -------------------------------- */

export function handleIntent(
  s0: GameState,
  playerId: string,
  intent: Intent,
): { state: GameState; error?: string } {
  const originalMe = seatById(s0, playerId)
  if (!originalMe) return { state: s0, error: '找不到玩家。' }

  if (!['night','vote','chat','shoot','duel','explode','sheriffRun','sheriffWithdraw','badge','sheriffSpeechDone'].includes(intent.t)) {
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
      const text = typeof intent.text === 'string' ? intent.text.trim().slice(0, 300) : ''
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
      const text = typeof intent.text === 'string' ? intent.text.trim().slice(0, 400) : ''
      if (!text) return { state: s0 }
      if (s.phase === 'sheriffWithdraw' && (s.sheriffSpeechIndex ?? 0) < (s.sheriffSpeechOrder?.length ?? 0) && s.sheriffSpeechOrder?.[s.sheriffSpeechIndex ?? 0] !== me.id && me.alive) {
        return { state: s0, error: `現在是 ${nameOf(s, s.sheriffSpeechOrder?.[s.sheriffSpeechIndex ?? 0])} 的候選人發言時間。` }
      }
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
    case 'sheriffRun': {
      if (s.phase !== 'sheriffCandidacy' || !me.alive) return { state: s0, error: '現在不是上警階段。' }
      s.sheriffDecisions = { ...(s.sheriffDecisions ?? {}), [me.id]: true }
      s.sheriffCandidates = (s.sheriffCandidates ?? []).filter((id) => id !== me.id)
      if (intent.run) s.sheriffCandidates.push(me.id)
      const aliveIds = s.seats.filter((x) => x.alive).map((x) => x.id)
      if (aliveIds.every((id) => s.sheriffDecisions?.[id]) && s.config.autoAdvance) return { state: advance(s) }
      return { state: s }
    }
    case 'sheriffSpeechDone': {
      if (s.phase !== 'sheriffWithdraw') return { state: s0, error: '現在不是候選人發言階段。' }
      const order = s.sheriffSpeechOrder ?? []
      const idx = s.sheriffSpeechIndex ?? 0
      if (order[idx] !== me.id && !me.isAdmin) return { state: s0, error: '還沒輪到你發言。' }
      s.sheriffSpeechIndex = idx + 1
      if (s.sheriffSpeechIndex < order.length) pushCast(s, `下一位候選人發言：${nameOf(s, order[s.sheriffSpeechIndex])}。`)
      else pushCast(s, '候選人發言結束，請警上玩家決定是否退水。')
      s.deadline = Date.now() + s.config.voteSeconds * 1000
      return { state: s }
    }
    case 'sheriffSpeechDone': {
      if (s.phase !== 'sheriffWithdraw') return { state: s0, error: '現在不是候選人發言階段。' }
      const order = s.sheriffSpeechOrder ?? []
      const idx = s.sheriffSpeechIndex ?? 0
      if (order[idx] !== me.id && !me.isAdmin) return { state: s0, error: '還沒輪到你發言。' }
      s.sheriffSpeechIndex = idx + 1
      if (s.sheriffSpeechIndex < order.length) pushCast(s, `下一位候選人發言：${nameOf(s, order[s.sheriffSpeechIndex])}。`)
      else pushCast(s, '候選人發言結束，請警上玩家決定是否退水。')
      s.deadline = Date.now() + s.config.voteSeconds * 1000
      return { state: s }
    }
    case 'sheriffWithdraw': {
      if (s.phase !== 'sheriffWithdraw' || !me.alive) return { state: s0, error: '現在不是退水階段。' }
      if (!(s.sheriffCandidates ?? []).includes(me.id)) return { state: s0, error: '你不在警上。' }
      if ((s.sheriffSpeechIndex ?? 0) < (s.sheriffSpeechOrder?.length ?? 0)) return { state: s0, error: '候選人發言尚未結束。' }
      s.sheriffDecisions = { ...(s.sheriffDecisions ?? {}), [me.id]: true }
      if (intent.withdraw && !(s.sheriffWithdrawn ?? []).includes(me.id)) (s.sheriffWithdrawn ??= []).push(me.id)
      const cands = s.sheriffCandidates ?? []
      if (cands.every((id) => s.sheriffDecisions?.[id] || !seatById(s, id)?.alive) && s.config.autoAdvance) return { state: advance(s) }
      return { state: s }
    }
    case 'badge': {
      if (s.phase !== 'badgeTransfer' || s.pendingBadgeFrom !== me.id) return { state: s0, error: '不是你的警徽移交時機。' }
      if (intent.target) {
        const target = seatById(s, intent.target)
        if (!target?.alive) return { state: s0, error: '只能移交給存活玩家。' }
        target.sheriff = true
        pushCast(s, `${me.name} 將警徽移交給 ${target.name}。`)
      } else {
        s.sheriffLost = true
        pushCast(s, `${me.name} 撕毀了警徽，本局之後沒有警長。`)
      }
      return { state: resumeAfterBadge(s) }
    }
    case 'vote': {
      if (s.phase !== 'vote' && s.phase !== 'sheriffVote') return { state: s0, error: '現在不是投票時間。' }
      if (!me.alive || !me.canVote || me.voteBlocked) return { state: s0, error: '你沒有投票權。' }
      if (s.phase === 'sheriffVote' && s.config.sheriffMode === 'full') {
        if ((s.sheriffCandidates ?? []).includes(me.id)) return { state: s0, error: '警上/退水玩家不能投警長票。' }
        const allowed = s.sheriffPkCandidates?.length ? s.sheriffPkCandidates : sheriffCandidatesAlive(s)
        if (intent.target !== 'skip' && !allowed.includes(intent.target)) return { state: s0, error: '只能投給警上候選人。' }
      }
      if (s.phase === 'vote' && s.votePkCandidates?.length && intent.target !== 'skip' && !s.votePkCandidates.includes(intent.target)) {
        return { state: s0, error: 'PK 只能投給平票玩家。' }
      }
      if (intent.target !== 'skip') {
        const target = seatById(s, intent.target)
        if (!target?.alive) return { state: s0, error: '該玩家無法被投票。' }
      }
      const puppetVote = s.phase === 'vote' ? s.roleData?.[me.id]?.puppetVote as string | undefined : undefined
      s.votes[me.id] = puppetVote && seatById(s, puppetVote)?.alive ? puppetVote : intent.target
      me.voteFor = s.votes[me.id]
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
      if (target.role === 'joker' && houseRole(s, 'joker')) { setWin(s, 'joker', '小丑被開槍帶走（家規），小丑獲勝！'); return { state: s } }
      if (checkWin(s)) return { state: s }
      if (s.shotQueue.length) return { state: beginShot(s, s.shotFrom ?? 'day') }
      return { state: afterShots(s) }
    }
    case 'duel': {
      if (s.phase !== 'discussion') return { state: s0, error: '只能白天討論時決鬥。' }
      if (me.role !== 'knight' || !me.alive) return { state: s0, error: '你不是騎士。' }
      if ((s.knightUsedBy ?? []).includes(me.id)) return { state: s0, error: '決鬥已經使用過了。' }
      if (s.elderSealed) return { state: s0, error: '長老死亡封印了好人技能，騎士無法決鬥。' }
      const target = seatById(s, intent.target)
      if (!target?.alive || target.id === me.id) return { state: s0, error: '請選擇其他存活玩家。' }
      s.knightUsed = true
      ;(s.knightUsedBy ??= []).push(me.id)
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
      const badge = maybeBadge(s, targetIsWolf && !houseRole(s, 'knight') ? 'night' : 'discussion')
      if (badge) return { state: badge }
      if (s.shotQueue.length) return { state: beginShot(s, 'duel') }
      if (targetIsWolf && !houseRole(s, 'knight')) {
        pushCast(s, '騎士決鬥成功，直接進入夜晚。')
        return { state: startNight(s) }
      }
      s.deadline = Date.now() + s.config.discussSeconds * 1000
      return { state: s }
    }
    case 'explode': {
      if (!['discussion', 'vote', 'sheriffVote', 'sheriffCandidacy', 'sheriffWithdraw'].includes(s.phase)) {
        return { state: s0, error: '只能白天階段自爆。' }
      }
      if (!me.alive || !isWolfRole(me.role)) return { state: s0, error: '你不是狼人。' }
      const isWhite = me.role === 'whiteWolfKing'
      if (!isWhite) {
        if (!s.config.wolfExplode || houseRole(s, 'wolf')) return { state: s0, error: '本局普通狼不能自爆。' }
        if (me.role === 'wolfBeauty' && !houseRole(s, 'wolfBeauty')) return { state: s0, error: '狼美人不能自爆。' }
        if (me.role === 'codex60' && !houseRole(s, 'codex60')) return { state: s0, error: '機械狼不能自爆。' }
        if (me.role === 'codex57' && specActive(s, me.role)) rd(s, me.id).pendingSeal = true
        if (wolfIsolated(s, me)) return { state: s0, error: '你尚未與狼隊會合，不能自爆。' }
      } else {
        if ((s.explodeUsedBy ?? []).includes(me.id)) return { state: s0, error: '自爆已經使用過了。' }
        if (!houseRole(s, 'whiteWolfKing') && s.phase !== 'discussion') return { state: s0, error: '主流白狼王只能在發言階段自爆。' }
      }
      const target = intent.target ? seatById(s, intent.target) : undefined
      if (isWhite && (!target?.alive || target.id === me.id)) return { state: s0, error: '請選擇其他存活玩家。' }
      if (isWhite) { s.explodeUsed = true; (s.explodeUsedBy ??= []).push(me.id) }
      s.lastExecuted = null
      const inSheriff = ['sheriffVote', 'sheriffCandidacy', 'sheriffWithdraw'].includes(s.phase)
      if (inSheriff && s.config.sheriffMode === 'full') {
        s.sheriffExplodeCount = (s.sheriffExplodeCount ?? 0) + 1
        if (s.sheriffExplodeCount >= 2) { s.sheriffLost = true; s.sheriffElected = true; s.sheriffResume = false; pushCast(s, '雙爆吞警徽：本局沒有警長。') }
        else s.sheriffResume = true
      }
      pushCast(s, isWhite ? `白狼王 ${me.name} 自爆，帶走了 ${target!.name}。今天直接進入夜晚。` : `${me.name} 翻牌自爆，今天直接進入夜晚。`)
      applyDeaths(s, [...(isWhite && target ? [{ id: target.id, reason: 'explode' as const }] : []), { id: me.id, reason: 'explode' as const }])
      if (checkWin(s)) return { state: s }
      const badge = maybeBadge(s, 'night'); if (badge) return { state: badge }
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
      const swapId = (id?: string | null) => {
        if (!id || step.key === 'codex16') return id
        for (const [a, b] of n.swaps ?? []) { if (id === a) return b; if (id === b) return a }
        return id
      }
      const t = intent.target ? seatById(s, swapId(intent.target)!) : undefined
      const t2 = intent.target2 ? seatById(s, swapId(intent.target2)!) : undefined
      if (intent.target && step.key !== 'wolves') (n.actions ??= []).push({ actor: me.id, target: swapId(intent.target)!, kind: step.key })
      if (((n.blocked ?? []).includes(me.id) || (n.sealGood && ROLES[me.role!]?.team === 'good') || s.roleData?.[me.id]?.skillStripped) && step.key !== 'quiet' && !intent.skip) {
        note(me, '你的技能今晚被封鎖，無法發動。')
        markActed(s, me.id, step.key)
        if (allActed(s) && s.config.autoAdvance) return { state: advance(s) }
        return { state: s }
      }
      if (s.elderSealed && ROLES[me.role!]?.team === 'good' && step.key !== 'quiet') {
        note(me, '長老死亡封印了好人技能，你今晚無法發動。')
        markActed(s, me.id, step.key)
        if (allActed(s) && s.config.autoAdvance) return { state: advance(s) }
        return { state: s }
      }
      if (step.role && !['wolves'].includes(step.key) && me.role !== step.role) {
        return { state: s0, error: '現在不是你的行動回合。' }
      }

      switch (step.key) {
        case 'guard': {
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          const myLast = s.guardLastBy?.[me.id] ?? (s.seats.filter((p) => p.role === 'guard').length <= 1 ? s.guardLast : null)
          if (myLast === t.id && !houseRole(s, 'guard')) return { state: s0, error: '不能連續兩晚守護同一人。' }
          n.guardTarget = t.id
          ;(n.guardTargets ??= {})[me.id] = t.id
          break
        }
        case 'wolves': {
          if (!wolfCanKnife(s, me)) return { state: s0, error: '你今晚不能參與狼刀。' }
          if (intent.skip) {
            if (!s.config.wolfSelfKill && houseRole(s, 'wolf')) return { state: s0, error: '本局不能明確空刀。' }
            n.wolfPicks[me.id] = 'skip'
            break
          }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (isWolfRole(t.role) && !(s.config.wolfSelfKill && !houseRole(s, 'wolf'))) return { state: s0, error: '本局不能自刀。' }
          if (me.role === 'wolfBeauty' && !houseRole(s, 'wolfBeauty') && t.id === me.id) return { state: s0, error: '狼美人不能自刀。' }
          n.wolfPicks[me.id] = t.id
          break
        }
        case 'seer': {
          if (me.role !== 'seer') return { state: s0, error: '你不是預言家。' }
          if (!t?.alive || t.id === me.id) return { state: s0, error: '請選擇其他存活玩家。' }
          n.seerTarget = t.id
          let wolf = seerShowsWolf(s, t)
          if (s.roleData?.[t.id]?.illusion === s.day) wolf = !wolf
          note(me, `查驗結果：${t.name} 是${wolf ? '狼人' : '好人'}。`)
          if (t.role === 'codex59' && !houseRole(s, 'codex59') && !(s.evilReflectUsed ?? []).includes(t.id + ':seer')) {
            (s.evilReflectUsed ??= []).push(t.id + ':seer')
            n.extraDeaths.push(me.id)
            note(me, '你查驗到惡靈騎士，遭到反傷。')
          }
          if (t.role === 'fox' && !houseRole(s, 'fox')) {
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
            if (n.wolfTarget === me.id && !(variantId(s, 'witch') === 'house' || (variantId(s, 'witch') === 'first-night' && s.day === 1))) return { state: s0, error: '本局女巫不能自救。' }
            if (n.wolfTarget === n.poison || (n.poisons ?? []).includes(n.wolfTarget)) return { state: s0, error: '不能同時救人與毒人。' }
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
            if (t.role === 'codex59' && !houseRole(s, 'codex59') && !(s.evilReflectUsed ?? []).includes(t.id + ':poison')) {
              (s.evilReflectUsed ??= []).push(t.id + ':poison')
              n.extraDeaths.push(me.id)
              note(me, '你毒到惡靈騎士，遭到反傷。')
            }
            if (!n.poison) n.poison = t.id
            ;(n.poisons ??= []).push(t.id)
            note(me, `你使用毒藥毒了 ${t.name}。`)
          }
          s.potions[me.id] = potions
          break
        }
        case 'raven': {
          if (me.role !== 'raven') return { state: s0, error: '你不是烏鴉。' }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (s.ravenLast === t.id && !houseRole(s, 'raven')) return { state: s0, error: '不能連續兩晚詛咒同一人。' }
          n.raven = t.id
          note(me, `你在 ${t.name} 頭上留下了記號。`)
          break
        }
        case 'cupid': {
          if (me.role !== 'cupid') return { state: s0, error: '你不是邱比特。' }
          if (!t?.alive || !t2?.alive) return { state: s0, error: '請選擇兩位存活玩家。' }
          if (t.id === t2.id) return { state: s0, error: '請選擇兩位不同的玩家。' }
          if (t.loverId || t2.loverId) return { state: s0, error: '其中一位已經有戀人了。' }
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
          if (t.charmed) return { state: s0, error: '不能連續兩晚魅惑同一人。' }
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
          note(me, houseRole(s, 'gravekeeper') ? `查驗結果：昨天被放逐的 ${target.name} 是「${ROLES[target.role!].name}」。` : `查驗結果：昨天被放逐的 ${target.name} 是${isWolfRole(target.role) ? '狼人' : '好人'}。`)
          break
        }
        default: {
          if (specActive(s, me.role) && step.key === me.role) {
            const err = handleSpecNight(s, me, intent)
            if (err) return { state: s0, error: err }
            break
          }
          const mechanic = roleMechanic(me.role)
          if (mechanic === 'none') return { state: s0, error: '這個角色沒有夜間行動。' }
          if (intent.skip) {
            note(me, '你選擇略過今晚的角色技能。')
            break
          }
          const limited = s.config.genericMechanicMode === 'limited'
          const uses = (s.genericUses ??= {})
          const onceMechanics = ['attack', 'copy', 'convert', 'link', 'revive']
          // 代表角色主流專屬機制
          if (me.role === 'codex16' && !houseRole(s, 'codex16')) {
            if (!t?.alive || !t2?.alive || t.id === t2.id) return { state: s0, error: '請選擇兩位不同的存活玩家交換。' }
            if ((s.swappedIds ?? []).some((id) => id === t.id || id === t2.id)) return { state: s0, error: '每人整局只能被交換一次。' }
            ;(n.swaps ??= []).push([t.id, t2.id])
            ;(s.swappedIds ??= []).push(t.id, t2.id)
            note(me, `你交換了 ${t.name} 與 ${t2.name} 今晚的號碼。`)
            break
          }
          if (me.role === 'codex12' && !houseRole(s, 'codex12')) {
            if (!t?.alive || t.id === me.id) return { state: s0, error: '請選擇其他存活玩家攝夢。' }
            n.dreamTarget = t.id
            note(me, `你攝夢了 ${t.name}。`)
            break
          }
          if (me.role === 'codex18' && !houseRole(s, 'codex18')) {
            if (s.day < 2) return { state: s0, error: '獵魔人第二晚起才能狩獵。' }
            if (!t?.alive || t.id === me.id) return { state: s0, error: '請選擇其他存活玩家狩獵。' }
            if (isWolfRole(t.role)) n.roleKills.push(t.id)
            else n.extraDeaths.push(me.id)
            note(me, `你狩獵了 ${t.name}。`)
            break
          }
          if (me.role === 'codex60' && !houseRole(s, 'codex60')) {
            const learned = s.mechLearned?.[me.id]
            if (!learned) {
              if (!t?.alive || t.id === me.id || !t.role) return { state: s0, error: '請選擇一名玩家學習技能。' }
              ;(s.mechLearned ??= {})[me.id] = t.role
              note(me, `你學習了 ${t.name} 的技能：${ROLES[t.role].name}。下一晚起可使用。`)
              break
            }
            if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
            if (learned === 'seer' || learned === 'codex58') {
              note(me, `查驗結果：${t.name} 是「${ROLES[t.role!].name}」。`)
            } else if (learned === 'witch') {
              if ((s.mechPoisonUsed ?? []).includes(me.id)) return { state: s0, error: '學習的毒藥已使用。' }
              ;(s.mechPoisonUsed ??= []).push(me.id); n.roleKills.push(t.id); note(me, `你對 ${t.name} 使用了學習的毒藥。`)
            } else if (learned === 'guard') {
              if (s.genericLast?.[me.id] === t.id) return { state: s0, error: '不能連續兩晚守護同一人。' }
              ;(s.genericLast ??= {})[me.id] = t.id; n.protectedTargets.push(t.id); note(me, `你守護了 ${t.name}。`)
            } else if (learned === 'wolf' || learned === 'wolfKing') {
              if ((s.mechKnifeUsed ?? []).includes(me.id)) return { state: s0, error: '覺醒刀已使用。' }
              ;(s.mechKnifeUsed ??= []).push(me.id); n.roleKills.push(t.id); note(me, `你對 ${t.name} 使用了覺醒刀。`)
            } else {
              const lm = roleMechanic(learned)
              if (lm === 'investigate') note(me, `查驗結果：${t.name} 是${seerShowsWolf(s, t) ? '狼人' : '好人'}。`)
              else if (lm === 'protect') { n.protectedTargets.push(t.id); note(me, `你守護了 ${t.name}。`) }
              else if (lm === 'attack') { n.roleKills.push(t.id); note(me, `你對 ${t.name} 發動了學習的攻擊。`) }
              else if (lm === 'silence') { (n.silenceOnly ??= []).push(t.id); note(me, `你封鎖了 ${t.name}。`) }
              else if (lm === 'voteBonus') { n.voteBonusTargets.push(t.id); note(me, `你標記了 ${t.name}。`) }
              else if (lm === 'revive') { if (!t.alive) { t.alive = true; t.canVote = true; pushCast(s, `${t.name} 復活了。`) } note(me, `你復活了 ${t.name}。`) }
              else if (lm === 'copy' || lm === 'convert') { n.roleChanges.push({ actorId: me.id, targetId: t.id, mechanic: lm }); note(me, `你對 ${t.name} 發動了學習的技能。`) }
              else note(me, `你學習的「${ROLES[learned].name}」技能今晚已確認（被動/白天技能）。`)
            }
            break
          }
          if (limited && onceMechanics.includes(mechanic) && (uses[me.id] ?? 0) >= 1) {
            return { state: s0, error: '限次版此技能整局只能使用一次。' }
          }
          if (mechanic === 'revive') {
            if (!t || t.alive) return { state: s0, error: '請選擇一名已死亡的玩家。' }
            t.alive = true; t.canVote = true; t.silenced = false; t.voteBlocked = false
            t.deathReason = null; t.deathDay = null
            if (limited) uses[me.id] = (uses[me.id] ?? 0) + 1
            note(me, `你復活了 ${t.name}。`)
            pushCast(s, `${t.name} 復活了。`)
            break
          }
          if (!t?.alive) return { state: s0, error: '請選擇存活的玩家。' }
          if (['investigate', 'attack', 'silence', 'copy', 'convert'].includes(mechanic) && t.id === me.id) {
            return { state: s0, error: '請選擇其他玩家。' }
          }
          if (limited && ['protect', 'voteBonus', 'silence'].includes(mechanic) && s.genericLast?.[me.id] === t.id) {
            return { state: s0, error: '限次版不能連續兩晚選同一人。' }
          }
          if (mechanic === 'investigate') {
            if (limited && !(me.role === 'codex58' && !houseRole(s, 'codex58'))) {
              const wolf = isWolfRole(t.role) && t.role !== 'hiddenWolf'
              note(me, `查驗結果：${t.name} 是${wolf ? '狼人' : ROLES[t.role!].team === 'third' ? '第三方' : '好人'}。`)
            } else {
              note(me, `查驗結果：${t.name} 是「${ROLES[t.role!].name}」（${ROLES[t.role!].team === 'wolf' ? '狼人' : ROLES[t.role!].team === 'third' ? '第三方' : '好人'}）。`)
            }
          } else if (mechanic === 'protect') {
            n.protectedTargets.push(t.id)
            note(me, `你守護了 ${t.name}，使其免受今晚的攻擊。`)
          } else if (mechanic === 'attack') {
            if (isWolfRole(me.role) && isWolfRole(t.role)) return { state: s0, error: '不能攻擊狼隊友。' }
            n.roleKills.push(t.id)
            note(me, `你對 ${t.name} 發動了攻擊。`)
          } else if (mechanic === 'voteBonus') {
            n.voteBonusTargets.push(t.id)
            note(me, `你標記了 ${t.name}，其下一次投票將額外計一票。`)
          } else if (mechanic === 'silence') {
            n.silencedTargets.push(t.id)
            note(me, limited ? `你封鎖了 ${t.name}，使其明天不能發言（仍可投票）。` : `你封鎖了 ${t.name}，使其明天不能發言或投票。`)
          } else if (mechanic === 'copy' || mechanic === 'convert') {
            n.roleChanges.push({ actorId: me.id, targetId: t.id, mechanic })
            note(me, mechanic === 'copy' ? `你將在今晚複製 ${t.name} 的角色。` : `你將在今晚把 ${t.name} 轉化到自己的陣營。`)
          } else if (mechanic === 'link') {
            if (!t2?.alive || t.id === t2.id) return { state: s0, error: '請選擇兩位不同的存活玩家。' }
            if (t.loverId || t2.loverId) return { state: s0, error: '其中一位已經有戀人了。' }
            t.loverId = t2.id; t2.loverId = t.id
            note(t, `你是情侶，戀人是 ${t2.name}。`)
            note(t2, `你是情侶，戀人是 ${t.name}。`)
          } else {
            return { state: s0, error: '目前無法執行這個角色技能。' }
          }
          if (limited) {
            if (onceMechanics.includes(mechanic)) uses[me.id] = (uses[me.id] ?? 0) + 1
            ;(s.genericLast ??= {})[me.id] = t.id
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
  const voters = s.seats.filter((p) => p.alive && p.canVote && !p.voteBlocked && !(s.phase === 'sheriffVote' && s.config.sheriffMode === 'full' && (s.sheriffCandidates ?? []).includes(p.id)))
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
        guardLast: me.role === 'guard' ? (s.guardLastBy?.[me.id] ?? (s.seats.filter((p) => p.role === 'guard').length <= 1 ? s.guardLast : null)) : null,
        canDuel: s.phase === 'discussion' && me.alive && me.role === 'knight' && !(s.knightUsedBy ?? []).includes(me.id),
        canExplode:
          ['discussion', 'vote', 'sheriffVote', 'sheriffCandidacy', 'sheriffWithdraw'].includes(s.phase) &&
          me.alive && isWolfRole(me.role) &&
          (me.role === 'whiteWolfKing'
            ? !(s.explodeUsedBy ?? []).includes(me.id) && (houseRole(s, 'whiteWolfKing') || s.phase === 'discussion')
            : s.config.wolfExplode && !houseRole(s, 'wolf') && !(me.role === 'wolfBeauty' && !houseRole(s, 'wolfBeauty')) && !(me.role === 'codex60' && !houseRole(s, 'codex60')) && !wolfIsolated(s, me)),
        canBadge: s.phase === 'badgeTransfer' && s.pendingBadgeFrom === me.id,
        sheriffCandidate: (s.sheriffCandidates ?? []).includes(me.id),
        sheriffSpeaker: s.phase === 'sheriffWithdraw' && s.sheriffSpeechOrder?.[s.sheriffSpeechIndex ?? 0] === me.id,
      }
    : null

  const chat = s.chat.filter(
    (c) => c.channel === 'day' || (c.channel === 'dead' && !!me && (!me.alive || reveal)),
  )
  const wolfChat = isWolf || reveal ? s.chat.filter((c) => c.channel === 'wolf') : []

  const witchVictim =
    me?.role === 'witch' && step?.key === 'witch' && night?.wolfTarget && s.potions[me.id]?.heal
      ? nameOf(s, night.wolfTarget)
      : null

  const wolfPicks =
    isWolf && me && !wolfIsolated(s, me) && step?.key === 'wolves' && night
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
    wolfMates: isWolf && me && (!wolfIsolated(s, me) || me.role === 'codex108')
      ? s.seats.filter((p) => p.role && isWolfRole(p.role) && p.id !== me.id && !wolfIsolated(s, p)).map((p) => ({ id: p.id, name: p.name, alive: p.alive }))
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
    sheriffCandidates: s.sheriffCandidates ?? [],
    sheriffSpeechOrder: s.sheriffSpeechOrder ?? [],
    sheriffCurrentSpeaker: s.phase === 'sheriffWithdraw' && (s.sheriffSpeechIndex ?? 0) < (s.sheriffSpeechOrder?.length ?? 0) ? s.sheriffSpeechOrder![s.sheriffSpeechIndex ?? 0] : null,
    sheriffWithdrawn: s.sheriffWithdrawn ?? [],
    votePkCandidates: s.votePkCandidates ?? [],
    sheriffPkCandidates: s.sheriffPkCandidates ?? [],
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
    case 'sheriffCandidacy':
      return '警長競選・上警'
    case 'sheriffWithdraw':
      return '警長競選・退水'
    case 'badgeTransfer':
      return '警徽移交'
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
