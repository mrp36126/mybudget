alter table public.savings_goals
  add column if not exists initial_saved_cents integer not null default 0 check (initial_saved_cents >= 0);

create table if not exists public.savings_goal_payments (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  description text not null,
  date date not null,
  created_at timestamptz not null default now()
);

alter table public.savings_goal_payments enable row level security;

drop policy if exists "savings_goal_payments_member_select" on public.savings_goal_payments;
drop policy if exists "savings_goal_payments_member_insert" on public.savings_goal_payments;
drop policy if exists "savings_goal_payments_member_delete" on public.savings_goal_payments;

create policy "savings_goal_payments_member_select" on public.savings_goal_payments
  for select using (public.is_savings_goal_member(goal_id));
create policy "savings_goal_payments_member_insert" on public.savings_goal_payments
  for insert with check (
    user_id = auth.uid()
    and public.is_savings_goal_member(goal_id)
  );
create policy "savings_goal_payments_member_delete" on public.savings_goal_payments
  for delete using (user_id = auth.uid());

create index if not exists savings_goal_payments_goal_id_idx
  on public.savings_goal_payments(goal_id);

grant select, insert, delete on public.savings_goal_payments to authenticated;

notify pgrst, 'reload schema';
