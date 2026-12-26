create table if not exists public.debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  person_name text not null,
  person_email text not null default '',
  amount_cents integer not null check (amount_cents > 0),
  description text not null,
  month text not null,
  paid boolean not null default false,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.debts enable row level security;

drop policy if exists "debts_owner_select" on public.debts;
drop policy if exists "debts_owner_insert" on public.debts;
drop policy if exists "debts_owner_update" on public.debts;
drop policy if exists "debts_owner_delete" on public.debts;

create policy "debts_owner_select" on public.debts
  for select using (user_id = auth.uid() and public.is_approved());

create policy "debts_owner_insert" on public.debts
  for insert with check (user_id = auth.uid() and public.is_approved());

create policy "debts_owner_update" on public.debts
  for update using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());

create policy "debts_owner_delete" on public.debts
  for delete using (user_id = auth.uid() and public.is_approved());

create index if not exists debts_user_id_idx on public.debts(user_id);
create index if not exists debts_month_idx on public.debts(month);

grant select, insert, update, delete on public.debts to authenticated;

notify pgrst, 'reload schema';
