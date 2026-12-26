create type public.access_status as enum ('pending', 'approved', 'rejected', 'disabled');
create type public.profile_role as enum ('admin', 'user');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  role public.profile_role not null default 'user',
  status public.access_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and status = 'approved'
  );
$$;

create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public, auth as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'approved'
  );
$$;

create policy "profiles_read_own" on public.profiles
  for select using (id = auth.uid() or public.is_admin());

create policy "profiles_no_direct_write" on public.profiles
  for all using (false) with check (false);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public, auth as $$
declare
  admin_email constant text := 'pierrejbotha@outlook.com';
begin
  insert into public.profiles (id, email, display_name, role, status)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'display_name', split_part(coalesce(new.email, ''), '@', 1)),
    case when lower(coalesce(new.email, '')) = admin_email then 'admin'::public.profile_role else 'user'::public.profile_role end,
    case when lower(coalesce(new.email, '')) = admin_email then 'approved'::public.access_status else 'pending'::public.access_status end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.approve_access(target_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can approve access.';
  end if;
  update public.profiles
  set status = 'approved', updated_at = now()
  where id = target_user_id and role <> 'admin';
end;
$$;

create or replace function public.reject_access(target_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Only administrators can reject access.';
  end if;
  update public.profiles
  set status = 'rejected', updated_at = now()
  where id = target_user_id and role <> 'admin';
end;
$$;

create table public.app_meta (
  user_id uuid primary key references auth.users(id) on delete cascade,
  initialized boolean not null default false
);

create table public.expenses (
  "expenseId" text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  description text not null,
  category text not null,
  "amountCents" integer not null,
  "paymentMethod" text not null,
  notes text not null default '',
  "paymentId" text
);

create table public.monthly_payments (
  "paymentId" text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  category text not null,
  "iconKey" text,
  "iconDataUrl" text,
  "expectedAmountCents" integer not null,
  "dueDay" integer not null,
  status text not null,
  active boolean not null,
  notes text not null default ''
);

create table public.categories (
  "categoryId" text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  "categoryName" text not null,
  description text not null default '',
  active boolean not null
);

create table public.historical_expenses (
  "recordId" text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  description text not null,
  category text not null,
  "amountCents" integer not null,
  "paymentMethod" text not null,
  "paymentId" text,
  notes text not null default ''
);

create table public.reward_purchases (
  "purchaseId" text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date text not null,
  category text not null,
  "amountCents" integer not null,
  notes text not null default ''
);

create table public.monthly_payment_checks (
  key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  "monthKey" text not null,
  "paymentId" text not null,
  paid boolean not null
);

alter table public.app_meta enable row level security;
alter table public.expenses enable row level security;
alter table public.monthly_payments enable row level security;
alter table public.categories enable row level security;
alter table public.historical_expenses enable row level security;
alter table public.reward_purchases enable row level security;
alter table public.monthly_payment_checks enable row level security;

create policy "app_meta_owner" on public.app_meta
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "expenses_owner" on public.expenses
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());

create policy "monthly_payments_owner" on public.monthly_payments
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());

create policy "categories_owner" on public.categories
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());

create policy "historical_expenses_owner" on public.historical_expenses
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());

create policy "reward_purchases_owner" on public.reward_purchases
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());

create policy "monthly_payment_checks_owner" on public.monthly_payment_checks
  for all using (user_id = auth.uid() and public.is_approved()) with check (user_id = auth.uid() and public.is_approved());
