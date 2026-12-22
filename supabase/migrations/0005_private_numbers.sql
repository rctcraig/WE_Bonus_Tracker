-- "My numbers": a doctor's private production figures.
--
-- An admin links a doctor to a login (doctors.user_id) and switches personal
-- tracking on. That doctor can then record their own production and personal
-- goals, which only they can read.
--
-- Additive and safe to run before the app code that reads it is deployed.

alter table doctors
  add column if not exists personal_tracking_enabled boolean not null default false;

-- A doctor's own production figures and personal goals. Rows belong to the
-- login that entered them (user_id), not to the roster record, so relinking a
-- doctor to another login can never hand one person's numbers to someone else.
create table if not exists private_daily_production (
  user_id uuid not null references profiles(user_id) on delete cascade,
  work_date date not null,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, work_date)
);

-- An optional month total (from the doctor's scorecard) that takes the place
-- of the sum of daily figures for that month.
create table if not exists private_monthly_production (
  user_id uuid not null references profiles(user_id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

create table if not exists private_goals (
  user_id uuid not null references profiles(user_id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  staff_goal numeric(12, 2) check (staff_goal is null or staff_goal >= 0),
  master_goal numeric(12, 2) check (master_goal is null or master_goal >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);

drop trigger if exists private_daily_production_touch_updated_at on private_daily_production;
create trigger private_daily_production_touch_updated_at
before update on private_daily_production
for each row execute function touch_updated_at();

drop trigger if exists private_monthly_production_touch_updated_at on private_monthly_production;
create trigger private_monthly_production_touch_updated_at
before update on private_monthly_production
for each row execute function touch_updated_at();

drop trigger if exists private_goals_touch_updated_at on private_goals;
create trigger private_goals_touch_updated_at
before update on private_goals
for each row execute function touch_updated_at();

-- True when the signed-in user is linked to a doctor who has personal tracking
-- switched on.
create or replace function has_private_numbers()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from doctors
    where user_id = auth.uid()
      and personal_tracking_enabled
  )
$$;

alter table private_daily_production enable row level security;
alter table private_monthly_production enable row level security;
alter table private_goals enable row level security;

-- The app's service-role key bypasses row level security, so it is denied
-- these tables outright: server code can only reach them through the signed-in
-- user's own session, where the policies below apply. (The database owner can
-- still read them from the SQL console; nothing in the app can.)
revoke all on private_daily_production, private_monthly_production, private_goals
  from public, anon, authenticated, service_role;
grant select, insert, update, delete
  on private_daily_production, private_monthly_production, private_goals
  to authenticated;

drop policy if exists "Owner only" on private_daily_production;
create policy "Owner only"
on private_daily_production for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());

drop policy if exists "Owner only" on private_monthly_production;
create policy "Owner only"
on private_monthly_production for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());

drop policy if exists "Owner only" on private_goals;
create policy "Owner only"
on private_goals for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());
