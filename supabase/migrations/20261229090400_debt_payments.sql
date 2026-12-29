create table if not exists public.debt_payments (
  id uuid primary key default gen_random_uuid(),
  debt_id uuid not null references public.debts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  paid_at timestamptz not null default now(),
  note text not null default '',
  created_at timestamptz not null default now()
);

alter table public.debt_payments enable row level security;

drop policy if exists "debt_payments_owner_select" on public.debt_payments;
drop policy if exists "debt_payments_owner_insert" on public.debt_payments;
drop policy if exists "debt_payments_owner_update" on public.debt_payments;
drop policy if exists "debt_payments_owner_delete" on public.debt_payments;

create policy "debt_payments_owner_select" on public.debt_payments
  for select using (user_id = auth.uid() and public.is_approved());

create policy "debt_payments_owner_insert" on public.debt_payments
  for insert with check (user_id = auth.uid() and public.is_approved());

create policy "debt_payments_owner_update" on public.debt_payments
  for update using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());

create policy "debt_payments_owner_delete" on public.debt_payments
  for delete using (user_id = auth.uid() and public.is_approved());

create index if not exists debt_payments_debt_id_idx on public.debt_payments(debt_id);
create index if not exists debt_payments_user_id_idx on public.debt_payments(user_id);

grant select, insert, update, delete on public.debt_payments to authenticated;

notify pgrst, 'reload schema';
