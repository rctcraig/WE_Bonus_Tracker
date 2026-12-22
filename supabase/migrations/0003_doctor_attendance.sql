-- Doctor roster and per-doctor attendance.
--
-- Until now a scheduled day stored only a doctor headcount. This adds who:
-- a roster (doctors, with contracted days per year in doctor_contracts) and one
-- doctor_days row per doctor per day, holding what was scheduled in Setup and
-- what was actually worked once confirmed at production entry.
--
-- schedule_days.doctors stays the number every forecast reads; triggers keep it
-- equal to the per-doctor rows whenever a day has any. Months planned by count
-- only (everything before this) are untouched.
--
-- Per-doctor rows are visible to admins and office managers, and to the doctor
-- they belong to once a login is linked (doctors.user_id).
--
-- Additive and safe to run before the app code that reads it is deployed.

create table if not exists doctors (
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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, short_name),
  unique (id, practice_id),
  check (first_day is null or last_day is null or first_day <= last_day)
);

create table if not exists doctor_contracts (
  doctor_id uuid not null references doctors(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  contracted_days numeric(5, 1) not null check (contracted_days >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (doctor_id, year)
);

-- One row per doctor per day. scheduled is the plan from Setup; worked stays
-- null until the day's attendance is confirmed at production entry.
create table if not exists doctor_days (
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

create index if not exists doctor_days_practice_date_idx
  on doctor_days (practice_id, work_date);

alter table month_plans
  add column if not exists tracks_doctors boolean not null default false;

alter table schedule_days
  add column if not exists attendance_confirmed_at timestamptz,
  add column if not exists attendance_confirmed_by uuid references profiles(user_id);

comment on table doctor_days is
  'Per-doctor attendance: scheduled in Setup, worked once confirmed at entry.';
comment on column month_plans.tracks_doctors is
  'True when the month is planned doctor by doctor rather than by headcount.';

drop trigger if exists doctors_touch_updated_at on doctors;
create trigger doctors_touch_updated_at
before update on doctors
for each row execute function touch_updated_at();

drop trigger if exists doctor_contracts_touch_updated_at on doctor_contracts;
create trigger doctor_contracts_touch_updated_at
before update on doctor_contracts
for each row execute function touch_updated_at();

drop trigger if exists doctor_days_touch_updated_at on doctor_days;
create trigger doctor_days_touch_updated_at
before update on doctor_days
for each row execute function touch_updated_at();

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

drop trigger if exists schedule_days_doctor_count on schedule_days;
create trigger schedule_days_doctor_count
before insert or update on schedule_days
for each row execute function schedule_days_apply_doctor_count();

drop trigger if exists doctor_days_sync_schedule_day on doctor_days;
create trigger doctor_days_sync_schedule_day
after insert or update or delete on doctor_days
for each row execute function doctor_days_sync_schedule_day();

alter table doctors enable row level security;
alter table doctor_contracts enable row level security;
alter table doctor_days enable row level security;

grant select, insert, update, delete on doctors, doctor_contracts, doctor_days to authenticated;
grant all on doctors, doctor_contracts, doctor_days to service_role;

drop policy if exists "Doctors visible to managers and to the doctor" on doctors;
drop policy if exists "Managers maintain doctors" on doctors;
drop policy if exists "Contracts visible to managers and to the doctor" on doctor_contracts;
drop policy if exists "Managers maintain contracts" on doctor_contracts;
drop policy if exists "Doctor days visible to managers and to the doctor" on doctor_days;
drop policy if exists "Managers maintain open doctor days" on doctor_days;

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
