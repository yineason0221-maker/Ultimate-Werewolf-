import type { GameState } from '../../../src/types.ts'

export interface PlayerRow {
  id: string
  roomId: string
  userId: string
  token: string
}

export interface GameMeta {
  revision: number
  phase: GameState['phase']
  deadline: number
  autoAdvance: boolean
}

/**
 * Edge Function 需要的所有資料存取。正式環境由 `store-supabase.ts` 以
 * service_role 實作；測試以記憶體版本實作，兩者跑的是同一份 service.ts。
 */
export interface Store {
  createRoom(input: { code: string; userId: string; state: GameState }): Promise<{ roomId: string }>
  roomByCode(code: string): Promise<{ roomId: string; code: string } | null>
  loadGame(roomId: string): Promise<{ state: GameState; revision: number } | null>
  /** 讀取自動推進需要的輕量狀態欄位，避免輪詢時載入完整遊戲 JSON。 */
  gameMeta(roomId: string): Promise<GameMeta | null>
  saveGame(roomId: string, state: GameState, revision: number): Promise<boolean>
  deleteRoom(roomId: string): Promise<void>
  playerByUser(roomId: string, userId: string): Promise<PlayerRow | null>
  playerByToken(roomId: string, token: string): Promise<PlayerRow | null>
  insertPlayer(input: PlayerRow): Promise<void>
  movePlayerToUser(playerId: string, userId: string): Promise<void>
  deletePlayer(playerId: string): Promise<void>
  prunePlayers(roomId: string, keepIds: string[]): Promise<void>
  upsertView(roomId: string, playerId: string, payload: unknown, revision: number): Promise<void>
}
