// Supabase Edge Function：權威遊戲伺服器
//
//   POST /functions/v1/game
//   Authorization: Bearer <使用者的 access token（匿名登入亦可）>
//   { action: 'create' | 'join' | 'intent' | 'sync', ... }
//
// 遊戲狀態只存在 games.state（service_role 專用），
// 玩家端訂閱 game_views 取得自己的過濾後視角。

import { createClient } from 'npm:@supabase/supabase-js@2'
import { handleAction } from './service.ts'
import { createSupabaseStore } from './store-supabase.ts'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: '只接受 POST。' }, 405)

  try {
    const authorization = req.headers.get('Authorization') ?? ''
    if (!authorization.startsWith('Bearer ')) {
      return json({ error: '請先完成匿名登入後再操作。' }, 401)
    }

    // 以自己的 anon key 驗證使用者 JWT，取得真正的 auth.uid
    const auth = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const {
      data: { user },
      error: authError,
    } = await auth.auth.getUser()
    if (authError || !user) return json({ error: '登入憑證無效，請重新整理頁面。' }, 401)

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const body = await req.json().catch(() => null)
    if (!body || typeof body !== 'object') return json({ error: '請求格式錯誤。' }, 400)

    const result = await handleAction(createSupabaseStore(admin), { id: user.id }, body)
    return json(result.body, result.status)
  } catch (e) {
    console.error('game function error', e)
    const message = e instanceof Error ? e.message : '伺服器發生錯誤。'
    return json({ error: message }, 500)
  }
})
