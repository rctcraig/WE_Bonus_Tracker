-- Two goals per month, starting with the 2027 budget.
--
-- monthly_goals.s1p_goal stays the goal the staff bonus is paid on (the "staff
-- goal" in the app). For 2027 that is the practice's contracted-days budget,
-- which S1P accepted for the staff bonus. S1P's own board budget (the "master
-- goal") is tracked alongside it and never drives the bonus.
--
-- The master goal lives in its own table rather than as a column on
-- monthly_goals because every practice user can read monthly_goals, and row
-- level security cannot hide a single column. Here staff sessions get no rows.
--
-- Additive and safe to run before the app code that reads it is deployed.

create table if not exists master_goals (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  month date not null,
  amount numeric(12, 2) not null check (amount >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, month)
);

comment on table master_goals is
  'S1P board budget per month. Tracked next to the staff goal; never used for the bonus.';
comment on column monthly_goals.s1p_goal is
  'Staff goal: the monthly goal the staff bonus is paid on.';

drop trigger if exists master_goals_touch_updated_at on master_goals;
create trigger master_goals_touch_updated_at
before update on master_goals
for each row execute function touch_updated_at();

alter table master_goals enable row level security;

grant select, insert, update, delete on master_goals to authenticated;
grant all on master_goals to service_role;

create or replace function can_view_master_goals()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select current_user_role() in ('admin', 'manager', 'doctor')
$$;

drop policy if exists "Master goals readable by managers and doctors" on master_goals;
create policy "Master goals readable by managers and doctors"
on master_goals for select
using (
  can_view_master_goals()
  and practice_id = current_user_practice_id()
);

-- Same close lock as the staff goal: a closed month is frozen for user
-- sessions.
drop policy if exists "Managers maintain open master goals" on master_goals;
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
