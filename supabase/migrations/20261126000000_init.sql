-- ============================================================================
-- Ultimate Werewolf · Supabase 初始化
--
-- 架構：
--   rooms        房間（房號、建立者）
--   players      匿名使用者 ↔ 遊戲座位（engine 的 seat id / reconnect token）
--   games        權威遊戲狀態（JSONB，只有 service_role 能讀寫）
--   game_views   每位玩家「過濾後」的個人視角（Realtime 同步的來源）
--
-- 所有寫入都經過 Edge Function（service_role），前端只有：
--   - game_views：只能讀自己的那一列
--   - rooms / players：只能讀自己參與的房間與自己的座位
--   - games：完全讀不到（避免角色外洩）
-- ============================================================================

create extension if not exists "pgcrypto";

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (char_length(code) between 3 and 8),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.players (
  id text primary key,
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reconnect_token text not null,
  joined_at timestamptz not null default now(),
  unique (room_id, user_id)
);

create index if not exists players_room_idx on public.players (room_id);
create index if not exists players_token_idx on public.players (room_id, reconnect_token);

create table if not exists public.games (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  state jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.game_views (
  player_id text primary key references public.players(id) on delete cascade,
  room_id uuid not null references public.rooms(id) on delete cascade,
  payload jsonb not null,
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists game_views_room_idx on public.game_views (room_id);

alter table public.rooms enable row level security;
alter table public.players enable row level security;
alter table public.games enable row level security;
alter table public.game_views enable row level security;

-- rooms：只有房間成員看得到
drop policy if exists rooms_select_member on public.rooms;
create policy rooms_select_member on public.rooms
  for select to authenticated
  using (
    exists (
      select 1 from public.players p
      where p.room_id = rooms.id and p.user_id = auth.uid()
    )
  );

-- players：只能看到自己的座位（其他人的名字由 game_views 提供）
drop policy if exists players_select_self on public.players;
create policy players_select_self on public.players
  for select to authenticated
  using (user_id = auth.uid());

-- game_views：只能讀自己的視角
drop policy if exists game_views_select_self on public.game_views;
create policy game_views_select_self on public.game_views
  for select to authenticated
  using (
    exists (
      select 1 from public.players p
      where p.id = game_views.player_id and p.user_id = auth.uid()
    )
  );

-- 新專案不會自動把 public 表授權給 service_role / authenticated。
grant usage on schema public to anon, authenticated, service_role;
grant all on table public.rooms to service_role;
grant all on table public.players to service_role;
grant all on table public.games to service_role;
grant all on table public.game_views to service_role;
grant select on table public.rooms to authenticated;
grant select on table public.players to authenticated;
grant select on table public.game_views to authenticated;

-- games：刻意不建立任何政策 → 前端（anon / authenticated）完全無法讀寫，
-- 只有 Edge Function 的 service_role 能存取。

-- Realtime：把 game_views 加入 publication（重複執行不會出錯）
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'game_views'
  ) then
    alter publication supabase_realtime add table public.game_views;
  end if;
end $$;
