import { addSeat, advance, handleIntent, newLobby, startGame, viewFor } from '../src/game/engine'
import type { GameState, Intent } from '../src/types'
import { isWolfRole } from '../src/data/roles'

let s: GameState = newLobby('TEST1', 'Host')
for (const n of ['Seer', 'Witch', 'Hunter', 'WolfA', 'WolfB']) {
  const r = addSeat(s, n)
  if (r.error) throw new Error(r.error)
  s = r.state
}
s = { ...s, config: { ...s.config, roleCounts: { wolf: 2, seer: 1, witch: 1, hunter: 1, villager: 1 }, autoAdvance: true } }
const started = startGame(s)
if (started.error) throw new Error(started.error)
s = started.state

const roles = s.seats.map((p) => `${p.name}:${p.role}`)
console.log('ROLES', roles.join(' '))
if (new Set(s.seats.map((p) => p.role)).size < 3) throw new Error('roles not assigned')

// verify secrecy
const hostView = viewFor(s, s.seats[0].id)
if (hostView.players.some((p) => p.id !== s.seats[0].id && p.role)) throw new Error('role leak!')
const seerViewId = s.seats.find((p) => p.role === 'seer')!.id
const seerView = viewFor(s, seerViewId)
if (!seerView.you || seerView.you.role !== 'seer') throw new Error('seer self view missing')

const alive = () => s.seats.filter((p) => p.alive)
const pick = <T,>(arr: T[]) => arr[Math.floor(Math.random() * arr.length)]
const byRole = (role: string) => alive().find((p) => p.role === role)

let nights = 0
let loop = 0
while (s.phase !== 'gameOver' && loop++ < 400) {
  if (s.phase === 'night') {
    const step = s.night!.steps[s.night!.index]
    const acted = s.night!.acted[step.key] ?? []
    let actor = undefined as (typeof s.seats)[number] | undefined
    let intent: Intent | null = null
    if (step.key === 'wolves') {
      const w = alive().filter((p) => isWolfRole(p.role) && !acted.includes(p.id))[0]
      if (w) {
        actor = w
        const targets = alive().filter((p) => !isWolfRole(p.role))
        intent = { t: 'night', target: pick(targets).id }
      }
    } else if (step.key === 'seer') {
      const p = byRole('seer')
      if (p && !acted.includes(p.id)) {
        actor = p
        intent = { t: 'night', target: pick(alive().filter((x) => x.id !== p.id)).id }
      }
    } else if (step.key === 'witch') {
      const p = byRole('witch')
      if (p && !acted.includes(p.id)) {
        actor = p
        const v = s.night!.wolfTarget ? s.seats.find((x) => x.id === s.night!.wolfTarget) : null
        if (v && v.alive && s.potions[p.id]?.heal && nights > 0 && (v.id !== p.id || s.config.witchSelfSave)) intent = { t: 'night', heal: true }
        else intent = { t: 'night', skip: true }
      }
    } else if (step.key === 'guard') {
      const p = byRole('guard')
      if (p && !acted.includes(p.id)) {
        actor = p
        intent = { t: 'night', target: pick(alive().filter((x) => x.id !== s.guardLast)).id }
      }
    } else if (step.key === 'cupid') {
      const p = byRole('cupid')
      if (p && !acted.includes(p.id)) {
        actor = p
        const two = [...alive()].sort(() => Math.random() - 0.5).slice(0, 2)
        intent = { t: 'night', target: two[0]?.id, target2: two[1]?.id }
      }
    } else if (step.key === 'raven') {
      const p = byRole('raven')
      if (p && !acted.includes(p.id)) {
        actor = p
        intent = { t: 'night', target: pick(alive().filter((x) => x.id !== p.id)).id }
      }
    } else if (step.key === 'gravekeeper') {
      const p = byRole('gravekeeper')
      if (p && !acted.includes(p.id)) intent = { t: 'night' }
    }
    if (!actor || !intent) {
      s = advance(s)
      if (s.phase === 'night' && s.night!.index === 0) nights++
      continue
    }
    const res = handleIntent(s, actor.id, intent)
    if (res.error) throw new Error(`night ${step.key} ${actor.role}: ${res.error}`)
    s = res.state
    continue
  }

  if (s.phase === 'sheriffWithdraw' && s.sheriffCurrentSpeaker) { /* handled below via view */ }
  if (s.phase === 'sheriffWithdraw' && (s.sheriffSpeechIndex ?? 0) < (s.sheriffSpeechOrder?.length ?? 0)) {
    const speaker = s.sheriffSpeechOrder![s.sheriffSpeechIndex ?? 0]
    const res = handleIntent(s, speaker, { t: 'sheriffSpeechDone' })
    if (res.error) throw new Error(`speech: ${res.error}`)
    s = res.state; continue
  }
  if (s.phase === 'sheriffCandidacy' || s.phase === 'sheriffWithdraw') {
    const ids = s.phase === 'sheriffCandidacy' ? alive().map((p) => p.id) : (s.sheriffCandidates ?? [])
    const pending = ids.filter((id) => !s.sheriffDecisions?.[id])
    if (!pending.length) { s = advance(s); continue }
    const res = s.phase === 'sheriffCandidacy'
      ? handleIntent(s, pending[0], { t: 'sheriffRun', run: Math.random() < 0.4 })
      : handleIntent(s, pending[0], { t: 'sheriffWithdraw', withdraw: Math.random() < 0.5 })
    if (res.error) throw new Error(`sheriff: ${res.error}`)
    s = res.state
    continue
  }
  if (s.phase === 'badgeTransfer') {
    const from = s.pendingBadgeFrom!
    const target = pick(alive())
    const res = handleIntent(s, from, { t: 'badge', target: target?.id ?? null })
    if (res.error) throw new Error(`badge: ${res.error}`)
    s = res.state
    continue
  }
  if (s.phase === 'vote' || s.phase === 'sheriffVote') {
    const voters = alive().filter((p) => p.canVote && !p.voteBlocked && !(s.phase === 'sheriffVote' && s.config.sheriffMode === 'full' && (s.sheriffCandidates ?? []).includes(p.id)))
    const pending = voters.filter((p) => !s.votes[p.id])
    if (!pending.length) { s = advance(s); continue }
    const pk = s.phase === 'vote' ? s.votePkCandidates : s.sheriffPkCandidates
    const sheriffAllowed = s.phase === 'sheriffVote' && s.config.sheriffMode === 'full' ? (s.sheriffCandidates ?? []).filter((id) => !(s.sheriffWithdrawn ?? []).includes(id)) : null
    const targets = alive().filter((p) => p.id !== pending[0].id && (!pk?.length || pk.includes(p.id)) && (!sheriffAllowed || sheriffAllowed.includes(p.id)))
    if (!targets.length) { const res = handleIntent(s, pending[0].id, { t: 'vote', target: 'skip' }); if (res.error) throw new Error(res.error); s = res.state; continue }
    const res = handleIntent(s, pending[0].id, { t: 'vote', target: pick(targets).id })
    if (res.error) throw new Error(`vote ${pending[0].name}: ${res.error}`)
    s = res.state
    continue
  }

  if (s.phase === 'shot') {
    const shooter = s.shotQueue[0]
    const target = pick(alive())
    const res = handleIntent(s, shooter, { t: 'shoot', target: target.id })
    if (res.error) throw new Error(`shot: ${res.error}`)
    s = res.state
    continue
  }

  if (s.phase === 'discussion') {
    // knight / white wolf not in this board
    s = advance(s)
    continue
  }

  s = advance(s)
  if (s.phase === 'night') nights++
}

console.log('PHASE', s.phase, 'DAY', s.day, 'WINNER', s.winner)
console.log(s.winnerText)
if (s.phase !== 'gameOver') throw new Error('game did not finish')
if (!s.revealAll) throw new Error('roles not revealed at end')
const rolesEnd = s.seats.map((p) => `${p.name}:${p.role}${p.alive ? '' : '(dead)'}`)
console.log(rolesEnd.join(' '))
console.log('OK')
