import type { GameState } from '../../../src/types.ts'

export interface PlayerRow {
  id: string
  roomId: string
  userId: string
  token: string
}

/**
 * Edge Function 需要的所有資料存取。正式環境由 `store-supabase.ts` 以
 * service_role 實作；測試以記憶體版本實作，兩者跑的是同一份 service.ts。
 */
export interface Store {
  createRoom(input: { code: string; userId: string; state: GameState }): Promise<{ roomId: string }>
  roomByCode(code: string): Promise<{ roomId: string; code: string } | null>
  loadGame(roomId: string): Promise<{ state: GameState; revision: number } | null>
  /** 只讀 revision（單一欄位，給 sync 的快速路徑用，省讀取量）。 */
  gameRevision(roomId: string): Promise<number | null>
  saveGame(roomId: string, state: GameState, revision: number): Promise<boolean>
  playerByUser(roomId: string, userId: string): Promise<PlayerRow | null>
  playerByToken(roomId: string, token: string): Promise<PlayerRow | null>
  insertPlayer(input: PlayerRow): Promise<void>
  movePlayerToUser(playerId: string, userId: string): Promise<void>
  deletePlayer(playerId: string): Promise<void>
  prunePlayers(roomId: string, keepIds: string[]): Promise<void>
  upsertView(roomId: string, playerId: string, payload: unknown, revision: number): Promise<void>
}
