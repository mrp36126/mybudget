create table if not exists public.savings_goals (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  target_cents integer not null check (target_cents > 0),
  target_date date,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.savings_goal_members (
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  added_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (goal_id, user_id)
);

create table if not exists public.savings_contributions (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.savings_goals(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount_cents integer not null check (amount_cents > 0),
  date date not null,
  notes text not null default '',
  created_at timestamptz not null default now()
);

create or replace function public.is_savings_goal_member(target_goal_id uuid)
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1
    from public.savings_goal_members
    where goal_id = target_goal_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.list_approved_users()
returns table(id uuid, display_name text, email text)
language sql stable security definer set search_path = public, auth as $$
  select p.id, p.display_name, p.email
  from public.profiles p
  where p.status = 'approved'
    and exists (
      select 1
      from public.profiles requester
      where requester.id = auth.uid()
        and requester.status = 'approved'
    )
  order by p.display_name, p.email;
$$;

alter table public.savings_goals enable row level security;
alter table public.savings_goal_members enable row level security;
alter table public.savings_contributions enable row level security;

create policy "savings_goals_member_select" on public.savings_goals
  for select using (owner_id = auth.uid() or public.is_savings_goal_member(id));

create policy "savings_goals_owner_insert" on public.savings_goals
  for insert with check (owner_id = auth.uid() and public.is_approved());

create policy "savings_goals_owner_update" on public.savings_goals
  for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy "savings_goals_owner_delete" on public.savings_goals
  for delete using (owner_id = auth.uid());

create policy "savings_members_member_select" on public.savings_goal_members
  for select using (public.is_savings_goal_member(goal_id));

create policy "savings_members_owner_insert" on public.savings_goal_members
  for insert with check (
    added_by = auth.uid()
    and exists (
      select 1 from public.savings_goals
      where id = goal_id and owner_id = auth.uid()
    )
  );

create policy "savings_members_owner_delete" on public.savings_goal_members
  for delete using (
    exists (
      select 1 from public.savings_goals
      where id = goal_id and owner_id = auth.uid()
    )
  );

create policy "savings_contributions_member_select" on public.savings_contributions
  for select using (public.is_savings_goal_member(goal_id));

create policy "savings_contributions_member_insert" on public.savings_contributions
  for insert with check (
    user_id = auth.uid()
    and public.is_savings_goal_member(goal_id)
  );

create policy "savings_contributions_member_update" on public.savings_contributions
  for update using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_savings_goal_member(goal_id));

create policy "savings_contributions_member_delete" on public.savings_contributions
  for delete using (user_id = auth.uid());

create policy "profiles_read_goal_participants" on public.profiles
  for select using (
    exists (
      select 1
      from public.savings_goal_members member
      where member.user_id = id
        and public.is_savings_goal_member(member.goal_id)
    )
  );

create index if not exists savings_goal_members_user_id_idx
  on public.savings_goal_members(user_id);

create index if not exists savings_contributions_goal_id_idx
  on public.savings_contributions(goal_id);

create index if not exists savings_contributions_user_id_idx
  on public.savings_contributions(user_id);

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.savings_goals to authenticated;
grant select, insert, delete on public.savings_goal_members to authenticated;
grant select, insert, update, delete on public.savings_contributions to authenticated;
grant execute on function public.list_approved_users() to authenticated;
grant execute on function public.is_savings_goal_member(uuid) to authenticated;

notify pgrst, 'reload schema';
