-- 新專案預設不再把 public 表權限給 anon / authenticated / service_role，
-- Edge Function 以 service_role 寫入時會得到 permission denied → 建立房間 500。
-- 前端 Realtime 也需要 authenticated 能 SELECT game_views。

grant usage on schema public to anon, authenticated, service_role;

grant all on table public.rooms to service_role;
grant all on table public.players to service_role;
grant all on table public.games to service_role;
grant all on table public.game_views to service_role;

grant select on table public.rooms to authenticated;
grant select on table public.players to authenticated;
grant select on table public.game_views to authenticated;
