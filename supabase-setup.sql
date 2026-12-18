-- Slay It: one table holds every synced record. Each person can only see their own rows.
create table if not exists public.records (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  tbl text not null,
  id text not null,
  updated_at bigint not null,
  data jsonb not null,
  primary key (user_id, tbl, id)
);

alter table public.records enable row level security;

drop policy if exists "Own records only" on public.records;
create policy "Own records only" on public.records
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create index if not exists records_user_updated on public.records (user_id, updated_at);

-- Let signed-in people use the table (row level security above still limits them to their own rows).
grant select, insert, update, delete on public.records to authenticated;
