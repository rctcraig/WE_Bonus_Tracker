-- The budget's production per doctor-day, one row per year.
--
-- Both 2027 budgets are built on the same rates (the 2026 averages plus 6.5%)
-- and differ only in how many doctor-days they assume. Storing the rates lets
-- Insights split any variance into "days worked" and "production per day".
--
-- Additive and safe to run before the app code that reads it is deployed.

create table if not exists budget_years (
  id uuid primary key default gen_random_uuid(),
  practice_id uuid not null references practices(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  target_mth_doctor_day numeric(10, 2) not null check (target_mth_doctor_day > 0),
  target_friday_doctor_day numeric(10, 2) not null check (target_friday_doctor_day >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (practice_id, year)
);

comment on table budget_years is
  'Budgeted production per doctor-day for a year, used to split variance into days and productivity.';

drop trigger if exists budget_years_touch_updated_at on budget_years;
create trigger budget_years_touch_updated_at
before update on budget_years
for each row execute function touch_updated_at();

alter table budget_years enable row level security;

grant select, insert, update, delete on budget_years to authenticated;
grant all on budget_years to service_role;

-- Budget assumptions sit with the master budget: managers and doctors.
drop policy if exists "Budget years readable by managers and doctors" on budget_years;
create policy "Budget years readable by managers and doctors"
on budget_years for select
using (
  can_view_master_goals()
  and practice_id = current_user_practice_id()
);

drop policy if exists "Managers maintain budget years" on budget_years;
create policy "Managers maintain budget years"
on budget_years for all
using (can_manage() and practice_id = current_user_practice_id())
with check (can_manage() and practice_id = current_user_practice_id());
