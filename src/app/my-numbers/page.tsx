import Link from "next/link";
import { CalendarCheck, Gauge, Target, UserRound } from "lucide-react";
import {
  MyNumbersClient,
  type MyDayRow,
} from "@/app/my-numbers/my-numbers-client";
import { MetricCard } from "@/components/metric-card";
import { StatusBadge } from "@/components/status-badge";
import { requireCurrentProfile } from "@/lib/auth";
import {
  getMonthPlanFromData,
  summarizeMonth,
} from "@/lib/bonus-calculations";
import { doctorDaysForMonth } from "@/lib/budget-bridge";
import { getActiveMonth, getPracticeData } from "@/lib/data";
import { doctorPaces } from "@/lib/doctor-pace";
import { getDoctorDaysForDoctor } from "@/lib/doctors";
import { money, percent } from "@/lib/format";
import { getMyDoctor } from "@/lib/my-doctor";
import {
  buildMyMonths,
  entryDatesForMonth,
  summarizeMyYear,
} from "@/lib/my-numbers";
import { getMyPrivateNumbers } from "@/lib/private-numbers";
import { canViewMasterGoal } from "@/lib/roles";

export const dynamic = "force-dynamic";

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

function oneDecimal(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

export default async function MyNumbersPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; month?: string }>;
}) {
  const profile = await requireCurrentProfile();
  const myDoctor = await getMyDoctor(profile);

  if (!myDoctor?.personalTrackingEnabled) {
    return (
      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <section className="rounded-lg border border-line bg-panel p-8 text-center shadow-sm">
          <h1 className="text-2xl font-semibold text-ink">My numbers</h1>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-6 text-muted">
            This page lets a doctor track their own production privately,
            next to the group&apos;s. It is not switched on for your login. An
            admin or office manager can link your login to your name on the
            doctor roster and turn it on from the Admin page.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex h-11 items-center justify-center rounded-lg bg-ink px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-[#3a332b]"
          >
            Back to the dashboard
          </Link>
        </section>
      </main>
    );
  }

  const showMasterGoal = canViewMasterGoal(profile.role);
  const data = await getPracticeData({ includeMasterGoals: showMasterGoal });
  const params = await searchParams;
  const activeMonth = getActiveMonth(data.monthlyGoals);
  const years = [
    ...new Set(data.monthlyGoals.map((goal) => goal.month.slice(0, 4))),
  ].sort();
  const selectedYear =
    params.year && years.includes(params.year)
      ? params.year
      : activeMonth.slice(0, 4);
  const yearGoals = data.monthlyGoals.filter((goal) =>
    goal.month.startsWith(selectedYear),
  );
  const selectedMonth =
    params.month && yearGoals.some((goal) => goal.month === params.month)
      ? params.month
      : yearGoals.some((goal) => goal.month === activeMonth)
        ? activeMonth
        : (yearGoals.at(-1)?.month ?? activeMonth);
  // The private figures come through this user's own session; the attendance
  // rows are this user's own roster record.
  const [privateNumbers, myDays] = await Promise.all([
    getMyPrivateNumbers(profile.userId, selectedYear),
    getDoctorDaysForDoctor(profile.practiceId, myDoctor.id, selectedYear),
  ]);
  const rows = buildMyMonths(
    yearGoals.map((goal) => {
      const entries = data.productionEntries.filter((entry) =>
        entry.date.startsWith(goal.month),
      );
      const plan = getMonthPlanFromData(data.monthPlans, goal.month);
      const groupDays = doctorDaysForMonth(
        plan,
        entries.map((entry) => entry.date),
        "worked",
      );

      return {
        month: goal.month,
        label: goal.label,
        groupProduction: summarizeMonth(goal, plan, entries).actual,
        groupDoctorDays: groupDays.mth + groupDays.friday,
        staffGoal: goal.staffGoal,
        masterGoal: goal.masterGoal,
        myDays: myDays
          .filter((day) => day.date.startsWith(goal.month))
          .reduce<number>((sum, day) => sum + (day.worked ?? 0), 0),
      };
    }),
    privateNumbers.daily,
    privateNumbers.monthly,
  );
  const summary = summarizeMyYear(rows, privateNumbers.goals);
  const pace = doctorPaces(
    [
      {
        id: myDoctor.id,
        fullName: myDoctor.fullName,
        shortName: myDoctor.shortName,
        sortOrder: 0,
        firstDay: myDoctor.firstDay,
        lastDay: myDoctor.lastDay,
        usualDays: [0, 0, 0, 0, 0],
        contractedDays: myDoctor.contractedDays,
      },
    ],
    myDays,
    selectedYear,
  ).paces[0];
  const dailyByDate = new Map(
    privateNumbers.daily.map((row) => [row.date, row.amount]),
  );
  const myDayByDate = new Map(myDays.map((day) => [day.date, day]));
  const days: MyDayRow[] = entryDatesForMonth(selectedMonth, [
    ...privateNumbers.daily.map((row) => row.date),
    ...myDays
      .filter((day) => (day.worked ?? day.scheduled) > 0)
      .map((day) => day.date),
  ]).map((date) => {
    const day = myDayByDate.get(date);
    const attendance = !day
      ? undefined
      : day.worked !== undefined
        ? day.worked === 1
          ? "Worked"
          : day.worked === 0.5
            ? "Worked a half day"
            : "Out"
        : day.scheduled === 1
          ? "Scheduled"
          : day.scheduled === 0.5
            ? "Scheduled a half day"
            : undefined;

    return { date, amount: dailyByDate.get(date), attendance };
  });
  const perDayGap =
    summary.myPerDay !== undefined && summary.groupPerDoctorDay !== undefined
      ? summary.myPerDay - summary.groupPerDoctorDay
      : undefined;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusBadge tone="good">Private to you</StatusBadge>
            <StatusBadge tone="neutral">{myDoctor.fullName}</StatusBadge>
            {years.length > 1 ? (
              <span className="inline-flex gap-1">
                {years.map((year) => (
                  <Link
                    key={year}
                    href={`/my-numbers?year=${year}`}
                    className={
                      year === selectedYear
                        ? "rounded-lg bg-ink px-2.5 py-1 text-xs font-semibold text-white"
                        : "rounded-lg border border-line bg-panel px-2.5 py-1 text-xs font-semibold text-muted transition hover:bg-background hover:text-ink"
                    }
                  >
                    {year}
                  </Link>
                ))}
              </span>
            ) : null}
          </div>
          <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
            My numbers
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            Your own production for {selectedYear} next to the group&apos;s.
            Only you can see this page.
          </p>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title={`My production ${selectedYear}`}
          value={summary.monthsEntered > 0 ? money(summary.production) : "-"}
          detail={
            summary.monthsEntered > 0
              ? `${summary.monthsEntered} ${
                  summary.monthsEntered === 1 ? "month" : "months"
                } entered, through ${summary.throughLabel}${
                  summary.shareOfGroup !== undefined
                    ? ` · ${percent(summary.shareOfGroup)} of the group`
                    : ""
                }`
              : "Nothing entered yet"
          }
          icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Per day worked"
          value={summary.myPerDay !== undefined ? money(summary.myPerDay) : "-"}
          detail={
            summary.myPerDay === undefined
              ? "Needs production and confirmed days in the same month"
              : perDayGap !== undefined
                ? `${signedMoney(perDayGap)} against the group's ${money(
                    summary.groupPerDoctorDay ?? 0,
                  )} per doctor-day`
                : `Over ${oneDecimal(summary.myDays)} confirmed days`
          }
          icon={<Gauge className="h-4 w-4" aria-hidden="true" />}
          tone={
            perDayGap === undefined ? "neutral" : perDayGap >= 0 ? "good" : "warning"
          }
        />
        <MetricCard
          title="Days against contract"
          value={pace ? oneDecimal(pace.worked) : "0.0"}
          detail={
            pace?.contracted === undefined
              ? "No contracted days entered for this year"
              : pace.difference === undefined
                ? `Contract ${pace.contracted} days · no days confirmed yet`
                : `${pace.difference >= 0 ? "+" : "-"}${oneDecimal(
                    Math.abs(pace.difference),
                  )} against a pace of ${oneDecimal(
                    pace.expectedToDate ?? 0,
                  )} · contract ${pace.contracted}`
          }
          icon={<CalendarCheck className="h-4 w-4" aria-hidden="true" />}
          tone={
            pace?.difference === undefined
              ? "neutral"
              : pace.difference >= 0
                ? "good"
                : "warning"
          }
        />
        <MetricCard
          title="Against my goal"
          value={summary.staffGoal ? percent(summary.staffGoal.pct) : "-"}
          detail={
            summary.staffGoal
              ? `${signedMoney(summary.staffGoal.variance)} to date${
                  summary.masterGoal
                    ? ` · ${percent(summary.masterGoal.pct)} on the master basis`
                    : ""
                }`
              : "Set a goal below to track progress"
          }
          icon={<Target className="h-4 w-4" aria-hidden="true" />}
          tone={
            !summary.staffGoal
              ? "neutral"
              : summary.staffGoal.variance >= 0
                ? "good"
                : "warning"
          }
        />
      </section>

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="border-b border-line p-5">
          <h2 className="text-lg font-semibold text-ink">Month by month</h2>
          <p className="text-sm text-muted">
            Your figures beside the group&apos;s. Days come from the
            practice&apos;s confirmed attendance; the group column is practice
            production per doctor-day worked.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Month</th>
                <th className="px-5 py-3 text-right font-semibold">
                  My production
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  Days worked
                </th>
                <th className="px-5 py-3 text-right font-semibold">Per day</th>
                <th className="px-5 py-3 text-right font-semibold">
                  Group per doctor-day
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  Share of group
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.month} className="border-t border-line">
                  <td className="px-5 py-3 font-medium text-ink">
                    <Link
                      href={`/my-numbers?year=${selectedYear}&month=${row.month}`}
                      className="underline-offset-4 hover:underline"
                    >
                      {row.label}
                    </Link>
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-ink">
                    {row.myProduction === undefined
                      ? "-"
                      : money(row.myProduction)}
                    {row.source ? (
                      <span className="block text-xs text-muted">
                        {row.source === "daily"
                          ? `${row.dailyDaysEntered} daily ${
                              row.dailyDaysEntered === 1 ? "figure" : "figures"
                            }`
                          : "month total"}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-muted">
                    {row.myDays > 0 ? oneDecimal(row.myDays) : "-"}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-ink">
                    {row.myPerDay === undefined ? "-" : money(row.myPerDay)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-muted">
                    {row.groupPerDoctorDay === undefined
                      ? "-"
                      : money(row.groupPerDoctorDay)}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-muted">
                    {row.shareOfGroup === undefined
                      ? "-"
                      : percent(row.shareOfGroup)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <MyNumbersClient
        // Remount per month so the inputs always show that month's figures.
        key={`${selectedYear}-${selectedMonth}`}
        year={selectedYear}
        month={selectedMonth}
        monthOptions={yearGoals.map((goal) => ({
          month: goal.month,
          label: goal.label,
        }))}
        days={days}
        monthTotal={
          privateNumbers.monthly.find((row) => row.month === selectedMonth)
            ?.amount
        }
        goals={privateNumbers.goals}
        showMasterGoal={showMasterGoal}
      />
    </main>
  );
}
