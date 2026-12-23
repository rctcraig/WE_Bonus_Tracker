# WE Bonus Tracker

Internal PWA for Wichita Endodontics leadership to track adjusted production,
quarterly staff bonus progress, and Drive for Nine qualification status.

## Stack

- Next.js App Router
- TypeScript
- Tailwind CSS
- Supabase Postgres/Auth
- PWA manifest and service worker

## Local Development

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Supabase Setup

Create a Supabase project, then copy `.env.example` to `.env.local` and fill in:

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
NEXT_PUBLIC_APP_URL=http://localhost:3000
```

Run the SQL files in order:

```text
supabase/schema.sql
supabase/seed.sql
```

The seed file creates Wichita Endodontics, 2026 S1P revenue goals, bonus tiers,
April Drive for Nine result, May schedule capacity, and May production entries
imported from the workbook.

## Security Setup

Access is invite-only through Supabase Auth. Set these in Supabase before sending
production invites:

- Authentication > URL Configuration > Site URL: your Vercel production URL
- Authentication > URL Configuration > Redirect URLs: add
  `https://your-vercel-domain/auth/set-password`
- Authentication > Providers > Email > Email OTP Expiration: `86400` seconds
  for a 24-hour invite/password setup link

Roles:

- Admin: can invite office managers, doctors, leadership, and staff; can save
  production entries
- Office Manager: can invite doctors, leadership, and staff; can save production
  entries
- Doctor: can view all tracker pages
- Leadership: can view all tracker pages
- Staff: reserved for future staff access

Admins and office managers can resend expired setup links from the Admin user
table. Signed-in users can change their own password from Account.

## Push Notifications

The app can send a midday "no production entered yet" reminder on workdays and
a Monday morning month-status summary. Without the env vars below the app runs
normally and the Account page explains that notifications are not configured.

1. Generate a VAPID key pair once:

   ```bash
   npx web-push generate-vapid-keys
   ```

2. Add to the environment (Vercel project settings and `.env.local`):

   ```bash
   NEXT_PUBLIC_VAPID_PUBLIC_KEY=   # public key from step 1
   VAPID_PRIVATE_KEY=              # private key from step 1
   VAPID_SUBJECT=mailto:you@example.com
   CRON_SECRET=                    # any long random string
   ```

3. Deploy. `vercel.json` schedules `/api/cron/notifications` hourly; Vercel
   automatically sends `Authorization: Bearer $CRON_SECRET` to cron routes.
   Each run compares the practice's `notification_settings` times (defaults:
   reminder at 12:00, Monday summary at 08:00, both America/Chicago) against
   the current hour, so daylight saving needs no cron changes.

4. Each user enables notifications per device from Account > Notifications
   (on iPhone/iPad the app must be added to the Home Screen first) and can
   send themselves a test notification from the same card.

Recipients are practice users with `notifications_enabled` on their profile;
staff are excluded unless `notification_settings.notify_staff` is true.

## Two Goals

From 2027 each month carries two goals:

- **Staff goal** (`monthly_goals.s1p_goal`): the goal the staff bonus, quarter
  tiers and Drive for Nine are measured against.
- **Master goal** (`master_goals.amount`): S1P's board budget. Tracked beside
  the staff goal on Insights and on the dashboard; never used for the bonus.

Admins and office managers enter both in Setup. The master goal is visible to
admins, office managers and doctors only: the server leaves it out for other
roles, and row level security on `master_goals` blocks them at the database.

Existing databases need `supabase/migrations/0002_master_goals.sql` applied
before this version is deployed.

## Locked Goals and Adjustments

Once a year's twelve monthly goals are agreed, an admin or office manager
locks them from History. From then on:

- The stored goals (`monthly_goals.s1p_goal`, `master_goals.amount`) are the
  original budget and Setup can no longer change them.
- Changes are recorded on History as adjustments: an amount per month over a
  range of open months, on the staff goal, the master goal or both, with a
  kind (associate step-up, contract-day change, correction, other) and a
  reason. Rows in `goal_adjustments` are append-only; to undo one, record the
  opposite.
- The goal in force everywhere (bonus tiers, forecasts, Insights, exports) is
  the original plus its adjustments, worked out in `getPracticeData`.
- Only an admin can unlock a year, with a reason.

Staff-goal adjustments are visible to everyone who can see the staff goal;
master-budget adjustments only to roles that can see the master budget.

## Year-End Report

`/year-end` (linked from Insights) reports, for a year: production, doctor-days
worked and production per doctor-day for Monday-Thursday and for Fridays, the
average number of doctors working per day, and how complete the year's records
are. Admins and office managers also see each doctor's confirmed days against
contract. Both tables download as CSV. These are the measured figures the next
budget starts from.

Existing databases need `supabase/migrations/0006_goal_adjustments.sql`
applied before this version is deployed.

## My Numbers

A doctor's own production page: their figures against their own record, next to
the group's. It is built on two kinds of figures.

- **Official monthly figures.** Each doctor's adjusted production for the month
  from S1P's Doctor Production report (Acumen, Show Data set to Proforma). An
  admin enters these once a month is final, in Admin > Doctor production.
- **What the doctor enters (optional).** A figure per day, their own month
  total from their scorecard, and annual personal goals on each budget's basis.
  Daily figures and month totals are a tracking tool for the month in play:
  they show what it takes to finish the month on target. They never count
  toward the year's total, goal progress, comparisons, records or marks. Only
  the official figure does, so a doctor who skips days, or never enters
  anything, still gets the full page once the admin enters the month.

Switching it on: in Admin > Doctors, link the doctor to their login and tick
"My numbers". It works for any role, so an admin who is also a doctor can link
their own login. A "My numbers" page then appears in their menu.

What the page shows, all measured against the doctor's own history:

- **Latest month.** The most recent finished month, with what stands out: best
  month on record, best of that calendar month, the change on the same month
  last year, the current run of months ahead of last year, and the last twelve
  months against the twelve before.
- **Year cards.** Production to date; the change on last year over the months
  both years have a figure for; where the year is on pace to finish; progress
  against the personal goal with the monthly figure needed from here; per day
  worked against the group; days against contract.
- **The month in play.** For the current month, the figures worth beating
  (the same month last year, the best of that calendar month, the average of
  the last twelve months, the month's share of the goal, the best month on
  record) with progress toward each from the daily figures entered so far.
- **Marks for the year.** Three in a row, winning record, record month,
  million mark, past last year, on goal pace: each earned or not, with what is
  left to do, plus the round numbers the running total has passed.
- **Charts.** The running total ahead of or behind the same point last year
  (and behind or ahead of goal pace), and each month with the same month last
  year marked on it. Both answer to the pointer and the arrow keys.
- **Month by month and year by year tables.**

A month with no official figure yet shows what the doctor has entered, marked
as not final, beside the year's total rather than inside it. The calculations
are in `src/lib/my-history.ts` and `src/lib/my-numbers.ts`.

### Entering official figures

Admin > Doctor production (admins only) is a grid of doctors by months for a
year. Type a figure per doctor, or copy one doctor's row from the report and
paste it into the first month it covers. Months that have not happened yet are
locked. The grid totals the doctors for each month and sets that against S1P's
official practice total where the tracker has one; they normally agree within
about half a percent, and a gap over 2% is flagged. A doctor who has left needs
a roster record with a last day for their months to be entered.

### Who can see what

Enforced by the database, not by the screens:

- **What a doctor enters** lives in `private_daily_production`,
  `private_monthly_production` and `private_goals`, keyed by the login that
  entered them. Relinking a roster record to another login cannot hand them
  over. Row level security returns a user only their own rows, and only while
  My numbers is switched on for them. The service-role key is revoked from
  these tables, so server code can reach them only through the signed-in
  user's session (`src/lib/private-numbers.ts` and
  `src/app/my-numbers/actions.ts`). Nothing writes them to the audit log,
  exports or notifications.
- **Official figures** live in `doctor_monthly_production`. Admins can read and
  write every doctor's; a doctor can read only their own; office managers and
  other roles can read none. The change log records that figures were saved
  and for which months, never the figures or whose they were.
- **The average doctor** figure on My numbers is the mean of the doctors'
  official figures for a month, shown only when at least three doctors have
  one, so no doctor can work out another's figure from it. There is no ranking
  or leaderboard.
- The remaining limit: the database owner can read every table from the
  Supabase SQL console. The page tells doctors this.

Existing databases need `supabase/migrations/0005_private_numbers.sql` and
`supabase/migrations/0007_doctor_production.sql` applied before this version is
deployed.

## Days and Productivity

Insights explains the gap to each budget as two effects that add up exactly:

- **Productivity**: production minus what the doctor-days worked would have
  produced at the budget's rate per doctor-day.
- **Days**: doctor-days worked minus the days the goal implies at that rate.

Both budgets share one rate, so there is one productivity effect and a days
effect per budget. Admins and office managers enter the year's budget rates
(Monday-Thursday and Friday production per doctor-day) on Insights; they are
stored in `budget_years`. Doctor-days are counted in Monday-Thursday
equivalents, a Friday weighing the ratio of the two rates.

Insights also lists each doctor's confirmed days against contract pace, for
admins and office managers only.

Existing databases need `supabase/migrations/0004_budget_years.sql` applied
before this version is deployed.

## Doctor Attendance

Months can be planned doctor by doctor instead of by headcount:

1. **Admin > Doctors** holds the roster: each doctor's usual week, first and
   last day, and contracted days per year.
2. **Setup** fills a new month from the usual weeks; tick or untick doctors per
   day for time off and rotations. A month already planned by headcount keeps
   working and can be switched with "Plan this month by doctor".
3. **Entry** shows each day's scheduled doctors already ticked. Saving a new
   day's production confirms who worked; earlier unconfirmed days need an
   explicit Confirm.
4. **History** will not close such a month until every day with production has
   its doctors confirmed, so days worked per doctor are exact at year end.

Each scheduled day still stores one doctor count (`schedule_days.doctors`),
which every forecast reads. Database triggers recalculate it from the
`doctor_days` rows (worked if confirmed, otherwise scheduled) on every write.

Per-doctor rows and contracted days are read only for admins and office
managers; row level security also lets a doctor read their own rows once a
login is linked through `doctors.user_id`.

Existing databases need `supabase/migrations/0003_doctor_attendance.sql`
applied before this version is deployed.

## CSV Exports

The History page offers `Monthly CSV` (goals, actuals, official S1P numbers)
and `Daily entries CSV` (per-day production) downloads for reconciliation. The
monthly file adds master goal columns for roles allowed to see them.

## Verification

```bash
npm run lint
npm run build
```
