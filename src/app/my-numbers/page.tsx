import Link from "next/link";
import {
  CalendarCheck,
  Flag,
  Gauge,
  History,
  Target,
  UserRound,
} from "lucide-react";
import {
  MonthBarsChart,
  YearGapChart,
} from "@/app/my-numbers/history-charts";
import {
  MonthInPlay,
  MonthRecap,
  YearByYear,
  YearMarks,
} from "@/app/my-numbers/insights";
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
import { currentPracticeDate, getPracticeData } from "@/lib/data";
import { doctorPaces } from "@/lib/doctor-pace";
import {
  getDoctorProductionForDoctor,
  getTeamMonthlyAverages,
} from "@/lib/doctor-production";
import { getDoctorDaysForDoctor } from "@/lib/doctors";
import { money, percent } from "@/lib/format";
import { getMyDoctor } from "@/lib/my-doctor";
import {
  amountsByMonth,
  badgesForYear,
  cumulativeByMonth,
  milestones,
  monthName,
  monthResults,
  monthTargets,
  monthsOfYear,
  projectYearEnd,
  recapMonth,
  trailingTwelve,
  yearOverYear,
  yearTotals,
} from "@/lib/my-history";
import {
  buildMyMonths,
  entryDatesForMonth,
  goalForMonth,
  summarizeMyYear,
} from "@/lib/my-numbers";
import { getMyPrivateNumbers } from "@/lib/private-numbers";
import { canViewMasterGoal } from "@/lib/roles";

export const dynamic = "force-dynamic";

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

function signedPercent(value: number) {
  return `${value >= 0 ? "+" : "-"}${percent(Math.abs(value))}`;
}

function oneDecimal(value: number) {
  return (Math.round(value * 10) / 10).toFixed(1);
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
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
  const params = await searchParams;
  const today = currentPracticeDate();
  const currentMonth = today.slice(0, 7);
  const currentYear = today.slice(0, 4);
  // The official figures and attendance rows are this user's own roster
  // record; the team average never carries another doctor's figure.
  const [data, official, teamAverage] = await Promise.all([
    getPracticeData({ includeMasterGoals: showMasterGoal }),
    getDoctorProductionForDoctor(profile.practiceId, myDoctor.id),
    getTeamMonthlyAverages(profile.practiceId),
  ]);
  const years = [
    ...new Set([
      ...data.monthlyGoals.map((goal) => goal.month.slice(0, 4)),
      ...official.map((figure) => figure.month.slice(0, 4)),
      currentYear,
    ]),
  ].sort();
  const selectedYear =
    params.year && years.includes(params.year) ? params.year : currentYear;
  const previousYear = String(Number(selectedYear) - 1);
  const yearMonths = monthsOfYear(selectedYear);
  const selectedMonth =
    params.month && yearMonths.includes(params.month)
      ? params.month
      : selectedYear === currentYear
        ? currentMonth
        : yearMonths[yearMonths.length - 1];
  // The private figures come through this user's own session.
  const [privateNumbers, myDays] = await Promise.all([
    getMyPrivateNumbers(profile.userId, selectedYear),
    getDoctorDaysForDoctor(profile.practiceId, myDoctor.id, selectedYear),
  ]);
  const goalByMonth = new Map(
    data.monthlyGoals.map((goal) => [goal.month, goal]),
  );
  const rows = buildMyMonths(
    yearMonths.map((month) => {
      const goal = goalByMonth.get(month);
      const myMonthDays = myDays
        .filter((day) => day.date.startsWith(month))
        .reduce<number>((sum, day) => sum + (day.worked ?? 0), 0);

      // A year from before the tracker has no practice figures to set beside
      // the doctor's own.
      if (!goal) {
        return {
          month,
          label: monthName(month),
          groupProduction: 0,
          groupDoctorDays: 0,
          staffGoal: 0,
          myDays: myMonthDays,
        };
      }

      const entries = data.productionEntries.filter((entry) =>
        entry.date.startsWith(month),
      );
      const plan = getMonthPlanFromData(data.monthPlans, month);
      const groupDays = doctorDaysForMonth(
        plan,
        entries.map((entry) => entry.date),
        "worked",
      );

      return {
        month,
        label: goal.label,
        groupProduction: summarizeMonth(goal, plan, entries).actual,
        groupDoctorDays: groupDays.mth + groupDays.friday,
        staffGoal: goal.staffGoal,
        masterGoal: goal.masterGoal,
        myDays: myMonthDays,
      };
    }),
    privateNumbers.daily,
    privateNumbers.monthly,
    official,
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

  // History is S1P's official figures only, across all years. What a doctor
  // enters themselves tracks a month in play and never counts as a result.
  const figures = official;
  const figureByMonth = new Map(
    figures.map((figure) => [figure.month, figure.amount]),
  );
  const yearFigures = figures.filter((figure) =>
    figure.month.startsWith(`${selectedYear}-`),
  );
  const comparison = yearOverYear(figures, selectedYear);
  const totals = yearTotals(figures);
  const previousTotal = totals.find((row) => row.year === previousYear);
  const projection = projectYearEnd(figures, selectedYear);
  const results = new Map(
    monthResults(figures, selectedYear).map((result) => [result.month, result]),
  );
  const marks = milestones(figures, selectedYear);
  const hasGoalProgress = summary.staffGoal && summary.monthsEntered > 0;
  const badges = badgesForYear(
    figures,
    selectedYear,
    summary.staffGoal && hasGoalProgress
      ? { pct: summary.staffGoal.pct, variance: summary.staffGoal.variance }
      : undefined,
  );
  // The latest finished month up to the end of the year on screen, so a new
  // year opens on the month that has just come in.
  const latest = figures
    .filter((figure) => figure.month <= `${selectedYear}-12`)
    .at(-1);
  const recap = latest ? recapMonth(figures, latest.month) : undefined;
  const trailing = latest ? trailingTwelve(figures, latest.month) : undefined;
  const runningTotals = cumulativeByMonth(figures, selectedYear);
  const teamByMonth = new Map(
    teamAverage.map((figure) => [figure.month, figure.amount]),
  );
  const annualGoal = privateNumbers.goals?.staffGoal;
  const monthGoals = yearMonths.map((month) =>
    goalForMonth(rows, month, annualGoal),
  );
  const goalPace =
    annualGoal !== undefined && monthGoals.every((goal) => goal !== undefined)
      ? monthGoals.reduce<number[]>(
          (pace, goal) => [...pace, (pace.at(-1) ?? 0) + (goal ?? 0)],
          [],
        )
      : undefined;
  const inPlay = selectedYear === currentYear ? currentMonth : undefined;
  const inPlayRow = rows.find((row) => row.month === inPlay);
  const showInPlay = inPlayRow !== undefined && inPlayRow.source !== "official";
  const monthsLeftForGoal =
    summary.throughMonth === undefined
      ? 12
      : 12 - Number(summary.throughMonth.slice(5));
  const showDays = rows.some(
    (row) => row.myDays > 0 || row.groupPerDoctorDay !== undefined,
  );
  const showCharts =
    yearFigures.length > 0 ||
    rows.some((row) => row.myProduction !== undefined) ||
    previousTotal !== undefined;

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusBadge tone="good">Only you see this page</StatusBadge>
            <StatusBadge tone="neutral">{myDoctor.fullName}</StatusBadge>
            {years.length > 1 ? (
              <span className="inline-flex flex-wrap gap-1">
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
            {`Your production for ${selectedYear} against your own record: last year, your goal and your best months.`}{" "}
            No other doctor&apos;s figures appear here, and yours appear on no
            one else&apos;s page.
          </p>
        </div>
      </section>

      {recap && latest ? (
        <MonthRecap recap={recap} trailing={trailing} />
      ) : null}

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <MetricCard
          title={`My production ${selectedYear}`}
          value={summary.monthsEntered > 0 ? money(summary.production) : "-"}
          detail={[
            summary.monthsEntered > 0
              ? `${plural(summary.monthsEntered, "month")}, through ${summary.throughLabel}`
              : "No final month yet",
            summary.shareOfGroup !== undefined
              ? `${percent(summary.shareOfGroup)} of the group`
              : undefined,
            summary.notFinal
              ? `plus ${money(summary.notFinal.production)} of my own figures for ${summary.notFinal.label}, not final`
              : undefined,
          ]
            .filter(Boolean)
            .join(" · ")}
          icon={<UserRound className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title={`Against ${previousYear}`}
          value={comparison ? signedMoney(comparison.change) : "-"}
          detail={
            comparison
              ? `${
                  comparison.changePct !== undefined
                    ? `${signedPercent(comparison.changePct)} over`
                    : "Over"
                } the same ${plural(comparison.months, "month")}: ${money(
                  comparison.current,
                )} against ${money(comparison.previous)}`
              : `No months of ${previousYear} to compare with yet`
          }
          icon={<History className="h-4 w-4" aria-hidden="true" />}
          tone={
            !comparison ? "neutral" : comparison.change >= 0 ? "good" : "warning"
          }
        />
        <MetricCard
          title={
            projection?.basis === "final" ? "Year total" : "On pace for"
          }
          value={projection ? money(projection.projected) : "-"}
          detail={
            !projection
              ? "Needs at least one final month"
              : [
                  projection.basis === "final"
                    ? "All twelve months are in"
                    : `If the ${
                        projection.remainingMonths === 1
                          ? "last month"
                          : `${projection.remainingMonths} months left`
                      } ${
                        projection.basis === "last year"
                          ? `${projection.remainingMonths === 1 ? "follows" : "follow"} ${previousYear}, scaled to this year's run against it`
                          : `${projection.remainingMonths === 1 ? "matches" : "match"} this year's average month`
                      }`,
                  previousTotal?.months === 12
                    ? `${previousYear} finished at ${money(previousTotal.total)}`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")
          }
          icon={<Flag className="h-4 w-4" aria-hidden="true" />}
        />
        <MetricCard
          title="Against my goal"
          value={
            summary.staffGoal && hasGoalProgress
              ? percent(summary.staffGoal.pct)
              : "-"
          }
          detail={
            !summary.staffGoal
              ? "Set a goal below to track progress"
              : !hasGoalProgress
                ? `Goal ${money(summary.staffGoal.annualGoal)} · no final month yet`
                : [
                    `${signedMoney(summary.staffGoal.variance)} to date`,
                    monthsLeftForGoal > 0 &&
                    summary.staffGoal.annualGoal > summary.production
                      ? monthsLeftForGoal === 1
                        ? `${money(
                            summary.staffGoal.annualGoal - summary.production,
                          )} needed in the last month`
                        : `${money(
                            (summary.staffGoal.annualGoal - summary.production) /
                              monthsLeftForGoal,
                          )} a month needed over the ${monthsLeftForGoal} months left`
                      : undefined,
                    summary.masterGoal
                      ? `${percent(summary.masterGoal.pct)} on the master basis`
                      : undefined,
                  ]
                    .filter(Boolean)
                    .join(" · ")
          }
          icon={<Target className="h-4 w-4" aria-hidden="true" />}
          tone={
            !summary.staffGoal || !hasGoalProgress
              ? "neutral"
              : summary.staffGoal.variance >= 0
                ? "good"
                : "warning"
          }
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
      </section>

      {showInPlay || figures.length > 0 ? (
        <section
          className={
            showInPlay && inPlay ? "grid gap-6 lg:grid-cols-2" : "grid gap-6"
          }
        >
          {showInPlay && inPlay ? (
            <MonthInPlay
              month={inPlay}
              soFar={inPlayRow?.myProduction}
              daysEntered={
                inPlayRow?.source === "daily"
                  ? inPlayRow.dailyDaysEntered
                  : undefined
              }
              targets={monthTargets(
                figures,
                inPlay,
                goalForMonth(rows, inPlay, annualGoal),
              )}
              sameMonthHistory={figures.filter(
                (figure) =>
                  figure.month < inPlay &&
                  figure.month.slice(5) === inPlay.slice(5),
              )}
              scheduledDaysLeft={myDays
                .filter(
                  (day) =>
                    day.date.startsWith(inPlay) &&
                    day.date >= today &&
                    day.worked === undefined,
                )
                .reduce<number>((sum, day) => sum + day.scheduled, 0)}
              waitingOn={rows
                .filter(
                  (row) =>
                    row.month < inPlay && !row.final,
                )
                .map((row) => row.month)}
            />
          ) : null}
          {figures.length > 0 ? (
            <YearMarks
              year={selectedYear}
              badges={badges}
              reached={marks.reached}
              next={marks.next}
            />
          ) : null}
        </section>
      ) : null}

      {showCharts ? (
        <section className="grid gap-6 xl:grid-cols-2">
          <div className="min-w-0 rounded-lg border border-line bg-panel p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-ink">
              Ahead of or behind {previousYear}
            </h2>
            <p className="mb-4 text-sm text-muted">
              Your running total for {selectedYear} less where you stood at
              the same point in {previousYear}. Above zero is ahead.
            </p>
            <YearGapChart
              year={selectedYear}
              previousYear={previousYear}
              current={runningTotals}
              previous={cumulativeByMonth(figures, previousYear)}
              goalPace={goalPace}
            />
          </div>
          <div className="min-w-0 rounded-lg border border-line bg-panel p-5 shadow-sm">
            <h2 className="text-lg font-semibold text-ink">Month against month</h2>
            <p className="mb-4 text-sm text-muted">
              Each month of {selectedYear} with the same month of{" "}
              {previousYear} marked on it.
            </p>
            <MonthBarsChart
              year={selectedYear}
              previousYear={previousYear}
              current={rows.map((row) => row.myProduction)}
              previous={amountsByMonth(figures, previousYear)}
              team={amountsByMonth(teamAverage, selectedYear)}
              notFinal={rows.flatMap((row, index) =>
                row.myProduction !== undefined && !row.final ? [index] : [],
              )}
              reference={
                previousTotal
                  ? {
                      label: `${previousYear} average month`,
                      amount: previousTotal.average,
                    }
                  : undefined
              }
            />
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="border-b border-line p-5">
          <h2 className="text-lg font-semibold text-ink">Month by month</h2>
          <p className="text-sm text-muted">
            Totals, comparisons and marks use S1P&apos;s final figures only.
            A month without one shows what you have entered yourself, marked
            as not final. The average doctor column is the mean of the
            doctors&apos; final figures for the month and is shown only when
            at least three doctors have one.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table
            className={`w-full border-collapse text-sm ${
              showDays ? "min-w-[1180px]" : "min-w-[860px]"
            }`}
          >
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Month</th>
                <th className="px-5 py-3 text-right font-semibold">
                  My production
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  {previousYear}
                </th>
                <th className="px-5 py-3 text-right font-semibold">Change</th>
                <th className="px-5 py-3 text-right font-semibold">
                  Running total
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  Average doctor
                </th>
                {showDays ? (
                  <>
                    <th className="px-5 py-3 text-right font-semibold">
                      Days worked
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Per day
                    </th>
                    <th className="px-5 py-3 text-right font-semibold">
                      Group per doctor-day
                    </th>
                  </>
                ) : null}
                <th className="px-5 py-3 text-right font-semibold">
                  Share of group
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => {
                const lastYear = figureByMonth.get(
                  `${previousYear}-${row.month.slice(5)}`,
                );
                const result = results.get(row.month);
                const team = teamByMonth.get(row.month);

                return (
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
                          {row.source === "official"
                            ? "S1P final"
                            : row.source === "daily"
                              ? `${row.dailyDaysEntered} daily ${
                                  row.dailyDaysEntered === 1
                                    ? "figure"
                                    : "figures"
                                }, ${
                                  row.month >= currentMonth
                                    ? "so far"
                                    : "not final"
                                }`
                              : "my month total, not final"}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-muted">
                      {lastYear === undefined ? "-" : money(lastYear)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono">
                      {result ? (
                        <span
                          className={`whitespace-nowrap ${
                            result.won ? "text-success" : "text-warning"
                          }`}
                        >
                          <span aria-hidden="true">
                            {result.won ? "▲ " : "▼ "}
                          </span>
                          {signedMoney(result.change)}
                        </span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-muted">
                      {runningTotals[index] === undefined ||
                      !figureByMonth.has(row.month)
                        ? "-"
                        : money(runningTotals[index] ?? 0)}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-muted">
                      {team === undefined ? "-" : money(team)}
                    </td>
                    {showDays ? (
                      <>
                        <td className="px-5 py-3 text-right font-mono text-muted">
                          {row.myDays > 0 ? oneDecimal(row.myDays) : "-"}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-ink">
                          {row.myPerDay === undefined
                            ? "-"
                            : money(row.myPerDay)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-muted">
                          {row.groupPerDoctorDay === undefined
                            ? "-"
                            : money(row.groupPerDoctorDay)}
                        </td>
                      </>
                    ) : null}
                    <td className="px-5 py-3 text-right font-mono text-muted">
                      {row.shareOfGroup === undefined
                        ? "-"
                        : percent(row.shareOfGroup)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {totals.length > 0 ? <YearByYear totals={totals} /> : null}

      <MyNumbersClient
        // Remount per month so the inputs always show that month's figures.
        key={`${selectedYear}-${selectedMonth}`}
        year={selectedYear}
        month={selectedMonth}
        monthOptions={rows.map((row) => ({
          month: row.month,
          label: row.label,
        }))}
        days={days}
        monthTotal={
          privateNumbers.monthly.find((row) => row.month === selectedMonth)
            ?.amount
        }
        officialTotal={
          official.find((figure) => figure.month === selectedMonth)?.amount
        }
        goals={privateNumbers.goals}
        goalReference={[
          previousTotal
            ? `${previousYear}: ${money(previousTotal.total)} over ${plural(previousTotal.months, "month")}`
            : undefined,
          trailing ? `last 12 months: ${money(trailing.total)}` : undefined,
        ]
          .filter(Boolean)
          .join(" · ")}
        showMasterGoal={showMasterGoal}
      />
    </main>
  );
}
