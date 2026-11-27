import { useCallback, useEffect, useRef, useState } from 'react'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { getSupabase, supabaseConfigured } from '../lib/supabase'
import type { ClientState, Intent } from '../types'

export type RoomStatus = 'idle' | 'connecting' | 'hosting' | 'joined' | 'error'

export interface RoomApi {
  status: RoomStatus
  error: string | null
  view: ClientState | null
  isHost: boolean
  code: string | null
  /** Supabase 是否已設定（未設定時首頁會顯示設定說明） */
  configured: boolean
  createRoom: (name: string) => void
  joinRoom: (code: string, name: string) => void
  send: (intent: Intent) => void
  leave: () => void
  retry: () => void
}

interface EnterPayload {
  roomId: string
  revision?: number
  code: string
  playerId: string
  token: string
  view: ClientState
}

interface Pending {
  kind: 'create' | 'join'
  code?: string
  name: string
}

const tokenKey = (code: string) => `uw-token-${code}`
const nameKey = 'uw-name'
const lastRoomKey = 'uw-last-room'
// 省用量設計：計時器每 2.5 秒檢查一次，但真正呼叫 Edge Function 的時機是
//   - 倒數剩不到 3 秒（需要推進到下一個階段）
//   - 或距離上次同步已超過 20 秒（Realtime 漏訊時的安全網）
// 其他時間狀態都由 game_views 的 Realtime 推播送達，不需要輪詢。
const TICK_MS = 2500
const IDLE_POLL_MS = 20000
const URGENT_MS = 3000

function readKey(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeKey(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* noop */
  }
}

function dropKey(key: string) {
  try {
    localStorage.removeItem(key)
  } catch {
    /* noop */
  }
}

function friendly(message: string): string {
  if (/Failed to fetch|NetworkError|Load failed|fetch failed/i.test(message)) {
    return '無法連線到 Supabase，請檢查網路與 VITE_SUPABASE_URL 設定。'
  }
  return message
}

export function useRoom(): RoomApi {
  const [status, setStatus] = useState<RoomStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<ClientState | null>(null)
  const [code, setCode] = useState<string | null>(null)

  const roomIdRef = useRef<string | null>(null)
  const playerIdRef = useRef<string | null>(null)
  const channelRef = useRef<RealtimeChannel | null>(null)
  const tickerRef = useRef<number | null>(null)
  const viewRef = useRef<ClientState | null>(null)
  const busyRef = useRef(false)
  const revisionRef = useRef<number | null>(null)
  const lastPollRef = useRef(0)
  const flashTimer = useRef<number | null>(null)
  const pendingRef = useRef<Pending | null>(null)
  const initializedRef = useRef(false)
  const closingRef = useRef(false)

  viewRef.current = view

  const flash = useCallback((message: string) => {
    setError(message)
    if (flashTimer.current) window.clearTimeout(flashTimer.current)
    flashTimer.current = window.setTimeout(() => setError(null), 3200)
  }, [])

  /** 呼叫 Edge Function，並確保已有（匿名）登入 session。 */
  const invoke = useCallback(async (body: Record<string, unknown>) => {
    const sb = getSupabase()
    if (!sb) throw new Error('尚未設定 Supabase：請在 .env 填入 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY。')

    const { data: sessionData } = await sb.auth.getSession()
    if (!sessionData.session) {
      const { error: signError } = await sb.auth.signInAnonymously()
      if (signError) {
        if (/disabled|not enabled/i.test(signError.message)) {
          throw new Error(
            'Supabase 專案尚未開啟匿名登入：Authentication → Sign In / Providers → Anonymous sign-ins 請開啟。',
          )
        }
        throw new Error(signError.message)
      }
    }

    const { data, error: fnError } = await sb.functions.invoke('game', { body })
    if (fnError) {
      let message = fnError.message
      const ctx = (fnError as { context?: Response }).context
      if (ctx && typeof ctx.json === 'function') {
        try {
          const payload = (await ctx.json()) as { error?: string }
          if (payload?.error) message = payload.error
        } catch {
          /* 非 JSON 錯誤內容，沿用原始訊息 */
        }
      }
      throw new Error(/Failed to send a request|not found/i.test(message)
        ? '找不到遊戲伺服器，請確認 Edge Function「game」已部署。'
        : message)
    }
    return data as Record<string, unknown>
  }, [])

  const stopLive = useCallback(() => {
    if (tickerRef.current !== null) {
      window.clearInterval(tickerRef.current)
      tickerRef.current = null
    }
    const ch = channelRef.current
    channelRef.current = null
    if (ch) {
      const sb = getSupabase()
      if (sb) void sb.removeChannel(ch)
      else void ch.unsubscribe()
    }
  }, [])

  const resetLocalRoom = useCallback(() => {
    pendingRef.current = null
    stopLive()
    roomIdRef.current = null
    playerIdRef.current = null
    dropKey(lastRoomKey)
    setView(null)
    setCode(null)
    setError(null)
    setStatus('idle')
  }, [stopLive])

  const syncNow = useCallback((force = false) => {
    const roomId = roomIdRef.current
    if (!roomId || busyRef.current) return
    const current = viewRef.current
    if (!current) return
    if (!force && (current.phase === 'lobby' || current.phase === 'gameOver')) return
    if (document.visibilityState === 'hidden') return

    const now = Date.now()
    const urgent = current.deadline > 0 && now >= current.deadline - URGENT_MS
    if (!force && !urgent && now - lastPollRef.current < IDLE_POLL_MS) return
    lastPollRef.current = now

    busyRef.current = true
    void invoke({ action: 'sync', roomId, revision: revisionRef.current })
      .then((res) => {
        if (roomIdRef.current !== roomId) return
        if (typeof res.revision === 'number') revisionRef.current = res.revision
        if (res.view) {
          setView(res.view as ClientState)
        } else if (typeof res.serverNow === 'number') {
          // 版本沒變：只更新伺服器時間，讓倒數計時維持準確
          const serverNow = res.serverNow
          setView((v) => (v ? { ...v, serverNow } : v))
        }
      })
      .catch((e: Error) => {
        if (roomIdRef.current !== roomId) return
        if (/房間已關閉或不存在|你不在這個房間裡/.test(e.message)) {
          resetLocalRoom()
          flash('房主已結束房間，所有玩家已返回大廳。')
          return
        }
        flash(friendly(e.message))
      })
      .finally(() => {
        busyRef.current = false
      })
  }, [flash, invoke, resetLocalRoom])

  const enter = useCallback(
    (payload: EnterPayload) => {
      roomIdRef.current = payload.roomId
      playerIdRef.current = payload.playerId
      revisionRef.current = typeof payload.revision === 'number' ? payload.revision : null
      lastPollRef.current = Date.now()
      setCode(payload.code)
      setView(payload.view)
      setStatus('joined')
      setError(null)
      writeKey(tokenKey(payload.code), payload.token)
      writeKey(lastRoomKey, payload.code)

      stopLive()

      const sb = getSupabase()
      if (!sb) return

      const channel = sb
        .channel(`uw-view-${payload.playerId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'game_views',
            filter: `player_id=eq.${payload.playerId}`,
          },
          (message) => {
            if (message.eventType === 'DELETE') {
              resetLocalRoom()
              flash('你已被移出房間，或房主已結束房間。')
              return
            }
            const row = message.new as { payload?: ClientState; revision?: number } | null
            if (typeof row?.revision === 'number') revisionRef.current = row.revision
            if (row?.payload) setView(row.payload)
          },
        )
        .subscribe()
      channelRef.current = channel

      tickerRef.current = window.setInterval(syncNow, TICK_MS)
    },
    [flash, resetLocalRoom, stopLive, syncNow],
  )

  const createRoom = useCallback(
    (rawName: string) => {
      const name = rawName.trim().slice(0, 12) || '主持人'
      writeKey(nameKey, name)
      pendingRef.current = { kind: 'create', name }
      stopLive()
      setStatus('connecting')
      setError(null)
      void (async () => {
        try {
          const res = (await invoke({ action: 'create', name })) as unknown as EnterPayload
          enter(res)
        } catch (e) {
          setError(friendly((e as Error).message))
          setStatus('error')
        }
      })()
    },
    [enter, invoke, stopLive],
  )

  const joinRoom = useCallback(
    (rawCode: string, rawName: string) => {
      const roomCode = rawCode.trim().toUpperCase()
      const name = rawName.trim().slice(0, 12)
      if (roomCode.length < 3) {
        setError('請輸入正確的房間代碼。')
        setStatus('error')
        return
      }
      if (!name) {
        setError('請先輸入你的名字。')
        setStatus('error')
        return
      }
      writeKey(nameKey, name)
      pendingRef.current = { kind: 'join', code: roomCode, name }
      stopLive()
      setStatus('connecting')
      setError(null)
      void (async () => {
        try {
          const res = (await invoke({
            action: 'join',
            code: roomCode,
            name,
            token: readKey(tokenKey(roomCode)),
          })) as unknown as EnterPayload
          enter(res)
        } catch (e) {
          setError(friendly((e as Error).message))
          setStatus('error')
        }
      })()
    },
    [enter, invoke, stopLive],
  )

  const send = useCallback(
    (intent: Intent) => {
      const roomId = roomIdRef.current
      if (!roomId) return
      void invoke({ action: 'intent', roomId, intent })
        .then((res) => {
          if (roomIdRef.current !== roomId) return
          if (typeof res.revision === 'number') revisionRef.current = res.revision
          if (res.view) setView(res.view as ClientState)
          if (res.error) flash(String(res.error))
        })
        .catch((e: Error) => {
          if (roomIdRef.current === roomId) flash(friendly(e.message))
        })
    },
    [flash, invoke],
  )

  const retry = useCallback(() => {
    const pending = pendingRef.current
    if (!pending) return
    if (pending.kind === 'create') createRoom(pending.name)
    else if (pending.code) joinRoom(pending.code, pending.name)
  }, [createRoom, joinRoom])

  const leave = useCallback(() => {
    const roomId = roomIdRef.current
    if (!roomId || !viewRef.current?.you?.isAdmin) {
      resetLocalRoom()
      return
    }
    if (closingRef.current) return

    closingRef.current = true
    void invoke({ action: 'close', roomId })
      .then(() => {
        if (roomIdRef.current === roomId) resetLocalRoom()
      })
      .catch((e: Error) => {
        if (roomIdRef.current === roomId) flash(friendly(e.message))
      })
      .finally(() => {
        closingRef.current = false
      })
  }, [flash, invoke, resetLocalRoom])

  // 重新整理後自動回到上一間房（若網址有 ?room= 則交給使用者手動加入）
  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    const savedCode = readKey(lastRoomKey)
    const savedName = readKey(nameKey)
    let urlRoom = ''
    try {
      urlRoom = new URLSearchParams(window.location.search).get('room') ?? ''
    } catch {
      urlRoom = ''
    }
    if (savedCode && savedName && !urlRoom) joinRoom(savedCode, savedName)
  }, [joinRoom])

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncNow(true)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      stopLive()
      if (flashTimer.current) window.clearTimeout(flashTimer.current)
    }
  }, [stopLive, syncNow])

  return {
    status,
    error,
    view,
    isHost: Boolean(view?.you?.isAdmin),
    code,
    configured: supabaseConfigured,
    createRoom,
    joinRoom,
    send,
    leave,
    retry,
  }
}
