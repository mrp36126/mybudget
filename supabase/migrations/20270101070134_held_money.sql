create table if not exists public.held_money_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  account_name text not null,
  initial_cents integer not null check (initial_cents >= 0),
  monthly_payment_cents integer not null default 0 check (monthly_payment_cents >= 0),
  statement_recipient_name text not null default '',
  statement_recipient_email text not null default '',
  next_payment_date date,
  created_at timestamptz not null default now()
);

create table if not exists public.held_money_payments (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.held_money_accounts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  paid_at timestamptz not null,
  reference text not null default '',
  created_at timestamptz not null default now()
);

alter table public.held_money_accounts enable row level security;
alter table public.held_money_payments enable row level security;

drop policy if exists "held_money_accounts_owner_select" on public.held_money_accounts;
drop policy if exists "held_money_accounts_owner_insert" on public.held_money_accounts;
drop policy if exists "held_money_accounts_owner_update" on public.held_money_accounts;
drop policy if exists "held_money_accounts_owner_delete" on public.held_money_accounts;
create policy "held_money_accounts_owner_select" on public.held_money_accounts
  for select using (user_id = auth.uid() and public.is_approved());
create policy "held_money_accounts_owner_insert" on public.held_money_accounts
  for insert with check (user_id = auth.uid() and public.is_approved());
create policy "held_money_accounts_owner_update" on public.held_money_accounts
  for update using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());
create policy "held_money_accounts_owner_delete" on public.held_money_accounts
  for delete using (user_id = auth.uid() and public.is_approved());

drop policy if exists "held_money_payments_owner_select" on public.held_money_payments;
drop policy if exists "held_money_payments_owner_insert" on public.held_money_payments;
drop policy if exists "held_money_payments_owner_update" on public.held_money_payments;
drop policy if exists "held_money_payments_owner_delete" on public.held_money_payments;
create policy "held_money_payments_owner_select" on public.held_money_payments
  for select using (user_id = auth.uid() and public.is_approved());
create policy "held_money_payments_owner_insert" on public.held_money_payments
  for insert with check (user_id = auth.uid() and public.is_approved());
create policy "held_money_payments_owner_update" on public.held_money_payments
  for update using (user_id = auth.uid() and public.is_approved())
  with check (user_id = auth.uid() and public.is_approved());
create policy "held_money_payments_owner_delete" on public.held_money_payments
  for delete using (user_id = auth.uid() and public.is_approved());

create index if not exists held_money_accounts_user_id_idx on public.held_money_accounts(user_id);
create index if not exists held_money_payments_account_id_idx on public.held_money_payments(account_id);
create index if not exists held_money_payments_user_id_idx on public.held_money_payments(user_id);

grant select, insert, update, delete on public.held_money_accounts to authenticated;
grant select, insert, update, delete on public.held_money_payments to authenticated;

notify pgrst, 'reload schema';
