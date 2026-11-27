import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { GameState } from '../../../src/types.ts'
import type { GameMeta, PlayerRow, Store } from './store.ts'

/** 以 service_role 存取資料表（繞過 RLS，僅存在於 Edge Function）。 */
export function createSupabaseStore(admin: SupabaseClient): Store {
  return {
    async createRoom({ code, userId, state }) {
      const { data, error } = await admin
        .from('rooms')
        .insert({ code, created_by: userId })
        .select('id')
        .single()
      if (error) throw error
      const roomId = data.id as string
      const { error: gameError } = await admin
        .from('games')
        .insert({ room_id: roomId, state, revision: 0 })
      if (gameError) throw gameError
      return { roomId }
    },

    async roomByCode(code) {
      const { data, error } = await admin
        .from('rooms')
        .select('id, code')
        .eq('code', code)
        .maybeSingle()
      if (error) throw error
      return data ? { roomId: data.id as string, code: data.code as string } : null
    },

    async loadGame(roomId) {
      const { data, error } = await admin
        .from('games')
        .select('state, revision')
        .eq('room_id', roomId)
        .maybeSingle()
      if (error) throw error
      if (!data) return null
      return { state: data.state as GameState, revision: Number(data.revision) }
    },

    async gameMeta(roomId) {
      const { data, error } = await admin
        .from('games')
        .select('revision, phase, deadline, auto_advance')
        .eq('room_id', roomId)
        .maybeSingle()
      if (error) throw error
      return data
        ? {
            revision: Number(data.revision),
            phase: data.phase as GameMeta['phase'],
            deadline: Number(data.deadline),
            autoAdvance: Boolean(data.auto_advance),
          }
        : null
    },

    async saveGame(roomId, state, revision) {
      const { data, error } = await admin
        .from('games')
        .update({ state, revision: revision + 1, updated_at: new Date().toISOString() })
        .eq('room_id', roomId)
        .eq('revision', revision)
        .select('revision')
      if (error) return false
      return Array.isArray(data) && data.length > 0
    },

    async deleteRoom(roomId) {
      const { error } = await admin.from('rooms').delete().eq('id', roomId)
      if (error) throw error
    },

    async playerByUser(roomId, userId) {
      const { data, error } = await admin
        .from('players')
        .select('id, room_id, user_id, reconnect_token')
        .eq('room_id', roomId)
        .eq('user_id', userId)
        .maybeSingle()
      if (error) throw error
      return data
        ? {
            id: data.id as string,
            roomId: data.room_id as string,
            userId: data.user_id as string,
            token: data.reconnect_token as string,
          }
        : null
    },

    async playerByToken(roomId, token) {
      const { data, error } = await admin
        .from('players')
        .select('id, room_id, user_id, reconnect_token')
        .eq('room_id', roomId)
        .eq('reconnect_token', token)
        .maybeSingle()
      if (error) throw error
      return data
        ? {
            id: data.id as string,
            roomId: data.room_id as string,
            userId: data.user_id as string,
            token: data.reconnect_token as string,
          }
        : null
    },

    async insertPlayer(input: PlayerRow) {
      const { error } = await admin.from('players').insert({
        id: input.id,
        room_id: input.roomId,
        user_id: input.userId,
        reconnect_token: input.token,
      })
      if (error) throw error
    },

    async movePlayerToUser(playerId, userId) {
      const { error } = await admin
        .from('players')
        .update({ user_id: userId })
        .eq('id', playerId)
      if (error) throw error
    },

    async deletePlayer(playerId) {
      const { error } = await admin.from('players').delete().eq('id', playerId)
      if (error) throw error
    },

    async prunePlayers(roomId, keepIds) {
      if (!keepIds.length) return
      const { error } = await admin
        .from('players')
        .delete()
        .eq('room_id', roomId)
        .not('id', 'in', `(${keepIds.join(',')})`)
      if (error) throw error
    },

    async upsertView(roomId, playerId, payload, revision) {
      const { error } = await admin.from('game_views').upsert({
        player_id: playerId,
        room_id: roomId,
        payload,
        revision,
        updated_at: new Date().toISOString(),
      })
      if (error) throw error
    },
  }
}
