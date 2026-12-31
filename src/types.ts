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
  | 'sheriffCandidacy'
  | 'sheriffWithdraw'
  | 'badgeTransfer'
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
  winCondition: 'edge' | 'city'
  sheriffMode: 'full' | 'simple' | 'off'
  wolfExplode: boolean
  wolfSelfKill: boolean
  deathSkillSeal: boolean
  tieVote: 'pk' | 'none'
  thirdPartyWin: 'mainstream' | 'house'
  genericMechanicMode: 'limited' | 'house'
  roleVariants: Partial<Record<RoleId, string>>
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
  voteBlocked?: boolean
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
  /** 多位守衛各自的守護目標（守衛 id -> 目標 id） */
  guardTargets?: Record<string, string>
  seerTarget: string | null
  heal: boolean
  poison: string | null
  /** 多位女巫各自的毒藥目標 */
  poisons?: string[]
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
  swaps?: [string, string][]
  dreamTarget?: string | null
  /** 專屬技能：今晚被封鎖技能的玩家 */
  blocked?: string[]
  silenceOnly?: string[]
  voteBlockOnly?: string[]
  /** 今晚行動紀錄（追蹤/觀察/哨兵用） */
  actions?: { actor: string; target: string; kind: string }[]
  /** 占卜師限制狼刀範圍 */
  wolfWhitelist?: string[]
  /** 血月封印好人技能 */
  sealGood?: boolean
  /** 末日嚎狼無視守護解藥 */
  doomHowl?: boolean
  extraVoteWeights?: Record<string, number>
  protectedAll?: string[]
  substitutes?: { target: string; sub: string }[]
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
  /** 每位守衛上一晚的守護目標（守衛 id -> 目標 id） */
  guardLastBy?: Record<string, string>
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
  knightUsedBy?: string[]
  explodeUsedBy?: string[]
  ravenLast?: string | null
  revealAll: boolean
  /** 開槍階段結束後要回到哪個流程：天亮（夜間死亡）、夜晚（白天放逐／自爆）或繼續討論（騎士決鬥）。 */
  shotFrom: 'dawn' | 'day' | 'duel' | null
  genericUses?: Record<string, number>
  genericLast?: Record<string, string>
  swappedIds?: string[]
  dreamLast?: string | null
  mechLearned?: Record<string, RoleId>
  mechPoisonUsed?: string[]
  mechKnifeUsed?: string[]
  evilReflectUsed?: string[]
  elderSealed?: boolean
  sheriffCandidates?: string[]
  sheriffWithdrawn?: string[]
  sheriffDecisions?: Record<string, boolean>
  sheriffPkCandidates?: string[]
  sheriffPkRound?: number
  sheriffExplodeCount?: number
  sheriffResume?: boolean
  sheriffLost?: boolean
  pendingBadgeFrom?: string | null
  badgeReturn?: 'dawn' | 'discussion' | 'night' | 'afterVote' | 'afterShots' | null
  votePkCandidates?: string[]
  votePkRound?: number
  /** 專屬角色狀態（標記/榜樣/學習/次數等），key=playerId */
  roleData?: Record<string, Record<string, unknown>>
  /** 延遲死亡（死神標記等） */
  delayedDeaths?: { id: string; day: number; actor: string }[]
  /** 昨日投票紀錄（識謊者/監察官用） */
  lastVotes?: Record<string, string>
  /** 法官/時空旅者額外投票輪 */
  extraVoteRound?: boolean
  /** 警長候選人發言順序 */
  sheriffSpeechOrder?: string[]
  sheriffSpeechIndex?: number
  /** 血月最後一狼延後結算 */
  bloodMoonFinal?: string | null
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
  canBadge?: boolean
  sheriffCandidate?: boolean
  sheriffSpeaker?: boolean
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
  sheriffCandidates: string[]
  sheriffSpeechOrder?: string[]
  sheriffCurrentSpeaker?: string | null
  sheriffWithdrawn: string[]
  votePkCandidates: string[]
  sheriffPkCandidates: string[]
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
  | { t: 'explode'; target?: string }
  | { t: 'sheriffRun'; run: boolean }
  | { t: 'sheriffWithdraw'; withdraw: boolean }
  | { t: 'badge'; target: string | null }
  | { t: 'sheriffSpeechDone' }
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
