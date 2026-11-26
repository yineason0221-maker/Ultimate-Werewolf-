/**
 * 對「真正部署好的」Supabase 專案做一次煙霧測試：
 *
 *   匿名登入 × 4 → 建立房間 → 3 人加入 → 房主開局 → 每人 sync 一次
 *
 * 需要 .env 內有 VITE_SUPABASE_URL 與 VITE_SUPABASE_ANON_KEY。
 * 執行：bun run scripts/smoke-remote.ts
 */

const url = (process.env.VITE_SUPABASE_URL ?? '').replace(/\/$/, '')
const anon = process.env.VITE_SUPABASE_ANON_KEY ?? ''

if (!url || !anon) {
  console.error('缺少 VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY（請確認 .env）')
  process.exit(1)
}

async function anonSignIn(label: string): Promise<string> {
  const res = await fetch(`${url}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: anon, 'Content-Type': 'application/json' },
    body: '{}',
  })
  const body = (await res.json()) as { access_token?: string; msg?: string; message?: string }
  if (!res.ok || !body.access_token) {
    const reason = body.msg ?? body.message ?? JSON.stringify(body)
    throw new Error(
      `${label} 匿名登入失敗（${res.status}）：${reason}\n` +
        '→ 請到 Supabase Dashboard → Authentication → Sign In / Providers → 開啟 Anonymous sign-ins。',
    )
  }
  return body.access_token
}

async function call(token: string, body: Record<string, unknown>) {
  const res = await fetch(`${url}/functions/v1/game`, {
    method: 'POST',
    headers: { apikey: anon, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) throw new Error(`${String(body.action)} 失敗（${res.status}）：${String(data.error)}`)
  return data
}

const names = ['主機', '玩家二', '玩家三', '玩家四']
const tokens: string[] = []
for (const name of names) {
  tokens.push(await anonSignIn(name))
  console.log(`   匿名登入 OK：${name}`)
}

const created = await call(tokens[0], { action: 'create', name: names[0] })
const roomId = String(created.roomId)
const code = String(created.code)
console.log(`   房間 ${code} 已建立`)

for (let i = 1; i < tokens.length; i++) {
  await call(tokens[i], { action: 'join', code, name: names[i] })
  console.log(`   ${names[i]} 加入`)
}

const started = await call(tokens[0], { action: 'intent', roomId, intent: { t: 'start' } })
const phase = (started.view as { phase?: string } | undefined)?.phase
console.log(`   開局後階段：${phase}`)

for (const token of tokens) {
  const res = await call(token, { action: 'sync', roomId })
  const view = res.view as { you?: { role?: string }; players?: unknown[] } | undefined
  if (!view?.you?.role) throw new Error('sync 沒有回傳自己的視角')
  console.log(`   sync OK：角色 ${view.you.role}，場上 ${view.players?.length ?? 0} 人`)
}

console.log('\n✅ 線上專案的匿名登入、開房、加入、開局與同步都正常。')
console.log('   接著請用 4 個無痕視窗實際跑一局。')
