create extension if not exists pgcrypto;

create type app_role as enum (
  'admin',
  'manager',
  'doctor',
  'leadership',
  'staff'
);

create type day_type as enum ('mth', 'friday');
create type profitability_status as enum ('unknown', 'favorable', 'unfavorable');
create type drive_for_nine_result as enum (
  'not_active',
  'not_qualified',
  'qualified_pending',
  'won',
  'not_selected'
);

create table practices (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  practice_id uuid not null references practices(id) on delete cascade,
  full_name text not null,
  role app_role not null default 'staff',
  notifications_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table monthly_goals (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null,
  s1p_goal numeric(12, 2) not null check (s1p_goal >= 0),
  historical_adjusted_actual numeric(12, 2),
  official_s1p_actual numeric(12, 2),
  closed boolean not null default false,
  profitability_status profitability_status not null default 'unknown',
  close_note text,
  closed_at timestamptz,
  closed_by uuid references profiles(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, month)
);

-- S1P's board budget per month (the "master goal"). Kept out of monthly_goals
-- so row level security can hide it from staff sessions; monthly_goals.s1p_goal
-- remains the goal the staff bonus is paid on.
create table master_goals (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, month)
);

-- The budget's production per doctor-day for a year. Both budgets share these
-- rates and differ only in days, which is what lets Insights split variance
-- into days worked and production per day.
create table budget_years (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  target_mth_doctor_day numeric(10, 2) not null check (target_mth_doctor_day > 0),
  target_friday_doctor_day numeric(10, 2) not null check (target_friday_doctor_day >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, year)
);

create table month_plans (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null,
  avg_mth_doctor_day numeric(10, 2) not null default 10800,
  avg_friday_doctor_day numeric(10, 2) not null default 5500,
  planned_workday_count integer not null check (planned_workday_count >= 0),
  -- True when the month is planned doctor by doctor rather than by headcount.
  tracks_doctors boolean not null default false,
  setup_locked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, month)
);

create table schedule_days (
  id uuid primary key default gen_random_uuid(),
  month_plan_id uuid not null references month_plans(id) on delete cascade,
  work_date date not null,
  day_type day_type not null,
  doctors numeric(4, 1) not null check (doctors >= 0),
  original_doctors numeric(4, 1) not null check (original_doctors >= 0),
  change_reason text,
  attendance_confirmed_at timestamptz,
  attendance_confirmed_by uuid references profiles(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (month_plan_id, work_date)
);

-- Doctor roster and per-doctor attendance. schedule_days.doctors stays the
-- headcount every forecast reads; triggers below keep it equal to the
-- per-doctor rows whenever a day has any.
create table doctors (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  full_name text not null,
  short_name text not null,
  sort_order integer not null default 0,
  first_day date,
  last_day date,
  usual_mon numeric(2, 1) not null default 1 check (usual_mon in (0, 0.5, 1)),
  usual_tue numeric(2, 1) not null default 1 check (usual_tue in (0, 0.5, 1)),
  usual_wed numeric(2, 1) not null default 1 check (usual_wed in (0, 0.5, 1)),
  usual_thu numeric(2, 1) not null default 1 check (usual_thu in (0, 0.5, 1)),
  usual_fri numeric(2, 1) not null default 0 check (usual_fri in (0, 0.5, 1)),
  user_id uuid unique references profiles(user_id) on delete set null,
  -- Lets the linked login keep private production figures ("My numbers").
  personal_tracking_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, short_name),
  unique (id, practice_id),
  check (first_day is null or last_day is null or first_day <= last_day)
);

create table doctor_contracts (
  doctor_id uuid not null references doctors(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  contracted_days numeric(5, 1) not null check (contracted_days >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (doctor_id, year)
);

-- One row per doctor per day. scheduled is the plan from Setup; worked stays
-- null until the day's attendance is confirmed at production entry.
create table doctor_days (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null,
  doctor_id uuid not null,
  work_date date not null,
  scheduled numeric(2, 1) not null default 0 check (scheduled in (0, 0.5, 1)),
  worked numeric(2, 1) check (worked is null or worked in (0, 0.5, 1)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (doctor_id, work_date),
  foreign key (doctor_id, practice_id)
    references doctors(id, practice_id) on delete cascade
);

create index doctor_days_practice_date_idx
  on doctor_days (practice_id, work_date);

-- Official adjusted production per doctor per month, from S1P's doctor
-- production report. An admin enters these once a month is final; they are the
-- practice's own records, so the admin can read every doctor's and a doctor
-- can read only their own. "My numbers" is built on them.
create table doctor_monthly_production (
  doctor_id uuid not null,
  practice_id uuid not null,
  month date not null check (extract(day from month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  entered_by uuid references profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (doctor_id, month),
  foreign key (doctor_id, practice_id)
    references doctors(id, practice_id) on delete cascade
);

create index doctor_monthly_production_practice_month_idx
  on doctor_monthly_production (practice_id, month);


-- A doctor's own production figures and personal goals. Rows belong to the
-- login that entered them (user_id), not to the roster record, so relinking a
-- doctor to another login can never hand one person's numbers to someone else.
create table private_daily_production (
  user_id uuid not null references profiles(user_id) on delete cascade,
  work_date date not null,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, work_date)
);

-- An optional month total (from the doctor's scorecard) that takes the place
-- of the sum of daily figures for that month.
create table private_monthly_production (
  user_id uuid not null references profiles(user_id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);

create table private_goals (
  user_id uuid not null references profiles(user_id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  staff_goal numeric(12, 2) check (staff_goal is null or staff_goal >= 0),
  master_goal numeric(12, 2) check (master_goal is null or master_goal >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, year)
);

-- A year's goals are locked once agreed. From then on the stored monthly goals
-- (monthly_goals.s1p_goal and master_goals.amount) are the original budget and
-- never change; every later change is an adjustment row with a reason. The
-- goal in force is the original plus its adjustments.
create table goal_locks (
  practice_id uuid not null references practices(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  locked_at timestamptz not null default now(),
  locked_by uuid references profiles(user_id),
  primary key (practice_id, year)
);

create table goal_adjustments (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  basis text not null check (basis in ('staff', 'master')),
  -- Signed change to that month's goal.
  amount numeric(12, 2) not null check (amount <> 0),
  kind text not null check (
    kind in ('associate_step_up', 'contract_change', 'correction', 'other')
  ),
  reason text not null check (length(btrim(reason)) > 0),
  created_by uuid references profiles(user_id),
  created_at timestamptz not null default now()
);

create index goal_adjustments_practice_month_idx
  on goal_adjustments (practice_id, month);

create table production_entries (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  work_date date not null,
  total_production numeric(12, 2) not null check (total_production >= 0),
  credit_adjustments numeric(12, 2) not null default 0 check (credit_adjustments >= 0),
  adjusted_production numeric(12, 2) generated always as
    (total_production - credit_adjustments) stored,
  note text,
  entered_by uuid references profiles(user_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, work_date)
);

create table bonus_tiers (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  threshold_pct numeric(6, 2) not null,
  amount numeric(10, 2) not null,
  created_at timestamptz not null default now(),
  unique (practice_id, threshold_pct)
);

create table drive_for_nine_campaigns (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null,
  active boolean not null default false,
  qualification_pct numeric(6, 2) not null default 115,
  result drive_for_nine_result not null default 'not_active',
  official_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, month)
);

create table notification_settings (
  practice_id uuid primary key references practices(id) on delete cascade,
  missing_entry_reminder_time time not null default '12:00',
  monday_summary_time time not null default '08:00',
  notify_staff boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(user_id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create table audit_events (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  actor_user_id uuid references profiles(user_id),
  event_type text not null,
  table_name text not null,
  record_id uuid,
  reason text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create or replace function touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger profiles_touch_updated_at
before update on profiles
for each row execute function touch_updated_at();

create trigger monthly_goals_touch_updated_at
before update on monthly_goals
for each row execute function touch_updated_at();

create trigger master_goals_touch_updated_at
before update on master_goals
for each row execute function touch_updated_at();

create trigger budget_years_touch_updated_at
before update on budget_years
for each row execute function touch_updated_at();

create trigger month_plans_touch_updated_at
before update on month_plans
for each row execute function touch_updated_at();

create trigger schedule_days_touch_updated_at
before update on schedule_days
for each row execute function touch_updated_at();

create trigger doctors_touch_updated_at
before update on doctors
for each row execute function touch_updated_at();

create trigger doctor_contracts_touch_updated_at
before update on doctor_contracts
for each row execute function touch_updated_at();

create trigger doctor_days_touch_updated_at
before update on doctor_days
for each row execute function touch_updated_at();

create trigger doctor_monthly_production_touch_updated_at
before update on doctor_monthly_production
for each row execute function touch_updated_at();

create trigger private_daily_production_touch_updated_at
before update on private_daily_production
for each row execute function touch_updated_at();

create trigger private_monthly_production_touch_updated_at
before update on private_monthly_production
for each row execute function touch_updated_at();

create trigger private_goals_touch_updated_at
before update on private_goals
for each row execute function touch_updated_at();

create trigger production_entries_touch_updated_at
before update on production_entries
for each row execute function touch_updated_at();

create trigger drive_for_nine_campaigns_touch_updated_at
before update on drive_for_nine_campaigns
for each row execute function touch_updated_at();

alter table practices enable row level security;
alter table profiles enable row level security;
alter table monthly_goals enable row level security;
alter table master_goals enable row level security;
alter table budget_years enable row level security;
alter table month_plans enable row level security;
alter table schedule_days enable row level security;
alter table doctors enable row level security;
alter table doctor_contracts enable row level security;
alter table doctor_days enable row level security;
alter table doctor_monthly_production enable row level security;
alter table goal_locks enable row level security;
alter table goal_adjustments enable row level security;
alter table production_entries enable row level security;
alter table bonus_tiers enable row level security;
alter table drive_for_nine_campaigns enable row level security;
alter table notification_settings enable row level security;
alter table push_subscriptions enable row level security;
alter table audit_events enable row level security;

create or replace function current_user_practice_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select practice_id from profiles where user_id = auth.uid()
$$;

create or replace function current_user_role()
returns app_role
language sql
security definer
set search_path = public
stable
as $$
  select role from profiles where user_id = auth.uid()
$$;

create or replace function can_manage()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select current_user_role() in ('admin', 'manager')
$$;

create or replace function is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select current_user_role() = 'admin'
$$;

create or replace function can_view_master_goals()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select current_user_role() in ('admin', 'manager', 'doctor')
$$;

create or replace function is_month_open(p_practice_id uuid, p_date date)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from monthly_goals g
    where g.practice_id = p_practice_id
      and g.month = date_trunc('month', p_date)::date
      and not g.closed
  )
$$;

create or replace function current_user_doctor_id()
returns uuid
language sql
security definer
set search_path = public
stable
as $$
  select id from doctors where user_id = auth.uid()
$$;

-- Doctor headcount for a day from its per-doctor rows: what was worked once
-- confirmed, otherwise what is scheduled. Null when the day has no doctor rows
-- (months planned by count only).
create or replace function doctor_day_count(p_practice_id uuid, p_work_date date)
returns numeric
language sql
security definer
set search_path = public
stable
as $$
  select sum(coalesce(worked, scheduled))
  from doctor_days
  where practice_id = p_practice_id
    and work_date = p_work_date
$$;

-- schedule_days.doctors feeds every forecast. Whenever a day has per-doctor
-- rows, the stored count is overwritten from them, so the two cannot drift no
-- matter which code path writes.
create or replace function schedule_days_apply_doctor_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count numeric;
begin
  select doctor_day_count(mp.practice_id, new.work_date)
  into v_count
  from month_plans mp
  where mp.id = new.month_plan_id;

  if v_count is not null then
    new.doctors := v_count;
  end if;

  return new;
end;
$$;

create or replace function doctor_days_sync_schedule_day()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op in ('INSERT', 'UPDATE') then
    update schedule_days sd
    set doctors = coalesce(doctor_day_count(new.practice_id, new.work_date), 0)
    from month_plans mp
    where mp.id = sd.month_plan_id
      and mp.practice_id = new.practice_id
      and sd.work_date = new.work_date;
  end if;

  if tg_op = 'DELETE'
    or (tg_op = 'UPDATE' and (old.work_date <> new.work_date or old.practice_id <> new.practice_id))
  then
    update schedule_days sd
    set doctors = coalesce(doctor_day_count(old.practice_id, old.work_date), 0)
    from month_plans mp
    where mp.id = sd.month_plan_id
      and mp.practice_id = old.practice_id
      and sd.work_date = old.work_date;
  end if;

  return null;
end;
$$;

create trigger schedule_days_doctor_count
before insert or update on schedule_days
for each row execute function schedule_days_apply_doctor_count();

create trigger doctor_days_sync_schedule_day
after insert or update or delete on doctor_days
for each row execute function doctor_days_sync_schedule_day();

create policy "Users can read their practice"
on practices for select
using (id = current_user_practice_id());

create policy "Profiles are visible inside practice"
on profiles for select
using (practice_id = current_user_practice_id());

create policy "Admins manage profiles"
on profiles for all
using (is_admin() and practice_id = current_user_practice_id())
with check (is_admin() and practice_id = current_user_practice_id());

create policy "Practice data is readable inside practice"
on monthly_goals for select
using (practice_id = current_user_practice_id());

-- Closed months are frozen for user sessions; the app's service-role server
-- actions handle close/reopen so those transitions stay audited.
create policy "Managers maintain open monthly goals"
on monthly_goals for all
using (
  can_manage()
  and practice_id = current_user_practice_id()
  and not closed
)
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and not closed
);

create policy "Master goals readable by managers and doctors"
on master_goals for select
using (
  can_view_master_goals()
  and practice_id = current_user_practice_id()
);

create policy "Managers maintain open master goals"
on master_goals for all
using (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, month)
)
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, month)
);

create policy "Budget years readable by managers and doctors"
on budget_years for select
using (
  can_view_master_goals()
  and practice_id = current_user_practice_id()
);

create policy "Managers maintain budget years"
on budget_years for all
using (can_manage() and practice_id = current_user_practice_id())
with check (can_manage() and practice_id = current_user_practice_id());

create policy "Practice plans readable inside practice"
on month_plans for select
using (practice_id = current_user_practice_id());

create policy "Managers maintain plans"
on month_plans for all
using (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, month)
)
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, month)
);

create policy "Schedule days readable through own practice"
on schedule_days for select
using (
  exists (
    select 1
    from month_plans mp
    where mp.id = schedule_days.month_plan_id
      and mp.practice_id = current_user_practice_id()
  )
);

create policy "Managers maintain schedule days"
on schedule_days for all
using (
  can_manage()
  and exists (
    select 1
    from month_plans mp
    where mp.id = schedule_days.month_plan_id
      and mp.practice_id = current_user_practice_id()
      and is_month_open(mp.practice_id, mp.month)
  )
)
with check (
  can_manage()
  and exists (
    select 1
    from month_plans mp
    where mp.id = schedule_days.month_plan_id
      and mp.practice_id = current_user_practice_id()
      and is_month_open(mp.practice_id, mp.month)
  )
);

create policy "Doctors visible to managers and to the doctor"
on doctors for select
using (
  practice_id = current_user_practice_id()
  and (can_manage() or user_id = auth.uid())
);

create policy "Managers maintain doctors"
on doctors for all
using (can_manage() and practice_id = current_user_practice_id())
with check (can_manage() and practice_id = current_user_practice_id());

create policy "Contracts visible to managers and to the doctor"
on doctor_contracts for select
using (
  exists (
    select 1
    from doctors d
    where d.id = doctor_contracts.doctor_id
      and d.practice_id = current_user_practice_id()
      and (can_manage() or d.user_id = auth.uid())
  )
);

create policy "Managers maintain contracts"
on doctor_contracts for all
using (
  can_manage()
  and exists (
    select 1
    from doctors d
    where d.id = doctor_contracts.doctor_id
      and d.practice_id = current_user_practice_id()
  )
)
with check (
  can_manage()
  and exists (
    select 1
    from doctors d
    where d.id = doctor_contracts.doctor_id
      and d.practice_id = current_user_practice_id()
  )
);

create policy "Doctor days visible to managers and to the doctor"
on doctor_days for select
using (
  practice_id = current_user_practice_id()
  and (can_manage() or doctor_id = current_user_doctor_id())
);

-- Same close lock as production: a closed month is frozen for user sessions.
create policy "Managers maintain open doctor days"
on doctor_days for all
using (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, work_date)
)
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, work_date)
);

create policy "Official production visible to admins and to the doctor"
on doctor_monthly_production for select
using (
  practice_id = current_user_practice_id()
  and (is_admin() or doctor_id = current_user_doctor_id())
);

create policy "Admins maintain official production"
on doctor_monthly_production for all
using (is_admin() and practice_id = current_user_practice_id())
with check (is_admin() and practice_id = current_user_practice_id());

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

create policy "Owner only"
on private_daily_production for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());

create policy "Owner only"
on private_monthly_production for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());

create policy "Owner only"
on private_goals for all
using (user_id = auth.uid() and has_private_numbers())
with check (user_id = auth.uid() and has_private_numbers());

create policy "Goal locks readable inside practice"
on goal_locks for select
using (practice_id = current_user_practice_id());

create policy "Managers lock goals"
on goal_locks for insert
with check (can_manage() and practice_id = current_user_practice_id());

create policy "Admins unlock goals"
on goal_locks for delete
using (is_admin() and practice_id = current_user_practice_id());

-- Staff-goal adjustments are visible to everyone who can see the staff goal;
-- master-budget adjustments only to those who can see the master budget.
create policy "Goal adjustments readable by basis"
on goal_adjustments for select
using (
  practice_id = current_user_practice_id()
  and (basis = 'staff' or can_view_master_goals())
);

-- Append-only: there is no update or delete policy, so a user session can add
-- an adjustment to an open month but never rewrite or remove one.
create policy "Managers record adjustments on open months"
on goal_adjustments for insert
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, month)
);

create policy "Production readable inside practice"
on production_entries for select
using (practice_id = current_user_practice_id());

create policy "Managers maintain production"
on production_entries for all
using (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, work_date)
)
with check (
  can_manage()
  and practice_id = current_user_practice_id()
  and is_month_open(practice_id, work_date)
);

create policy "Bonus tiers readable inside practice"
on bonus_tiers for select
using (practice_id = current_user_practice_id());

create policy "Admins maintain bonus tiers"
on bonus_tiers for all
using (is_admin() and practice_id = current_user_practice_id())
with check (is_admin() and practice_id = current_user_practice_id());

create policy "Drive campaigns readable inside practice"
on drive_for_nine_campaigns for select
using (practice_id = current_user_practice_id());

create policy "Managers maintain drive campaigns"
on drive_for_nine_campaigns for all
using (can_manage() and practice_id = current_user_practice_id())
with check (can_manage() and practice_id = current_user_practice_id());

create policy "Notification settings readable inside practice"
on notification_settings for select
using (practice_id = current_user_practice_id());

create policy "Admins maintain notification settings"
on notification_settings for all
using (is_admin() and practice_id = current_user_practice_id())
with check (is_admin() and practice_id = current_user_practice_id());

create policy "Users manage own push subscriptions"
on push_subscriptions for all
using (user_id = auth.uid())
with check (user_id = auth.uid());

create policy "Audit events visible to managers"
on audit_events for select
using (can_manage() and practice_id = current_user_practice_id());

create policy "Audit events inserted by managers"
on audit_events for insert
with check (can_manage() and practice_id = current_user_practice_id());
