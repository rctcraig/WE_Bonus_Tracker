-- Official production per doctor per month, from S1P's doctor production
-- report (adjusted production).
--
-- An admin enters these once S1P publishes a month's final figures. They are
-- the figures a doctor's "My numbers" page is built on: this year against last,
-- streaks, records and targets.
--
-- Unlike the private_* tables, these are the practice's own records, so the
-- admin who enters them can read every doctor's. A doctor can read only their
-- own. Office managers and other roles cannot read them at all.
--
-- Additive and safe to run before the app code that reads it is deployed.

create table if not exists doctor_monthly_production (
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

create index if not exists doctor_monthly_production_practice_month_idx
  on doctor_monthly_production (practice_id, month);

drop trigger if exists doctor_monthly_production_touch_updated_at on doctor_monthly_production;
create trigger doctor_monthly_production_touch_updated_at
before update on doctor_monthly_production
for each row execute function touch_updated_at();

alter table doctor_monthly_production enable row level security;

grant select, insert, update, delete on doctor_monthly_production to authenticated;
grant all on doctor_monthly_production to service_role;

drop policy if exists "Official production visible to admins and to the doctor" on doctor_monthly_production;
drop policy if exists "Admins maintain official production" on doctor_monthly_production;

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
