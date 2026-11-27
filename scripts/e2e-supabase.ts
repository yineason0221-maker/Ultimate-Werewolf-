/**
 * 4 位玩家的完整一局驗證（伺服器端）
 *
 * 這個腳本直接驅動 `supabase/functions/game/service.ts` 的 `handleAction`，
 * 也就是真正部署到 Supabase Edge Function 的那份程式碼，
 * 只把 Postgres 換成記憶體實作。因此它可以驗證：
 *
 *   - 建立／加入房間、匿名使用者 ↔ 座位對應
 *   - 權限：非房主不能開局、不在房間的人不能操作
 *   - 夜晚行動、天亮、警長選舉、討論聊天、投票、結果、下一夜
 *   - 每位玩家的視角都不會外洩其他人的角色、狼人頻道、女巫刀口
 *   - 遊戲會正確判定勝負並結束
 *
 * 執行：bun run test:e2e
 */

import { handleAction } from '../supabase/functions/game/service'
import type { GameMeta, PlayerRow, Store } from '../supabase/functions/game/store'
import { isWolfRole } from '../src/data/roles'
import type { ClientState, GameState, Intent } from '../src/types'

/* ------------------------------- memory store ------------------------------ */

function createMemoryStore(): Store {
  const rooms = new Map<string, { id: string; code: string; userId: string }>()
  const codeIndex = new Map<string, string>()
  const players = new Map<string, PlayerRow>()
  const games = new Map<string, { state: GameState; revision: number }>()
  const views = new Map<string, { roomId: string; payload: unknown; revision: number }>()

  return {
    async createRoom({ code, userId, state }) {
      if (codeIndex.has(code)) {
        const err = Object.assign(new Error('duplicate key value violates unique constraint'), { code: '23505' })
        throw err
      }
      const id = crypto.randomUUID()
      rooms.set(id, { id, code, userId })
      codeIndex.set(code, id)
      games.set(id, { state: structuredClone(state), revision: 0 })
      return { roomId: id }
    },
    async roomByCode(code) {
      const id = codeIndex.get(code)
      if (!id) return null
      const room = rooms.get(id)!
      return { roomId: room.id, code: room.code }
    },
    async loadGame(roomId) {
      const rec = games.get(roomId)
      return rec ? { state: structuredClone(rec.state), revision: rec.revision } : null
    },
    async gameMeta(roomId) {
      const rec = games.get(roomId)
      return rec
        ? {
            revision: rec.revision,
            phase: rec.state.phase,
            deadline: rec.state.deadline,
            autoAdvance: rec.state.config.autoAdvance,
          } satisfies GameMeta
        : null
    },
    async saveGame(roomId, state, revision) {
      const rec = games.get(roomId)
      if (!rec || rec.revision !== revision) return false
      games.set(roomId, { state: structuredClone(state), revision: revision + 1 })
      return true
    },
    async deleteRoom(roomId) {
      const room = rooms.get(roomId)
      if (room) {
        rooms.delete(roomId)
        codeIndex.delete(room.code)
      }
      games.delete(roomId)
      for (const [id, player] of players) {
        if (player.roomId === roomId) {
          players.delete(id)
          views.delete(id)
        }
      }
    },
    async playerByUser(roomId, userId) {
      for (const p of players.values()) {
        if (p.roomId === roomId && p.userId === userId) return { ...p }
      }
      return null
    },
    async playerByToken(roomId, token) {
      for (const p of players.values()) {
        if (p.roomId === roomId && p.token === token) return { ...p }
      }
      return null
    },
    async insertPlayer(input) {
      players.set(input.id, { ...input })
    },
    async movePlayerToUser(playerId, userId) {
      const p = players.get(playerId)
      if (p) p.userId = userId
    },
    async deletePlayer(playerId) {
      players.delete(playerId)
    },
    async prunePlayers(roomId, keepIds) {
      const keep = new Set(keepIds)
      for (const [id, p] of [...players.entries()]) {
        if (p.roomId === roomId && !keep.has(id)) {
          players.delete(id)
          views.delete(id)
        }
      }
    },
    async upsertView(roomId, playerId, payload, revision) {
      views.set(playerId, { roomId, payload: structuredClone(payload), revision })
    },
  }
}

/* --------------------------------- harness -------------------------------- */

const store = createMemoryStore()

interface User {
  id: string
  name: string
}

const users: User[] = [
  { id: 'user-alpha', name: '阿明' },
  { id: 'user-bravo', name: '小美' },
  { id: 'user-charlie', name: '阿哲' },
  { id: 'user-delta', name: '小安' },
]

const visited = new Set<string>()
let calls = 0

async function call(userId: string, body: Record<string, unknown>) {
  calls += 1
  const res = await handleAction(store, { id: userId }, body)
  if (res.status >= 400) {
    throw new Error(`${body.action} 失敗：${res.status} ${String(res.body.error)}`)
  }
  return res.body as Record<string, unknown>
}

async function must(userId: string, intent: Intent): Promise<ClientState> {
  const res = await call(userId, { action: 'intent', roomId, intent })
  if (res.error) throw new Error(`操作被拒絕（${intent.t}）：${String(res.error)}`)
  return res.view as ClientState
}

let roomId = ''

async function syncAll(): Promise<Record<string, ClientState>> {
  const out: Record<string, ClientState> = {}
  for (const u of users) {
    const res = await call(u.id, { action: 'sync', roomId })
    if (!res.view) throw new Error(`${u.name} 沒有收到視角`)
    out[u.id] = res.view as ClientState
  }
  return out
}

async function verifyAutoAdvanceWithCurrentRevision() {
  const userId = 'auto-advance-user'
  const created = await handleAction(store, { id: userId }, { action: 'create', name: '計時測試' })
  if (created.status !== 200 || typeof created.body.roomId !== 'string') {
    throw new Error('無法建立自動推進測試房')
  }
  const testRoomId = created.body.roomId
  const record = await store.loadGame(testRoomId)
  if (!record) throw new Error('找不到自動推進測試房狀態')

  const dueState = { ...record.state, phase: 'reveal' as const, deadline: Date.now() - 1 }
  if (!(await store.saveGame(testRoomId, dueState, record.revision))) {
    throw new Error('無法設定自動推進測試期限')
  }

  const revision = record.revision + 1
  const synced = await handleAction(store, { id: userId }, {
    action: 'sync',
    roomId: testRoomId,
    revision,
  })
  const view = synced.body.view as ClientState | undefined
  if (synced.status !== 200 || view?.phase !== 'night') {
    throw new Error('revision 相同且期限已到時，sync 沒有自動推進至夜晚')
  }
  const nightRecord = await store.loadGame(testRoomId)
  if (!nightRecord) throw new Error('自動推進後找不到測試房狀態')
  const manualState = {
    ...nightRecord.state,
    config: { ...nightRecord.state.config, autoAdvance: false },
    deadline: Date.now() - 1,
  }
  if (!(await store.saveGame(testRoomId, manualState, nightRecord.revision))) {
    throw new Error('無法設定手動推進測試狀態')
  }
  const manualSync = await handleAction(store, { id: userId }, {
    action: 'sync',
    roomId: testRoomId,
    revision: nightRecord.revision + 1,
  })
  if (manualSync.status !== 200 || manualSync.body.unchanged !== true) {
    throw new Error('關閉自動推進時，sync 不應讀取完整狀態或推進階段')
  }
  console.log('   自動推進回歸：revision 相同且期限到期仍會推進 ✓')
}

async function verifyHostCloseRoom() {
  const hostId = 'close-room-host'
  const guestId = 'close-room-guest'
  const created = await handleAction(store, { id: hostId }, { action: 'create', name: '房主' })
  if (created.status !== 200 || typeof created.body.roomId !== 'string') {
    throw new Error('無法建立房主離開測試房')
  }
  const testRoomId = created.body.roomId
  const code = String(created.body.code)
  const joined = await handleAction(store, { id: guestId }, {
    action: 'join',
    code,
    name: '玩家',
  })
  if (joined.status !== 200) throw new Error('無法加入房主離開測試房')

  const guestClose = await handleAction(store, { id: guestId }, { action: 'close', roomId: testRoomId })
  if (guestClose.status !== 403) throw new Error('非房主竟然可以結束房間')
  const hostClose = await handleAction(store, { id: hostId }, { action: 'close', roomId: testRoomId })
  if (hostClose.status !== 200) throw new Error('房主無法結束房間')

  const guestSync = await handleAction(store, { id: guestId }, { action: 'sync', roomId: testRoomId })
  if (guestSync.status !== 410) throw new Error('房間結束後玩家仍能同步到房間')
  const rejoin = await handleAction(store, { id: 'late-room-user' }, { action: 'join', code, name: '新玩家' })
  if (rejoin.status !== 404) throw new Error('房間結束後仍可透過代碼加入')
  console.log('   房主離房回歸：移除所有座位並關閉房間 ✓')
}

/* --------------------------------- checks --------------------------------- */

function checkPrivacy(views: Record<string, ClientState>) {
  for (const [userId, view] of Object.entries(views)) {
    const me = view.you
    if (!me) throw new Error('缺少自己的視角')
    visited.add(view.phase)

    for (const p of view.players) {
      if (p.id !== me.id && p.role && view.phase !== 'gameOver') {
        throw new Error(`角色外洩：${userId} 在 ${view.phase} 看到 ${p.name} 的角色 ${p.role}`)
      }
    }
    if (me.team !== 'wolf' && view.wolfChat.length > 0) {
      throw new Error(`狼人頻道外洩給 ${me.name}`)
    }
    if (me.role !== 'witch' && view.witchVictim) {
      throw new Error(`女巫刀口外洩給 ${me.name}`)
    }
    for (const p of view.players) {
      if (p.id !== me.id && p.deathReason && view.phase !== 'gameOver') {
        throw new Error(`死亡原因外洩給 ${me.name}`)
      }
    }
  }
}

/* ------------------------------ game actions ------------------------------ */

const chatLog = new Set<string>()

function pickTarget(view: ClientState, exclude: string[] = []): string | null {
  const me = view.you
  const candidates = view.players.filter(
    (p) => p.alive && p.id !== me?.id && !exclude.includes(p.id),
  )
  if (!candidates.length) return null
  return candidates[0].id
}

async function playNight() {
  for (let spin = 0; spin < 30; spin++) {
    const before = await syncAll()
    checkPrivacy(before)
    const adminView = before[users[0].id]
    if (adminView.phase !== 'night' || !adminView.step) return

    const step = adminView.step
    for (const u of users) {
      const view = before[u.id]
      const me = view.you
      if (!me || !me.alive || me.actedThisStep) continue

      if (step.key === 'wolves') {
        if (!me.role || !isWolfRole(me.role)) continue
        const mates = view.wolfMates.map((m) => m.id)
        const target = pickTarget(view, mates)
        if (!target) continue
        await must(u.id, { t: 'night', target })
        continue
      }

      if (step.key === 'witch' && me.role === 'witch') {
        // 本局預設女巫不能自救，藥水用完也不能再用
        const canHeal = Boolean(me.potions?.heal)
        if (canHeal && view.witchVictim && view.witchVictim !== me.name) {
          await must(u.id, { t: 'night', heal: true })
        } else {
          await must(u.id, { t: 'night', skip: true })
        }
        continue
      }

      if (step.key === 'seer' && me.role === 'seer') {
        const target = pickTarget(view)
        if (target) await must(u.id, { t: 'night', target })
      }
    }

    const after = await syncAll()
    checkPrivacy(after)
    const next = after[users[0].id]
    if (next.phase !== 'night' || next.step?.index !== step.index) continue

    // 沒有對應角色在場（或角色已死亡）時，由房主手動推進
    if (next.you?.isAdmin) await must(users[0].id, { t: 'next' })
  }
}

async function playVote() {
  const before = await syncAll()
  checkPrivacy(before)
  const phase = before[users[0].id].phase
  if (phase !== 'vote' && phase !== 'sheriffVote') return

  for (const u of users) {
    const view = before[u.id]
    const me = view.you
    if (!me || !me.alive || !me.canVote || view.myVote) continue
    const target = pickTarget(view)
    await must(u.id, { t: 'vote', target: target ?? 'skip' })
  }
}

async function playDiscussion() {
  const before = await syncAll()
  checkPrivacy(before)
  const view = before[users[0].id]
  if (view.phase !== 'discussion') return

  const key = `chat-${view.day}`
  if (!chatLog.has(key)) {
    chatLog.add(key)
    const speaker = users.find((user) => before[user.id].you?.alive)
    if (!speaker) throw new Error('討論階段沒有存活的發言玩家')
    await new Promise((resolve) => setTimeout(resolve, 360))
    await must(speaker.id, { t: 'chat', text: `第 ${view.day} 天：我先發言，請大家說說看法。` })
    const after = await syncAll()
    const recipient = users.find((user) => user.id !== speaker.id && after[user.id].you?.alive)
    if (!recipient) throw new Error('討論階段沒有可接收訊息的其他存活玩家')
    const heard = after[recipient.id].chat.some((c) => c.text.includes('我先發言'))
    if (!heard) throw new Error('白天聊天室沒有同步給其他玩家')
  }

  await must(users[0].id, { t: 'next' })
}

async function playShot() {
  const before = await syncAll()
  checkPrivacy(before)
  for (const u of users) {
    const view = before[u.id]
    if (!view.pendingShotForMe) continue
    const target = pickTarget(view)
    if (target) await must(u.id, { t: 'shoot', target })
    return
  }
  await must(users[0].id, { t: 'next' })
}

/* ---------------------------------- run ----------------------------------- */

console.log('🐺 4 人完整對局（Supabase Edge Function 邏輯層）\n')
await verifyAutoAdvanceWithCurrentRevision()
await verifyHostCloseRoom()

// 建立房間
const created = await call(users[0].id, { action: 'create', name: users[0].name })
roomId = String(created.roomId)
const roomCode = String(created.code)
console.log(`   房間 ${roomCode} 已建立，房主：${users[0].name}`)

// 其他三人加入
const seats = new Map<string, { playerId: string; token: string }>()
for (const u of users.slice(1)) {
  const res = await call(u.id, { action: 'join', code: roomCode, name: u.name })
  if (!res.view) throw new Error(`${u.name} 加入失敗`)
  seats.set(u.id, { playerId: String(res.playerId), token: String(res.token) })
  console.log(`   ${u.name} 加入（座位 ${String((res.view as ClientState).players.length)}）`)
}

// 權限檢查：非房主不能開局、局外人不能操作
const outsider = await handleAction(store, { id: 'user-stranger' }, { action: 'sync', roomId })
if (outsider.status !== 403) throw new Error('局外人竟然可以讀取房間狀態')
const notAdmin = await call(users[1].id, { action: 'intent', roomId, intent: { t: 'start' } })
if (!notAdmin.error) throw new Error('非房主竟然可以開始遊戲')
console.log('   權限檢查：局外人 403、非房主不能開局 ✓')

// 設定 4 人板子並開局
await must(users[0].id, {
  t: 'config',
  config: { roleCounts: { wolf: 1, seer: 1, witch: 1, villager: 1 }, discussSeconds: 120 },
})
await must(users[0].id, { t: 'start' })
console.log('   遊戲開始（狼人 1、預言家 1、女巫 1、平民 1）')

// 開局後不能有新人加入（只能帶 token 回座）
const late = await handleAction(store, { id: 'user-echo' }, { action: 'join', code: roomCode, name: '路人' })
if (late.status !== 409) throw new Error('遊戲開始後竟然還能加入新玩家')
console.log('   開局後拒絕新玩家加入 ✓\n')

const admin = users[0].id
let finished = false

for (let turn = 0; turn < 120 && !finished; turn++) {
  const views = await syncAll()
  checkPrivacy(views)
  const phase = views[admin].phase

  switch (phase) {
    case 'reveal':
      await must(admin, { t: 'next' })
      break
    case 'night':
      await playNight()
      break
    case 'dawn':
      await must(admin, { t: 'next' })
      break
    case 'sheriffVote':
      await playVote()
      break
    case 'discussion':
      await playDiscussion()
      break
    case 'vote':
      await playVote()
      break
    case 'voteResult':
      await must(admin, { t: 'next' })
      break
    case 'shot':
      await playShot()
      break
    case 'gameOver':
      finished = true
      break
    case 'lobby':
      throw new Error('遊戲意外回到大廳')
    default:
      throw new Error(`未處理的階段：${phase}`)
  }
}

if (!finished) throw new Error('對局沒有在時限內結束')

const final = await syncAll()
checkPrivacy(final)
const end = final[admin]
if (!end.winner) throw new Error('遊戲結束但沒有勝利陣營')

console.log('\n   ── 最終結果 ──')
for (const u of users) {
  const view = final[u.id]
  const me = view.players.find((p) => p.id === view.you?.id)
  console.log(
    `   ${me?.name}：${me?.role}（${me?.alive ? '存活' : `死亡：${me?.deathReason}`}）`,
  )
}
console.log(`   勝利：${end.winner} — ${end.winnerText}`)
console.log(`   經過階段：${[...visited].join(' → ')}`)
console.log(`   Edge Function 呼叫次數：${calls}`)

const required: ClientState['phase'][] = ['reveal', 'night', 'dawn', 'discussion', 'vote', 'voteResult', 'gameOver']
for (const p of required) {
  if (!visited.has(p)) throw new Error(`流程沒有經過 ${p}`)
}

// 換一個匿名 session、帶著 reconnect token 仍能回到原座位
const delta = seats.get('user-delta')!
const rejoin = await handleAction(store, { id: 'user-delta-new-session' }, {
  action: 'join',
  code: roomCode,
  name: '小安',
  token: delta.token,
})
if (rejoin.status !== 200 || String(rejoin.body.playerId) !== delta.playerId) {
  throw new Error('reconnect token 無法回到原座位')
}
console.log('   重新連線：換 session 帶 token 仍回到原座位 ✓')

console.log('\n✅ 4 人完整對局通過：流程、權限與視角隔離都正確。')
