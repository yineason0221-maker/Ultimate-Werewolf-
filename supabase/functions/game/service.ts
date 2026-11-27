import {
  addSeat,
  handleIntent,
  makeCode,
  newLobby,
  seatById,
  setConnected,
  tick,
  viewFor,
} from '../../../src/game/engine.ts'
import type { GameState, Intent } from '../../../src/types.ts'
import type { Store } from './store.ts'

const MAX_NAME = 12
const CODE_ATTEMPTS = 8
const MUTATE_ATTEMPTS = 6

export interface AuthUser {
  id: string
}

export interface ApiResponse {
  status: number
  body: Record<string, unknown>
}

const ok = (body: Record<string, unknown>): ApiResponse => ({ status: 200, body })
const fail = (status: number, error: string): ApiResponse => ({ status, body: { error } })

function cleanName(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().slice(0, MAX_NAME) : ''
}

function isDuplicate(e: unknown): boolean {
  const err = e as { code?: string; message?: string }
  return err?.code === '23505' || /duplicate key/i.test(err?.message ?? '')
}

const INTENT_TYPES = new Set([
  'night',
  'vote',
  'chat',
  'shoot',
  'duel',
  'explode',
  'start',
  'next',
  'broadcast',
  'kick',
  'config',
  'restart',
])

/** serverNow 每次都會變，比較視角時忽略它，否則每一列都會被判定為「有變更」。 */
function viewKey(payload: unknown): string {
  return JSON.stringify({ ...(payload as Record<string, unknown>), serverNow: 0 })
}

/**
 * 把「過濾後視角」同步到 game_views（Realtime 的來源）。
 *
 * 免費方案的寫入量是主要成本，所以只寫真正有變化的座位：
 * 例如一晚的狼人刀只會動到狼人的視角，其他玩家的列不會被重寫。
 */
async function publishViews(
  store: Store,
  roomId: string,
  state: GameState,
  revision: number,
  before?: GameState | null,
) {
  const changed = state.seats.filter((seat) => {
    if (!before) return true
    const prev = seatById(before, seat.id)
    if (!prev) return true
    return viewKey(viewFor(before, prev.id)) !== viewKey(viewFor(state, seat.id))
  })

  await Promise.all(
    changed.map((seat) => store.upsertView(roomId, seat.id, viewFor(state, seat.id), revision)),
  )

  // 只有真的少了座位（踢人）才需要清理 players / game_views
  const shrunk = before ? before.seats.some((p) => !state.seats.some((x) => x.id === p.id)) : false
  if (shrunk) await store.prunePlayers(roomId, state.seats.map((s) => s.id))
}

/**
 * 樂觀鎖讀取—修改—寫入：每次寫入都帶上讀到的 revision，
 * 衝突時重讀重算，因此多個玩家同時操作也不會互相覆蓋。
 */
async function mutate(
  store: Store,
  roomId: string,
  fn: (state: GameState) => { state: GameState; error?: string },
): Promise<{ state: GameState; revision: number; error?: string } | null> {
  for (let attempt = 0; attempt < MUTATE_ATTEMPTS; attempt++) {
    const rec = await store.loadGame(roomId)
    if (!rec) return null
    const out = fn(rec.state)
    if (out.state === rec.state) return { state: rec.state, revision: rec.revision, error: out.error }

    const saved = await store.saveGame(roomId, out.state, rec.revision)
    if (saved) {
      const revision = rec.revision + 1
      await publishViews(store, roomId, out.state, revision, rec.state)
      return { state: out.state, revision, error: out.error }
    }
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 45))
  }
  throw new Error('房間正在同時更新，請再試一次。')
}

async function createRoom(store: Store, user: AuthUser, body: Record<string, unknown>): Promise<ApiResponse> {
  const name = cleanName(body.name)
  if (!name) return fail(400, '請先輸入你的名字。')

  let roomId = ''
  let state: GameState | null = null
  for (let attempt = 0; attempt < CODE_ATTEMPTS; attempt++) {
    const code = makeCode()
    const lobby = newLobby(code, name)
    try {
      const created = await store.createRoom({ code, userId: user.id, state: lobby })
      roomId = created.roomId
      state = lobby
      break
    } catch (e) {
      if (isDuplicate(e) && attempt < CODE_ATTEMPTS - 1) continue
      throw e
    }
  }
  if (!roomId || !state) return fail(500, '無法建立房間，請再試一次。')

  const seat = state.seats[0]
  await store.insertPlayer({ id: seat.id, roomId, userId: user.id, token: seat.token })
  await publishViews(store, roomId, state, 0)

  return ok({
    roomId,
    code: state.code,
    revision: 0,
    playerId: seat.id,
    token: seat.token,
    view: viewFor(state, seat.id),
  })
}

async function joinRoom(store: Store, user: AuthUser, body: Record<string, unknown>): Promise<ApiResponse> {
  const code = String(body.code ?? '').trim().toUpperCase()
  const token = typeof body.token === 'string' ? body.token.trim() : ''
  if (!code) return fail(400, '請輸入房間代碼。')

  const room = await store.roomByCode(code)
  if (!room) return fail(404, '找不到這個房間，請確認代碼是否正確。')

  // 1) 同一個匿名使用者（重新整理、重新開啟分頁）→ 直接回到原座位
  const mine = await store.playerByUser(room.roomId, user.id)
  if (mine) {
    const res = await mutate(store, room.roomId, (s) => ({ state: setConnected(s, mine.id, true) }))
    if (res) {
      const seat = seatById(res.state, mine.id)
      if (seat) {
        return ok({
          roomId: room.roomId,
          code: res.state.code,
          revision: res.revision,
          playerId: seat.id,
          token: seat.token,
          view: viewFor(res.state, seat.id),
        })
      }
    }
    await store.deletePlayer(mine.id)
  }

  // 2) 換了匿名 session，但帶著 localStorage 的 reconnect token
  if (token) {
    const saved = await store.playerByToken(room.roomId, token)
    if (saved) {
      const rec = await store.loadGame(room.roomId)
      if (!rec) return fail(404, '找不到房間。')
      const seat = seatById(rec.state, saved.id)
      if (!seat) {
        await store.deletePlayer(saved.id)
        return fail(409, '你的座位已經被移除，請重新加入。')
      }
      await store.movePlayerToUser(saved.id, user.id)
      const res = await mutate(store, room.roomId, (s) => ({ state: setConnected(s, saved.id, true) }))
      if (!res) return fail(404, '找不到房間。')
      return ok({
        roomId: room.roomId,
        code: res.state.code,
        revision: res.revision,
        playerId: saved.id,
        token: saved.token,
        view: viewFor(res.state, saved.id),
      })
    }
  }

  // 3) 全新加入
  const name = cleanName(body.name)
  if (!name) return fail(400, '請先輸入你的名字。')

  for (let attempt = 0; attempt < MUTATE_ATTEMPTS; attempt++) {
    const rec = await store.loadGame(room.roomId)
    if (!rec) return fail(404, '找不到房間。')
    const added = addSeat(rec.state, name, null)
    if (added.error || !added.seatId) return fail(409, added.error ?? '無法加入房間。')

    if (!(await store.saveGame(room.roomId, added.state, rec.revision))) {
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 45))
      continue
    }

    const seat = seatById(added.state, added.seatId)
    if (!seat) return fail(500, '加入失敗，請再試一次。')
    await store.insertPlayer({ id: seat.id, roomId: room.roomId, userId: user.id, token: seat.token })
    const revision = rec.revision + 1
    await publishViews(store, room.roomId, added.state, revision, rec.state)
    return ok({
      roomId: room.roomId,
      code: added.state.code,
      revision,
      playerId: seat.id,
      token: seat.token,
      view: viewFor(added.state, seat.id),
    })
  }
  return fail(409, '房間正在同時更新，請再試一次。')
}

async function applyIntent(
  store: Store,
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<ApiResponse> {
  const roomId = String(body.roomId ?? '')
  if (!roomId) return fail(400, '缺少房間資訊。')
  const me = await store.playerByUser(roomId, user.id)
  if (!me) return fail(403, '你不在這個房間裡。')

  const raw = body.intent as { t?: unknown } | null
  if (!raw || typeof raw !== 'object' || typeof raw.t !== 'string' || !INTENT_TYPES.has(raw.t)) {
    return fail(400, '無效的操作。')
  }
  const intent = raw as Intent

  const res = await mutate(store, roomId, (s) => {
    const ticked = tick(s)
    const out = handleIntent(ticked, me.id, intent)
    return { state: out.state, error: out.error }
  })
  if (!res) return fail(404, '找不到房間。')
  return ok({
    view: viewFor(res.state, me.id),
    revision: res.revision,
    serverNow: Date.now(),
    error: res.error,
  })
}

async function sync(store: Store, user: AuthUser, body: Record<string, unknown>): Promise<ApiResponse> {
  const roomId = String(body.roomId ?? '')
  if (!roomId) return fail(400, '缺少房間資訊。')

  const meta = await store.gameMeta(roomId)
  if (!meta) return fail(410, '房間已關閉或不存在。')
  const known = Number(body.revision)
  const deadlineReached =
    meta.autoAdvance &&
    meta.phase !== 'lobby' &&
    meta.phase !== 'gameOver' &&
    meta.deadline > 0 &&
    Date.now() >= meta.deadline
  if (
    Number.isFinite(known) &&
    body.revision !== undefined &&
    body.revision !== null &&
    known === meta.revision &&
    !deadlineReached
  ) {
    return ok({ revision: meta.revision, serverNow: Date.now(), unchanged: true })
  }

  const me = await store.playerByUser(roomId, user.id)
  if (!me) return fail(403, '你不在這個房間裡。')

  const res = await mutate(store, roomId, (s) => ({ state: tick(s), error: undefined }))
  if (!res) return fail(404, '找不到房間。')
  const seat = seatById(res.state, me.id)
  if (!seat) return fail(403, '你的座位已經被移除。')
  return ok({ view: viewFor(res.state, me.id), revision: res.revision, serverNow: Date.now() })
}

async function closeRoom(store: Store, user: AuthUser, body: Record<string, unknown>): Promise<ApiResponse> {
  const roomId = String(body.roomId ?? '')
  if (!roomId) return fail(400, '缺少房間資訊。')
  if (!(await store.gameMeta(roomId))) return ok({ closed: true })

  const player = await store.playerByUser(roomId, user.id)
  if (!player) return fail(403, '你不在這個房間裡。')
  const game = await store.loadGame(roomId)
  if (!game) return ok({ closed: true })
  const seat = seatById(game.state, player.id)
  if (!seat?.isAdmin) return fail(403, '只有房主可以結束房間。')

  await store.deleteRoom(roomId)
  return ok({ closed: true })
}

export async function handleAction(
  store: Store,
  user: AuthUser,
  raw: unknown,
): Promise<ApiResponse> {
  const body = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  switch (body.action) {
    case 'create':
      return createRoom(store, user, body)
    case 'join':
      return joinRoom(store, user, body)
    case 'intent':
      return applyIntent(store, user, body)
    case 'sync':
      return sync(store, user, body)
    case 'close':
      return closeRoom(store, user, body)
    default:
      return fail(400, '未知的操作。')
  }
}
