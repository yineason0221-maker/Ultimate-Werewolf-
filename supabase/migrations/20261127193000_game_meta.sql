alter table public.games
  add column if not exists phase text
    generated always as (state ->> 'phase') stored,
  add column if not exists deadline bigint
    generated always as ((state ->> 'deadline')::bigint) stored,
  add column if not exists auto_advance boolean
    generated always as (coalesce((state -> 'config' ->> 'autoAdvance')::boolean, false)) stored;
