import type { GameConfig, RoleId, Team } from '../types.ts'
import { ROLE_LIST } from './roles.ts'

export type NightStepKey = string

export interface NightStepDef {
  key: NightStepKey
  label: string
  cast: string
  role?: RoleId
  team?: Team
  firstNightOnly?: boolean
}

const CORE_NIGHT_STEP_DEFS: NightStepDef[] = [
  {
    key: 'cupid',
    label: '邱比特（連結情侶）',
    cast: '邱比特請睜眼，選擇兩位玩家成為情侶。',
    role: 'cupid',
    firstNightOnly: true,
  },
  {
    key: 'guard',
    label: '守衛（守護）',
    cast: '守衛請睜眼，選擇今晚要守護的人。',
    role: 'guard',
  },
  {
    key: 'wolves',
    label: '狼人（狩獵）',
    cast: '狼人請睜眼，選擇今晚的獵物。',
    team: 'wolf',
  },
  {
    key: 'wolfBeauty',
    label: '狼美人（魅惑）',
    cast: '狼美人請睜眼，選擇今晚要魅惑的人。',
    role: 'wolfBeauty',
  },
  {
    key: 'witch',
    label: '女巫（解藥與毒藥）',
    cast: '女巫請睜眼，今晚可以救人，也可以毒人。',
    role: 'witch',
  },
  {
    key: 'seer',
    label: '預言家（查驗）',
    cast: '預言家請睜眼，選擇要查驗的玩家。',
    role: 'seer',
  },
  {
    key: 'raven',
    label: '烏鴉（標記）',
    cast: '烏鴉請睜眼，選擇要標記的人。',
    role: 'raven',
  },
  {
    key: 'gravekeeper',
    label: '守墓人（查驗）',
    cast: '守墓人請睜眼，查驗昨天被放逐的人。',
    role: 'gravekeeper',
  },
]

const CORE_STEP_ROLES = new Set(CORE_NIGHT_STEP_DEFS.flatMap((step) => (step.role ? [step.role] : [])))
const mechanicLabel: Record<NonNullable<(typeof ROLE_LIST)[number]['mechanic']>, string> = {
  none: '基礎能力',
  investigate: '查驗',
  protect: '守護',
  attack: '攻擊',
  voteBonus: '額外票數',
  silence: '禁言／禁票',
  copy: '複製',
  convert: '轉化',
  link: '連結',
  revive: '復活',
}

const GENERIC_NIGHT_STEPS: NightStepDef[] = ROLE_LIST.filter(
  (role) => role.id.startsWith('codex') && role.night && !CORE_STEP_ROLES.has(role.id),
).map((role) => ({
  key: role.id,
  label: `${role.name}（${mechanicLabel[role.mechanic ?? 'none']}）`,
  cast: `${role.name}請睜眼，發動夜間技能。`,
  role: role.id,
  team: role.team,
}))

/** Common order: third parties, helpful roles, then wolves; Cupid leads night one. */
export const NIGHT_STEP_DEFS: NightStepDef[] = [...CORE_NIGHT_STEP_DEFS, ...GENERIC_NIGHT_STEPS]
const NIGHT_STEP_BY_KEY_INTERNAL: Record<string, NightStepDef> = Object.fromEntries(
  NIGHT_STEP_DEFS.map((d) => [d.key, d]),
)
export const NIGHT_STEP_BY_KEY: Record<NightStepKey, NightStepDef> = NIGHT_STEP_BY_KEY_INTERNAL

const genericByTeam = (team: Team) =>
  GENERIC_NIGHT_STEPS.filter((step) => step.team === team).map((step) => step.key)

function completeNightOrder(base: NightStepKey[]): NightStepKey[] {
  const order = [...base]
  const thirdIndex = order.includes('cupid') ? order.indexOf('cupid') + 1 : 0
  order.splice(thirdIndex, 0, ...genericByTeam('third'))

  const wolvesIndex = order.indexOf('wolves')
  order.splice(wolvesIndex < 0 ? order.length : wolvesIndex, 0, ...genericByTeam('good'))

  const wolfBeautyIndex = order.indexOf('wolfBeauty')
  const wolfStepIndex = order.indexOf('wolves')
  const wolfIndex = wolfBeautyIndex >= 0 ? wolfBeautyIndex + 1 : wolfStepIndex + 1
  order.splice(wolfIndex < 0 ? order.length : wolfIndex, 0, ...genericByTeam('wolf'))
  return order
}

export const DEFAULT_NIGHT_ORDER: NightStepKey[] = completeNightOrder([
  'cupid',
  'guard',
  'wolves',
  'wolfBeauty',
  'witch',
  'seer',
  'raven',
  'gravekeeper',
])

export const ALL_PLAYABLE: RoleId[] = ROLE_LIST.map((r) => r.id)

const CLASSIC_ROLES: RoleId[] = [
  'villager',
  'seer',
  'witch',
  'hunter',
  'guard',
  'idiot',
  'wolf',
  'wolfKing',
]

const ADVANCED_ROLES: RoleId[] = [
  ...CLASSIC_ROLES,
  'knight',
  'elder',
  'raven',
  'bearTamer',
  'gravekeeper',
  'hiddenWolf',
  'whiteWolfKing',
]

export interface RuleSet {
  id: string
  name: string
  desc: string
  source: string
  nightOrder: NightStepKey[]
  roleCounts: Partial<Record<RoleId, number>>
  allowedRoles: RoleId[]
  witchSelfSave: boolean
  sameGuardHealKills: boolean
  sheriff: boolean
  winCondition?: GameConfig['winCondition']
  sheriffMode?: GameConfig['sheriffMode']
  wolfExplode?: boolean
  wolfSelfKill?: boolean
  deathSkillSeal?: boolean
  tieVote?: GameConfig['tieVote']
  thirdPartyWin?: GameConfig['thirdPartyWin']
  genericMechanicMode?: GameConfig['genericMechanicMode']
  roleVariants?: GameConfig['roleVariants']
}

export const RULE_SETS: RuleSet[] = [
  {
    id: 'classic',
    name: '經典線下班',
    desc: '最通用的面殺順序：守衛 → 狼人 → 女巫 → 預言家。同守同救視為藥性相沖而死亡。',
    source: '線下標準局／預女獵守',
    nightOrder: ['cupid', 'guard', 'wolves', 'wolfBeauty', 'witch', 'seer', 'raven', 'gravekeeper'],
    roleCounts: { wolf: 4, seer: 1, witch: 1, hunter: 1, guard: 1, villager: 4 },
    allowedRoles: CLASSIC_ROLES,
    witchSelfSave: false,
    sameGuardHealKills: true,
    sheriff: true,
  },
  {
    id: 'beginner',
    name: '新手預女獵',
    desc: '6～9 人入門局，沒有守衛。夜晚狼人 → 女巫 → 預言家。',
    source: '聚會新手桌',
    nightOrder: ['wolves', 'witch', 'seer'],
    roleCounts: { wolf: 2, seer: 1, witch: 1, hunter: 1, villager: 1 },
    allowedRoles: ['villager', 'seer', 'witch', 'hunter', 'wolf'],
    witchSelfSave: false,
    sameGuardHealKills: false,
    sheriff: false,
  },
  {
    id: 'tw-family',
    name: '台灣家規班',
    desc: '守衛 → 狼人 → 預言家 → 女巫。女巫較晚行動，查驗結果隔天再發言。',
    source: '台灣家庭局常見點名',
    nightOrder: ['cupid', 'guard', 'wolves', 'wolfBeauty', 'seer', 'witch', 'raven', 'gravekeeper'],
    roleCounts: { wolf: 3, seer: 1, witch: 1, hunter: 1, guard: 1, villager: 3 },
    allowedRoles: CLASSIC_ROLES,
    witchSelfSave: false,
    sameGuardHealKills: true,
    sheriff: true,
  },
  {
    id: 'advanced',
    name: '進階神職班',
    desc: '加入隱狼、白狼王、騎士、烏鴉等，夜晚仍採守→狼→巫→預。',
    source: '競技／進階面殺',
    nightOrder: ['cupid', 'guard', 'wolves', 'wolfBeauty', 'witch', 'seer', 'raven', 'gravekeeper'],
    roleCounts: {
      wolf: 2,
      wolfKing: 1,
      hiddenWolf: 1,
      seer: 1,
      witch: 1,
      hunter: 1,
      guard: 1,
      idiot: 1,
      villager: 3,
    },
    allowedRoles: ADVANCED_ROLES,
    witchSelfSave: false,
    sameGuardHealKills: true,
    sheriff: true,
  },
  {
    id: 'third',
    name: '第三方攪局',
    desc: '邱比特、小丑、妖狐、狼美人同場。首夜先叫邱比特，再走經典守狼巫預。',
    source: '趣味局',
    nightOrder: DEFAULT_NIGHT_ORDER,
    roleCounts: {
      wolf: 2,
      wolfKing: 1,
      seer: 1,
      witch: 1,
      hunter: 1,
      guard: 1,
      idiot: 1,
      cupid: 1,
      joker: 1,
      fox: 1,
      villager: 1,
    },
    allowedRoles: ALL_PLAYABLE,
    witchSelfSave: false,
    sameGuardHealKills: true,
    sheriff: true,
  },
  {
    id: 'custom',
    name: '自訂規則',
    desc: '全部已實裝角色皆可選，夜晚順序由房主自行排列。',
    source: '自訂',
    nightOrder: DEFAULT_NIGHT_ORDER,
    roleCounts: { wolf: 2, seer: 1, witch: 1, villager: 2 },
    allowedRoles: ALL_PLAYABLE,
    witchSelfSave: false,
    sameGuardHealKills: false,
    sheriff: true,
  },
]

export function ruleSetById(id: string | undefined | null): RuleSet {
  return RULE_SETS.find((r) => r.id === id) ?? RULE_SETS[0]
}

export function sanitizeNightOrder(raw: unknown): NightStepKey[] {
  const valid = new Set<string>(NIGHT_STEP_DEFS.map((d) => d.key))
  const seen = new Set<string>()
  const out: NightStepKey[] = []
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item !== 'string' || !valid.has(item) || seen.has(item)) continue
      seen.add(item)
      out.push(item as NightStepKey)
    }
  }
  for (const key of DEFAULT_NIGHT_ORDER) {
    if (!seen.has(key)) out.push(key)
  }
  return out.length ? out : [...DEFAULT_NIGHT_ORDER]
}

export function patchFromRuleSet(id: string): Partial<GameConfig> {
  const pack = ruleSetById(id)
  const mainstream = {
    winCondition: 'edge' as const, sheriffMode: 'full' as const, wolfExplode: true,
    wolfSelfKill: true, deathSkillSeal: true, tieVote: 'pk' as const,
    thirdPartyWin: 'mainstream' as const, genericMechanicMode: 'limited' as const,
    roleVariants: {} as GameConfig['roleVariants'],
  }
  const house = {
    winCondition: 'city' as const, sheriffMode: 'simple' as const, wolfExplode: false,
    wolfSelfKill: false, deathSkillSeal: false, tieVote: 'none' as const,
    thirdPartyWin: 'house' as const, genericMechanicMode: 'house' as const,
    roleVariants: {} as GameConfig['roleVariants'],
  }
  const base = pack.id === 'tw-family' || pack.id === 'custom' ? house : mainstream
  return {
    ...base,
    ruleSetId: pack.id,
    nightOrder: completeNightOrder(pack.nightOrder),
    roleCounts: { ...pack.roleCounts },
    witchSelfSave: pack.witchSelfSave,
    sameGuardHealKills: pack.sameGuardHealKills,
    sheriff: pack.sheriff,
    sheriffMode: pack.sheriff ? base.sheriffMode : 'off',
    winCondition: pack.id === 'beginner' ? 'city' : base.winCondition,
  }
}
