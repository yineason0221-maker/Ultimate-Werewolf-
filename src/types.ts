export type Team = 'good' | 'wolf' | 'third'

export type RoleId =
  | 'villager'
  | 'seer'
  | 'witch'
  | 'hunter'
  | 'guard'
  | 'idiot'
  | 'knight'
  | 'elder'
  | 'raven'
  | 'bearTamer'
  | 'gravekeeper'
  | 'wolf'
  | 'wolfKing'
  | 'whiteWolfKing'
  | 'hiddenWolf'
  | 'wolfBeauty'
  | 'cupid'
  | 'joker'
  | 'fox'
  | `codex${number}`

export type Phase =
  | 'lobby'
  | 'reveal'
  | 'night'
  | 'dawn'
  | 'sheriffVote'
  | 'discussion'
  | 'vote'
  | 'voteResult'
  | 'shot'
  | 'gameOver'

export type DeathReason =
  | 'wolf'
  | 'poison'
  | 'vote'
  | 'duel'
  | 'shot'
  | 'lover'
  | 'seer'
  | 'explode'
  | 'charm'
  | 'roleSkill'

export interface GameConfig {
  roleCounts: Partial<Record<RoleId, number>>
  revealSeconds: number
  stepSeconds: number
  dawnSeconds: number
  discussSeconds: number
  voteSeconds: number
  shotSeconds: number
  sheriff: boolean
  witchSelfSave: boolean
  autoAdvance: boolean
  revealDeathRole: boolean
  /** 規則版本 id（classic / beginner / tw-family / advanced / third / custom） */
  ruleSetId: string
  /** 夜晚點名順序；場上沒有該角色時會自動跳過 */
  nightOrder: string[]
  /** 經典規則：守衛與解藥同時落在同一人身上時該人仍死亡 */
  sameGuardHealKills: boolean
}

export interface LogEntry {
  id: string
  text: string
  at: number
}

export interface Seat {
  id: string
  token: string
  name: string
  role: RoleId | null
  alive: boolean
  connected: boolean
  isAdmin: boolean
  sheriff: boolean
  revealedIdiot: boolean
  canVote: boolean
  extraLives: number
  loverId: string | null
  charmed: boolean
  silenced: boolean
  deathReason: DeathReason | null
  deathDay: number | null
  privateLog: LogEntry[]
  voteFor: string | null
  actionDone: string[]
}

export interface NightState {
  steps: { key: string; label: string; role?: RoleId; team?: Team }[]
  index: number
  wolfPicks: Record<string, string>
  wolfTarget: string | null
  guardTarget: string | null
  seerTarget: string | null
  heal: boolean
  poison: string | null
  raven: string | null
  charm: string | null
  cupidA: string | null
  cupidB: string | null
  graveTarget: string | null
  extraDeaths: string[]
  protectedTargets: string[]
  voteBonusTargets: string[]
  silencedTargets: string[]
  roleKills: string[]
  roleChanges: { actorId: string; targetId: string; mechanic: 'copy' | 'convert' }[]
  acted: Record<string, string[]>
}

export interface Broadcast {
  id: string
  text: string
  at: number
  kind: 'system' | 'judge'
}

export interface ChatMsg {
  id: string
  from: string
  name: string
  text: string
  at: number
  channel: 'day' | 'wolf' | 'dead'
}

export interface VoteSummary {
  label: string
  counts: { id: string; name: string; votes: number }[]
  executed: string | null
  tie: boolean
}

export interface GameState {
  code: string
  createdAt: number
  phase: Phase
  day: number
  deadline: number
  config: GameConfig
  seats: Seat[]
  night: NightState | null
  guardLast: string | null
  potions: Record<string, { heal: boolean; poison: boolean }>
  votes: Record<string, string>
  broadcasts: Broadcast[]
  chat: ChatMsg[]
  logs: string[]
  shotQueue: string[]
  winner: 'good' | 'wolf' | 'third' | 'joker' | 'lovers' | null
  winnerText: string
  voteSummary: VoteSummary | null
  sheriffElected: boolean
  lastNightDeaths: string[]
  lastExecuted: string | null
  knightUsed: boolean
  explodeUsed: boolean
  revealAll: boolean
  /** 開槍階段結束後要回到哪個流程：天亮（夜間死亡）、夜晚（白天放逐／自爆）或繼續討論（騎士決鬥）。 */
  shotFrom: 'dawn' | 'day' | 'duel' | null
}

export interface PlayerView {
  id: string
  name: string
  alive: boolean
  connected: boolean
  isAdmin: boolean
  sheriff: boolean
  revealedIdiot: boolean
  canVote: boolean
  role?: RoleId | null
  deathReason?: DeathReason | null
  deathDay?: number | null
}

export interface MeView {
  id: string
  name: string
  role: RoleId | null
  team: Team | null
  alive: boolean
  isAdmin: boolean
  sheriff: boolean
  canVote: boolean
  privateLog: LogEntry[]
  lover: { id: string; name: string } | null
  potions: { heal: boolean; poison: boolean } | null
  actedThisStep: boolean
  guardLast: string | null
  canDuel: boolean
  canExplode: boolean
}

export interface ClientState {
  code: string
  phase: Phase
  day: number
  deadline: number
  serverNow: number
  config: GameConfig
  players: PlayerView[]
  you: MeView | null
  step: { key: string; label: string; index: number; total: number } | null
  wolfMates: { id: string; name: string; alive: boolean }[]
  wolfPicks: { voter: string; voterName: string; target: string; targetName: string }[]
  wolfChat: ChatMsg[]
  chat: ChatMsg[]
  votesCast: string[]
  myVote: string | null
  voteSummary: VoteSummary | null
  witchVictim: string | null
  deathsTonight: string[]
  broadcasts: Broadcast[]
  pendingShotForMe: boolean
  pendingShooter: string | null
  winner: GameState['winner']
  winnerText: string
  seatOrder: string[]
}

export type Intent =
  | { t: 'night'; target?: string | null; target2?: string | null; heal?: boolean; skip?: boolean }
  | { t: 'vote'; target: string }
  | { t: 'chat'; text: string }
  | { t: 'shoot'; target: string }
  | { t: 'duel'; target: string }
  | { t: 'explode'; target: string }
  | { t: 'start' }
  | { t: 'next' }
  | { t: 'broadcast'; text: string }
  | { t: 'kick'; target: string }
  | { t: 'config'; config: Partial<GameConfig> }
  | { t: 'restart' }

export type NetMsg =
  | { t: 'join'; name: string; token?: string | null }
  | { t: 'welcome'; playerId: string; token: string; view: ClientState }
  | { t: 'reject'; reason: string }
  | { t: 'view'; view: ClientState }
  | { t: 'intent'; intent: Intent }
  | { t: 'error'; message: string }
  | { t: 'ping' }
