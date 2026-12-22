import Link from "next/link";
import { redirect } from "next/navigation";
import { Fragment } from "react";
import {
  Activity,
  BarChart3,
  CalendarDays,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  BudgetBridgeSection,
  type BridgeRow,
} from "@/app/insights/budget-bridge-section";
import { DoctorDaysSection } from "@/app/insights/doctor-days-section";
import { MetricCard } from "@/components/metric-card";
import { ProgressBar } from "@/components/progress-bar";
import { StatusBadge } from "@/components/status-badge";
import {
  getMonthPlanFromData,
  money,
  percent,
  summarizeMonth,
} from "@/lib/bonus-calculations";
import { requireCurrentProfile } from "@/lib/auth";
import {
  actualRatesForYear,
  bridgeMonth,
  doctorDaysForMonth,
  hasBudgetRates,
  summarizeBridge,
} from "@/lib/budget-bridge";
import { getBudgetRates } from "@/lib/budget-years";
import { doctorPaces } from "@/lib/doctor-pace";
import { getDoctorDaysForYear, getDoctorRoster } from "@/lib/doctors";
import { getActiveMonth, getPracticeData } from "@/lib/data";
import { pctOf, summarizeMasterBudget } from "@/lib/master-budget";
import {
  canEditProduction,
  canViewInsights,
  canViewMasterGoal,
} from "@/lib/roles";
import type { MonthPlan, MonthlyGoal, ProductionEntry } from "@/lib/types";

export const dynamic = "force-dynamic";

type MonthInsight = {
  month: string;
  label: string;
  shortLabel: string;
  goal: number;
  masterGoal?: number;
  actual: number;
  forecast: number;
  pct: number;
  forecastPct: number;
  variance: number;
  forecastVariance: number;
  enteredDays: number;
  sourceLabel: string;
  usesHistoricalActual: boolean;
};

function shortMonth(month: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short" }).format(
    new Date(`${month}-01T12:00:00`),
  );
}

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

function monthRows(
  goals: MonthlyGoal[],
  plans: MonthPlan[],
  entries: ProductionEntry[],
  activeMonth: string,
  year: string,
) {
  return goals
    .filter((goal) => goal.month.startsWith(year))
    // Prior years show every month; the active year stops at the open month.
    .filter(
      (goal) => year < activeMonth.slice(0, 4) || goal.month <= activeMonth,
    )
    .map((goal): MonthInsight => {
      const monthEntries = entries.filter((entry) =>
        entry.date.startsWith(goal.month),
      );
      const summary = summarizeMonth(
        goal,
        getMonthPlanFromData(plans, goal.month),
        monthEntries,
      );
      const forecast = goal.month === activeMonth ? summary.forecast : summary.actual;
      const usesHistoricalActual =
        typeof goal.historicalAdjustedActual === "number";

      return {
        month: goal.month,
        label: goal.label,
        shortLabel: shortMonth(goal.month),
        goal: goal.staffGoal,
        masterGoal: goal.masterGoal,
        actual: summary.actual,
        forecast,
        pct: summary.pctOfGoal,
        forecastPct: goal.staffGoal > 0 ? (forecast / goal.staffGoal) * 100 : 0,
        variance: summary.actual - goal.staffGoal,
        forecastVariance: forecast - goal.staffGoal,
        enteredDays: monthEntries.length,
        sourceLabel:
          monthEntries.length > 0
            ? `${monthEntries.length} entered days`
            : usesHistoricalActual
              ? "Historical actual"
              : "No entered days",
        usesHistoricalActual,
      };
    });
}

function cumulativePoints(
  rows: MonthInsight[],
  maxValue: number,
  key: "goal" | "forecast",
) {
  let running = 0;

  return rows
    .map((row, index) => {
      running += row[key];
      const x = rows.length === 1 ? 50 : (index / (rows.length - 1)) * 100;
      const y = 52 - (running / maxValue) * 46;

      return `${x.toFixed(2)},${clamp(y, 4, 52).toFixed(2)}`;
    })
    .join(" ");
}

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const profile = await requireCurrentProfile();

  if (!canViewInsights(profile.role)) {
    redirect("/");
  }

  const data = await getPracticeData({
    includeMasterGoals: canViewMasterGoal(profile.role),
  });
  const params = await searchParams;
  const activeMonth = getActiveMonth(data.monthlyGoals);
  const activeYear = activeMonth.slice(0, 4);
  const years = [
    ...new Set(data.monthlyGoals.map((goal) => goal.month.slice(0, 4))),
  ].sort();
  const selectedYear =
    params.year && years.includes(params.year) ? params.year : activeYear;
  const rows = monthRows(
    data.monthlyGoals,
    data.monthPlans,
    data.productionEntries,
    activeMonth,
    selectedYear,
  );
  const ytdGoal = rows.reduce((sum, row) => sum + row.goal, 0);
  const ytdActual = rows.reduce((sum, row) => sum + row.actual, 0);
  const ytdForecast = rows.reduce((sum, row) => sum + row.forecast, 0);
  const annualGoal = data.monthlyGoals
    .filter((goal) => goal.month.startsWith(selectedYear))
    .reduce((sum, goal) => sum + goal.staffGoal, 0);
  const ytdPct = ytdGoal > 0 ? (ytdActual / ytdGoal) * 100 : 0;
  const ytdForecastPct = ytdGoal > 0 ? (ytdForecast / ytdGoal) * 100 : 0;
  const ytdVariance = ytdActual - ytdGoal;
  const forecastVariance = ytdForecast - ytdGoal;
  // Headroom keeps the top month's goal marker inside the overflow-clipped bar track.
  const maxMonthly =
    Math.max(
      1,
      ...rows.flatMap((row) => [row.goal, row.actual, row.forecast]),
    ) * 1.05;
  const maxCumulative = Math.max(ytdGoal, ytdForecast, ytdActual, 1) * 1.08;
  const goalPoints = cumulativePoints(rows, maxCumulative, "goal");
  const forecastPoints = cumulativePoints(rows, maxCumulative, "forecast");
  const forecastPointList = forecastPoints ? forecastPoints.split(" ") : [];
  const currentMonth = rows.at(-1);
  const enteredDayCount = rows.reduce((sum, row) => sum + row.enteredDays, 0);
  const historicalMonthCount = rows.filter(
    (row) => row.usesHistoricalActual,
  ).length;
  // The second scoreboard: the same months measured against S1P's master
  // budget. Undefined until at least one month in view has a master goal.
  const master = summarizeMasterBudget(
    rows.map((row) => ({
      month: row.month,
      staffGoal: row.goal,
      masterGoal: row.masterGoal,
      actual: row.actual,
      forecast: row.forecast,
    })),
  );
  const yearGoals = data.monthlyGoals.filter((goal) =>
    goal.month.startsWith(selectedYear),
  );
  const yearMasterGoals = yearGoals.flatMap((goal) =>
    typeof goal.masterGoal === "number" ? [goal.masterGoal] : [],
  );
  const annualMasterGoal = yearMasterGoals.reduce((sum, goal) => sum + goal, 0);
  const rowLabel = new Map(rows.map((row) => [row.month, row.label]));
  // Quarter subtotals for the two-budgets table, keyed by the last month of
  // each quarter in view so they can be rendered right after it.
  const quarterOf = (month: string) =>
    Math.floor((Number(month.slice(5, 7)) - 1) / 3) + 1;
  const quarterSubtotals = new Map(
    [1, 2, 3, 4].flatMap((quarter) => {
      const quarterMonths = (master?.months ?? []).filter(
        (month) => quarterOf(month.month) === quarter,
      );
      const subtotal = summarizeMasterBudget(quarterMonths);
      const lastMonth = quarterMonths.at(-1)?.month;

      return subtotal && lastMonth
        ? [[lastMonth, { quarter, ...subtotal }] as const]
        : [];
    }),
  );

  // Days and productivity: why production is ahead of or behind each budget.
  const canEdit = canEditProduction(profile.role);
  const budgetRates = canViewMasterGoal(profile.role)
    ? await getBudgetRates(profile.practiceId, selectedYear)
    : undefined;
  const bridgeRows: BridgeRow[] = hasBudgetRates(budgetRates)
    ? rows.flatMap((row) => {
        const isForecast = row.month === activeMonth;
        const month = bridgeMonth(
          {
            month: row.month,
            production: row.forecast,
            doctorDays: doctorDaysForMonth(
              getMonthPlanFromData(data.monthPlans, row.month),
              data.productionEntries
                .filter((entry) => entry.date.startsWith(row.month))
                .map((entry) => entry.date),
              isForecast ? "forecast" : "worked",
            ),
            staffGoal: row.goal,
            masterGoal: row.masterGoal,
          },
          budgetRates,
        );

        return month ? [{ ...month, label: row.label, isForecast }] : [];
      })
    : [];
  const bridgeSummary = hasBudgetRates(budgetRates)
    ? summarizeBridge(bridgeRows, budgetRates)
    : undefined;
  const priorYear = String(Number(selectedYear) - 1);
  const priorYearRates = actualRatesForYear(
    data.monthPlans,
    data.productionEntries,
    priorYear,
  );
  // Each doctor's days against contract are for admins and office managers.
  const doctorPace = canEdit
    ? doctorPaces(
        ...(await Promise.all([
          getDoctorRoster(profile.practiceId),
          getDoctorDaysForYear(profile.practiceId, selectedYear),
        ])),
        selectedYear,
      )
    : { asOf: undefined, paces: [] };
  const bestMonth = rows.reduce<MonthInsight | null>(
    (best, row) => (!best || row.pct > best.pct ? row : best),
    null,
  );

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <StatusBadge tone="neutral">Management view</StatusBadge>
            <StatusBadge tone={forecastVariance >= 0 ? "good" : "warning"}>
              {forecastVariance >= 0 ? "Tracking ahead" : "Tracking behind"}
            </StatusBadge>
            <StatusBadge tone="neutral">
              Through {currentMonth?.label ?? "YTD"} {selectedYear}
            </StatusBadge>
            {years.length > 1 ? (
              <span className="inline-flex gap-1">
                {years.map((year) => (
                  <Link
                    key={year}
                    href={
                      year === activeYear ? "/insights" : `/insights?year=${year}`
                    }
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
            YTD production insights
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            A bigger-picture view of adjusted production against the staff
            goal and, once entered, S1P&apos;s master budget.
          </p>
        </div>
        <div className="flex flex-col items-start gap-3 sm:items-end">
          <Link
            href={`/year-end?year=${selectedYear}`}
            className="flex h-11 items-center justify-center rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
          >
            {selectedYear} year-end report
          </Link>
          <div className="rounded-lg border border-line bg-panel px-4 py-3 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
              Best month
            </p>
            <p className="mt-1 text-lg font-semibold text-ink">
              {bestMonth
                ? `${bestMonth.label} at ${percent(bestMonth.pct)}`
                : "No months yet"}
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          title="YTD adjusted"
          value={money(ytdActual)}
          detail={`${percent(ytdPct)} of ${money(ytdGoal)} YTD goal`}
          icon={<BarChart3 className="h-4 w-4" aria-hidden="true" />}
          tone={ytdVariance >= 0 ? "good" : "warning"}
        />
        <MetricCard
          title="YTD variance"
          value={money(Math.abs(ytdVariance))}
          detail={ytdVariance >= 0 ? "Ahead of goal" : "Behind goal"}
          icon={<Target className="h-4 w-4" aria-hidden="true" />}
          tone={ytdVariance >= 0 ? "good" : "danger"}
        />
        <MetricCard
          title="YTD forecast"
          value={money(ytdForecast)}
          detail={`${money(Math.abs(forecastVariance))} ${
            forecastVariance >= 0 ? "ahead" : "behind"
          } if current schedule holds`}
          icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
          tone={forecastVariance >= 0 ? "good" : "warning"}
        />
        <MetricCard
          title="Annual orientation"
          value={percent(annualGoal > 0 ? (ytdActual / annualGoal) * 100 : 0)}
          detail={`${money(ytdActual)} of ${money(annualGoal)} annual goal`}
          icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />}
        />
      </section>

      {master ? (
        <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-ink">Two budgets</h2>
              <p className="max-w-2xl text-sm text-muted">
                The same production against the staff goal, which sets the
                bonus, and S1P&apos;s master budget. Forecast through{" "}
                {currentMonth?.label ?? "the latest month"}. Not shown to
                staff.
              </p>
            </div>
            <StatusBadge
              tone={master.forecastVarianceToMaster >= 0 ? "good" : "warning"}
            >
              {money(Math.abs(master.forecastVarianceToMaster))}{" "}
              {master.forecastVarianceToMaster >= 0 ? "ahead of" : "behind"}{" "}
              master
            </StatusBadge>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <ProgressBar
              value={master.forecastPctOfStaff}
              marker={100}
              label={`Staff goal: ${percent(master.forecastPctOfStaff)} of ${money(
                master.staffGoal,
              )}`}
            />
            <ProgressBar
              value={master.forecastPctOfMaster}
              marker={100}
              label={`Master budget: ${percent(
                master.forecastPctOfMaster,
              )} of ${money(master.masterGoal)}`}
            />
          </div>

          <dl className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                Against staff goal
              </dt>
              <dd
                className={
                  master.forecastVarianceToStaff >= 0
                    ? "mt-1 text-xl font-semibold text-success"
                    : "mt-1 text-xl font-semibold text-danger"
                }
              >
                {money(master.forecastVarianceToStaff)}
              </dd>
            </div>
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                Against master budget
              </dt>
              <dd
                className={
                  master.forecastVarianceToMaster >= 0
                    ? "mt-1 text-xl font-semibold text-success"
                    : "mt-1 text-xl font-semibold text-danger"
                }
              >
                {money(master.forecastVarianceToMaster)}
              </dd>
            </div>
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                Master asks for more
              </dt>
              <dd className="mt-1 text-xl font-semibold text-ink">
                {money(master.budgetGap)}
              </dd>
            </div>
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                {selectedYear} master budget
              </dt>
              <dd className="mt-1 text-xl font-semibold text-ink">
                {money(annualMasterGoal)}
              </dd>
              {yearMasterGoals.length < yearGoals.length ? (
                <p className="mt-1 text-xs text-muted">
                  {yearMasterGoals.length} of {yearGoals.length} months entered
                </p>
              ) : null}
            </div>
          </dl>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Month</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Production
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Staff goal
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">%</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Master goal
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">%</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    To master
                  </th>
                </tr>
              </thead>
              <tbody>
                {master.months.map((month) => {
                  const toMaster = month.forecast - month.masterGoal;
                  const quarter = quarterSubtotals.get(month.month);

                  return (
                    <Fragment key={month.month}>
                      <tr className="border-t border-line">
                        <td className="px-4 py-3 font-medium text-ink">
                          {rowLabel.get(month.month) ?? month.month}
                          {month.month === activeMonth ? (
                            <span className="ml-2 text-xs font-normal text-muted">
                              forecast
                            </span>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-ink">
                          {money(month.forecast)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-muted">
                          {money(month.staffGoal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-ink">
                          {percent(pctOf(month.forecast, month.staffGoal))}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-muted">
                          {money(month.masterGoal)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-ink">
                          {percent(pctOf(month.forecast, month.masterGoal))}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono ${
                            toMaster >= 0 ? "text-success" : "text-danger"
                          }`}
                        >
                          {money(toMaster)}
                        </td>
                      </tr>
                      {quarter ? (
                        <tr className="border-t border-line bg-background text-xs font-semibold">
                          <td className="px-4 py-2 text-muted">
                            Q{quarter.quarter}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-ink">
                            {money(quarter.forecast)}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-muted">
                            {money(quarter.staffGoal)}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-ink">
                            {percent(quarter.forecastPctOfStaff)}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-muted">
                            {money(quarter.masterGoal)}
                          </td>
                          <td className="px-4 py-2 text-right font-mono text-ink">
                            {percent(quarter.forecastPctOfMaster)}
                          </td>
                          <td
                            className={`px-4 py-2 text-right font-mono ${
                              quarter.forecastVarianceToMaster >= 0
                                ? "text-success"
                                : "text-danger"
                            }`}
                          >
                            {money(quarter.forecastVarianceToMaster)}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
                <tr className="border-t-2 border-line font-semibold">
                  <td className="px-4 py-3 text-ink">Total</td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {money(master.forecast)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-muted">
                    {money(master.staffGoal)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {percent(master.forecastPctOfStaff)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-muted">
                    {money(master.masterGoal)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {percent(master.forecastPctOfMaster)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono ${
                      master.forecastVarianceToMaster >= 0
                        ? "text-success"
                        : "text-danger"
                    }`}
                  >
                    {money(master.forecastVarianceToMaster)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          {master.missingMonths > 0 ? (
            <p className="mt-3 text-xs text-muted">
              {master.missingMonths}{" "}
              {master.missingMonths === 1 ? "month has" : "months have"} no
              master goal entered and {master.missingMonths === 1 ? "is" : "are"}{" "}
              left out of this comparison.
            </p>
          ) : null}
        </section>
      ) : selectedYear === activeYear ? (
        <p className="rounded-lg border border-dashed border-line bg-panel px-4 py-3 text-sm text-muted">
          No master goals are entered for {selectedYear}. Add S1P&apos;s board
          budget for a month in Setup to track it here beside the staff goal.
        </p>
      ) : null}

      <BudgetBridgeSection
        year={selectedYear}
        canEdit={canEdit}
        rates={hasBudgetRates(budgetRates) ? budgetRates : undefined}
        rows={bridgeRows}
        summary={bridgeSummary}
        annualStaffGoal={annualGoal}
        annualMasterGoal={
          yearGoals.length > 0 && yearMasterGoals.length === yearGoals.length
            ? annualMasterGoal
            : undefined
        }
        reference={{
          year: Number(priorYear),
          mth: priorYearRates.mth,
          friday: priorYearRates.friday,
        }}
      />

      <DoctorDaysSection
        year={selectedYear}
        asOf={doctorPace.asOf}
        paces={doctorPace.paces}
      />

      <section className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <div className="rounded-lg border border-line bg-panel p-5 shadow-sm">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-ink">
                Cumulative YTD path
              </h2>
              <p className="text-sm text-muted">
                Goal line compared with actuals and current-month forecast.
              </p>
            </div>
            <div className="flex gap-2 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 text-muted">
                <span className="h-2 w-5 rounded-full bg-[#c8c1b5]" />
                Goal
              </span>
              <span className="inline-flex items-center gap-1 text-accent">
                <span className="h-2 w-5 rounded-full bg-accent" />
                Actual/forecast
              </span>
            </div>
          </div>

          <div className="mt-6 rounded-lg border border-line bg-background p-4">
            <svg
              viewBox="0 0 100 56"
              className="h-72 w-full overflow-visible"
              role="img"
              aria-label="Cumulative YTD production compared with goal"
            >
              <line x1="0" y1="52" x2="100" y2="52" stroke="#dfddd5" />
              <line x1="0" y1="28" x2="100" y2="28" stroke="#ebe8df" />
              <line x1="0" y1="4" x2="100" y2="4" stroke="#ebe8df" />
              <polyline
                points={goalPoints}
                fill="none"
                stroke="#a8a196"
                strokeDasharray="3 3"
                strokeLinecap="round"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
              <polyline
                points={forecastPoints}
                fill="none"
                stroke="#0f766e"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.8"
                vectorEffect="non-scaling-stroke"
              />
              {forecastPointList.map((point, index) => {
                const [cx, cy] = point.split(",").map(Number);

                return (
                  <circle
                    key={`${point}-${index}`}
                    cx={cx}
                    cy={cy}
                    r="1.4"
                    fill="#ffffff"
                    stroke="#0f766e"
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                );
              })}
            </svg>
            <div
              className="mt-3 grid text-center text-xs font-semibold text-muted"
              style={{
                gridTemplateColumns: `repeat(${Math.max(rows.length, 1)}, minmax(0, 1fr))`,
              }}
            >
              {rows.map((row) => (
                <span key={row.month}>{row.shortLabel}</span>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-line bg-panel p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-ink">YTD pace</h2>
          <p className="text-sm text-muted">
            Actuals to date and forecast against the YTD target.
          </p>
          <div className="mt-6 space-y-6">
            <ProgressBar
              value={ytdPct}
              marker={100}
              label={`Actual YTD: ${percent(ytdPct)}`}
            />
            <ProgressBar
              value={ytdForecastPct}
              marker={100}
              label={`Forecast YTD: ${percent(ytdForecastPct)}`}
            />
          </div>
          <dl className="mt-6 grid gap-3 sm:grid-cols-2">
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                Forecast variance
              </dt>
              <dd
                className={
                  forecastVariance >= 0
                    ? "mt-1 text-xl font-semibold text-success"
                    : "mt-1 text-xl font-semibold text-danger"
                }
              >
                {money(forecastVariance)}
              </dd>
            </div>
            <div className="border-t border-line pt-3">
              <dt className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                YTD source
              </dt>
              <dd className="mt-1 text-base font-semibold text-ink">
                {historicalMonthCount} imported months · {enteredDayCount}{" "}
                entered days
              </dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-ink">Monthly view</h2>
            <p className="text-sm text-muted">
              Each row compares adjusted production with the monthly staff
              goal.
            </p>
          </div>
          <StatusBadge tone="neutral">
            <Activity className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            YTD only
          </StatusBadge>
        </div>

        <div className="mt-5 space-y-4">
          {rows.map((row) => {
            const goalLeft = clamp((row.goal / maxMonthly) * 100);
            const actualWidth = clamp((row.actual / maxMonthly) * 100);
            const forecastWidth = clamp((row.forecast / maxMonthly) * 100);
            const extensionWidth = clamp(forecastWidth - actualWidth);
            const variance =
              row.month === activeMonth ? row.forecastVariance : row.variance;
            const comparisonPct =
              row.month === activeMonth ? row.forecastPct : row.pct;

            return (
              <div
                key={row.month}
                className="grid gap-3 rounded-lg border border-line bg-background p-4 lg:grid-cols-[92px_1fr_180px]"
              >
                <div>
                  <p className="text-sm font-semibold text-ink">{row.label}</p>
                  <p className="mt-1 text-xs text-muted">
                    {row.sourceLabel}
                  </p>
                </div>
                <div>
                  <div className="relative h-7 overflow-hidden rounded-lg bg-[#e7e3d8]">
                    <div
                      className="absolute left-0 top-0 h-full rounded-lg bg-accent"
                      style={{ width: `${actualWidth}%` }}
                    />
                    {extensionWidth > 0 ? (
                      <div
                        className="absolute top-0 h-full rounded-r-lg bg-[#9ccdc7]"
                        style={{
                          left: `${actualWidth}%`,
                          width: `${extensionWidth}%`,
                        }}
                      />
                    ) : null}
                    <div
                      className="absolute top-0 h-full w-0.5 bg-ink"
                      style={{ left: `${goalLeft}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <span>Actual {money(row.actual)}</span>
                    {row.month === activeMonth ? (
                      <span>Forecast {money(row.forecast)}</span>
                    ) : null}
                    <span>Goal {money(row.goal)}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-end lg:justify-center">
                  <p className="font-mono text-lg font-semibold text-ink">
                    {percent(comparisonPct)}
                  </p>
                  <p
                    className={
                      variance >= 0
                        ? "text-sm font-semibold text-success"
                        : "text-sm font-semibold text-danger"
                    }
                  >
                    {variance >= 0 ? "+" : "-"}
                    {money(Math.abs(variance))}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </main>
  );
}
