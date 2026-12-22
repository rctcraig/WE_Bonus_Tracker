-- Goal locking and the goal-adjustment log.
--
-- Additive and safe to run before the app code that reads it is deployed.

-- A year's goals are locked once agreed. From then on the stored monthly goals
-- (monthly_goals.s1p_goal and master_goals.amount) are the original budget and
-- never change; every later change is an adjustment row with a reason. The
-- goal in force is the original plus its adjustments.
create table if not exists goal_locks (
  practice_id uuid not null references practices(id) on delete cascade,
  year integer not null check (year between 2000 and 2100),
  locked_at timestamptz not null default now(),
  locked_by uuid references profiles(user_id),
  primary key (practice_id, year)
);

create table if not exists goal_adjustments (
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

create index if not exists goal_adjustments_practice_month_idx
  on goal_adjustments (practice_id, month);

grant select, insert, update, delete on goal_locks, goal_adjustments to authenticated;
grant all on goal_locks, goal_adjustments to service_role;

drop policy if exists "Goal locks readable inside practice" on goal_locks;
drop policy if exists "Managers lock goals" on goal_locks;
drop policy if exists "Admins unlock goals" on goal_locks;
drop policy if exists "Goal adjustments readable by basis" on goal_adjustments;
drop policy if exists "Managers record adjustments on open months" on goal_adjustments;

alter table goal_locks enable row level security;
alter table goal_adjustments enable row level security;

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
