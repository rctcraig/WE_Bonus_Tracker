import { Download, Lock, Trophy } from "lucide-react";
import {
  DriveForNinePanel,
  type DriveForNineOption,
} from "@/app/history/drive-for-nine-panel";
import {
  MonthClosePanel,
  type CloseMonthOption,
} from "@/app/history/month-close-panel";
import { ProfitabilityControl } from "@/app/history/profitability-control";
import { StatusBadge } from "@/components/status-badge";
import {
  getDriveForNineCampaignFromData,
  getMonthPlanFromData,
  money,
  monthBonusLevel,
  percent,
  summarizeDriveForNine,
  summarizeMonth,
  summarizeQuarterFromData,
} from "@/lib/bonus-calculations";
import { requireCurrentProfile } from "@/lib/auth";
import { currentPracticeMonth, getPracticeData } from "@/lib/data";
import {
  GoalAdjustmentsPanel,
  type GoalYearOption,
} from "@/app/history/goal-adjustments-panel";
import { getActiveMonth } from "@/lib/data";
import { unconfirmedEntryDates } from "@/lib/doctor-days";
import { goalAdjustmentKindLabels } from "@/lib/goal-adjustments";
import {
  canEditProduction,
  canReopenMonth,
  canViewMasterGoal,
} from "@/lib/roles";

export const dynamic = "force-dynamic";

export default async function HistoryPage() {
  const currentProfile = await requireCurrentProfile();
  const canManageMonths = canEditProduction(currentProfile.role);
  const canSetProfitability = canManageMonths;
  // The master budget (and its adjustments) is only loaded for roles allowed
  // to see it; the month table below shows the staff goal to everyone.
  const showMaster = canViewMasterGoal(currentProfile.role);
  const data = await getPracticeData({ includeMasterGoals: showMaster });
  const goalYearOptions: GoalYearOption[] = [
    ...new Set(data.monthlyGoals.map((goal) => goal.month.slice(0, 4))),
  ]
    .sort()
    .map((year) => {
      const yearGoals = data.monthlyGoals.filter((goal) =>
        goal.month.startsWith(year),
      );

      return {
        year,
        locked: data.lockedYears.includes(year),
        monthCount: yearGoals.length,
        openMonths: yearGoals
          .filter((goal) => !goal.closed)
          .map((goal) => ({ month: goal.month, label: goal.label })),
      };
    });
  const activeYear = getActiveMonth(data.monthlyGoals).slice(0, 4);
  const currentMonth = currentPracticeMonth();
  const goalLabel = new Map(
    data.monthlyGoals.map((goal) => [
      goal.month,
      `${goal.label} ${goal.month.slice(0, 4)}`,
    ]),
  );
  const adjustmentDate = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const years = [
    ...new Set(data.monthlyGoals.map((goal) => goal.month.slice(0, 4))),
  ].sort();
  const yearLabel = years.length > 0 ? years.join(", ") : "All time";
  const wonCampaign = data.driveForNineCampaigns.find(
    (campaign) => campaign.result === "won",
  );
  const wonCampaignLabel = wonCampaign
    ? (data.monthlyGoals.find((goal) => goal.month === wonCampaign.month)
        ?.label ?? wonCampaign.month)
    : null;
  const rows = data.monthlyGoals.map((goal) => {
    const entries = data.productionEntries.filter((entry) =>
      entry.date.startsWith(goal.month),
    );
    const summary = summarizeMonth(
      goal,
      getMonthPlanFromData(data.monthPlans, goal.month),
      entries,
    );
    const drive = summarizeDriveForNine(
      getDriveForNineCampaignFromData(data.driveForNineCampaigns, goal.month),
      summary,
    );
    // How far the official S1P number landed from our internal tracking. A
    // persistent gap means the doctor-day averages feeding every forecast are
    // miscalibrated.
    const internalActual =
      goal.historicalAdjustedActual ??
      (entries.length > 0 ? summary.entryTotal : undefined);
    const officialDrift =
      goal.closed &&
      typeof goal.officialS1PActual === "number" &&
      typeof internalActual === "number"
        ? goal.officialS1PActual - internalActual
        : undefined;

    return {
      bonus: monthBonusLevel(summary, data.bonusTiers, currentMonth),
      drive,
      goal,
      officialDrift,
      summary,
    };
  });
  const judgedMonths = rows.filter(
    (row) => row.bonus.state === "reached" || row.bonus.state === "missed",
  );
  const bonusMonths = judgedMonths.filter(
    (row) => row.bonus.state === "reached",
  );
  // "$125 level: January, September", highest level first.
  const bonusMonthsByLevel = [...data.bonusTiers]
    .sort((a, b) => b.thresholdPct - a.thresholdPct)
    .flatMap((tier) => {
      const months = bonusMonths.filter(
        (row) =>
          row.bonus.state === "reached" &&
          row.bonus.tier.thresholdPct === tier.thresholdPct,
      );

      return months.length > 0
        ? [
            `${money(tier.amount)} level (${tier.thresholdPct}%): ${months
              .map((row) => goalLabel.get(row.goal.month) ?? row.goal.label)
              .join(", ")}`,
          ]
        : [];
    });
  // Only day-level flags are used here (which days are confirmed), never who
  // worked, so this is safe on a page every role can open.
  function unconfirmedDatesFor(month: string) {
    const plan = getMonthPlanFromData(data.monthPlans, month);

    if (!plan?.tracksDoctors) {
      return [];
    }

    return unconfirmedEntryDates(
      data.productionEntries
        .filter((entry) => entry.date.startsWith(month))
        .map((entry) => entry.date),
      plan.scheduledDays,
    );
  }

  const closeMonthOptions: CloseMonthOption[] = rows.map(
    ({ goal, summary }) => ({
      month: goal.month,
      label: goal.label,
      closed: goal.closed,
      staffGoal: goal.staffGoal,
      suggestedActual: summary.actual,
      officialS1PActual: goal.officialS1PActual,
      closeNote: goal.closeNote,
      closedAt: goal.closedAt,
      unconfirmedDates: unconfirmedDatesFor(goal.month),
    }),
  );
  const driveForNineOptions: DriveForNineOption[] = data.monthlyGoals.map(
    (goal) => {
      const campaign = getDriveForNineCampaignFromData(
        data.driveForNineCampaigns,
        goal.month,
      );

      return {
        month: goal.month,
        label: goal.label,
        active: campaign.active,
        result: campaign.result,
      };
    },
  );

  return (
    <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-3 flex gap-2">
            <StatusBadge tone="neutral">{yearLabel}</StatusBadge>
            {wonCampaignLabel ? (
              <StatusBadge tone="good">
                {wonCampaignLabel} Drive for Nine won
              </StatusBadge>
            ) : null}
          </div>
          <h1 className="text-3xl font-semibold text-ink sm:text-4xl">
            History
          </h1>
          <p className="mt-2 text-sm text-muted">
            Closed months stay locked unless an admin records a change note.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <a
            href="/export/months"
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Monthly CSV
          </a>
          <a
            href="/export/entries"
            className="flex h-11 items-center justify-center gap-2 rounded-lg border border-line bg-panel px-4 text-sm font-semibold text-ink shadow-sm transition hover:bg-background"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Daily entries CSV
          </a>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-4">
        {data.quarters.map((quarter) => {
          const summary = summarizeQuarterFromData(
            quarter,
            data.monthlyGoals,
            data.monthPlans,
            data.productionEntries,
            data.bonusTiers,
          );

          return (
            <div
              key={quarter.label}
              className="rounded-lg border border-line bg-panel p-4 shadow-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-[0.08em] text-muted">
                    {quarter.label}
                  </p>
                  <p className="mt-2 text-2xl font-semibold text-ink">
                    {percent(summary.pct)}
                  </p>
                </div>
                <StatusBadge
                  tone={
                    summary.profitabilityStatus === "favorable"
                      ? "good"
                      : summary.profitabilityStatus === "unfavorable"
                        ? "danger"
                        : "warning"
                  }
                >
                  {summary.profitabilityStatus === "favorable"
                    ? "Favorable"
                    : summary.profitabilityStatus === "unfavorable"
                      ? "Unfavorable"
                      : "Pending"}
                </StatusBadge>
              </div>
              <p className="mt-3 text-sm text-muted">
                {money(summary.actual)} of {money(summary.goal)}
              </p>
              <p className="mt-2 text-sm font-semibold text-ink">
                {summary.tier
                  ? `${money(summary.tier.amount)} estimated tier (${summary.tier.thresholdPct}% level)`
                  : "No tier reached"}
              </p>
              {canSetProfitability ? (
                <ProfitabilityControl
                  label={quarter.label}
                  months={quarter.months}
                  status={quarter.profitabilityStatus}
                />
              ) : null}
            </div>
          );
        })}
      </section>

      {canManageMonths ? (
        <section className="grid gap-4 lg:grid-cols-2">
          <MonthClosePanel
            canReopen={canReopenMonth(currentProfile.role)}
            months={closeMonthOptions}
          />
          <DriveForNinePanel options={driveForNineOptions} />
          <div className="lg:col-span-2">
            <GoalAdjustmentsPanel
              years={goalYearOptions}
              initialYear={
                goalYearOptions.some((option) => option.year === activeYear)
                  ? activeYear
                  : (goalYearOptions.at(-1)?.year ?? activeYear)
              }
              canUnlock={canReopenMonth(currentProfile.role)}
              showMaster={showMaster}
            />
          </div>
        </section>
      ) : null}

      {data.goalAdjustments.length > 0 ? (
        <section className="rounded-lg border border-line bg-panel shadow-sm">
          <div className="border-b border-line p-5">
            <h2 className="text-lg font-semibold text-ink">Goal adjustments</h2>
            <p className="text-sm text-muted">
              Every change to a locked goal, newest first. The goal in force
              is the original budget plus these.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-5 py-3 font-semibold">Recorded</th>
                  <th className="px-5 py-3 font-semibold">Month</th>
                  <th className="px-5 py-3 font-semibold">Goal</th>
                  <th className="px-5 py-3 font-semibold">Kind</th>
                  <th className="px-5 py-3 text-right font-semibold">Amount</th>
                  <th className="px-5 py-3 font-semibold">Reason</th>
                </tr>
              </thead>
              <tbody>
                {data.goalAdjustments.map((adjustment) => (
                  <tr key={adjustment.id} className="border-t border-line">
                    <td className="whitespace-nowrap px-5 py-3 text-muted">
                      {adjustmentDate.format(new Date(adjustment.createdAt))}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 font-medium text-ink">
                      {goalLabel.get(adjustment.month) ?? adjustment.month}
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {adjustment.basis === "staff" ? "Staff" : "Master"}
                    </td>
                    <td className="px-5 py-3 text-muted">
                      {goalAdjustmentKindLabels[adjustment.kind]}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono ${
                        adjustment.amount >= 0 ? "text-ink" : "text-danger"
                      }`}
                    >
                      {adjustment.amount >= 0 ? "+" : "-"}
                      {money(Math.abs(adjustment.amount))}
                    </td>
                    <td className="px-5 py-3 text-muted">{adjustment.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="rounded-lg border border-line bg-panel shadow-sm">
        <div className="border-b border-line p-5">
          <h2 className="text-lg font-semibold text-ink">Month by month</h2>
          <p className="max-w-3xl text-sm text-muted">
            The staff bonus is paid on the quarter, shown in the cards above.
            Bonus level is where each month landed on its own against the same
            tiers.
          </p>
          {judgedMonths.length > 0 ? (
            <div className="mt-3 text-sm text-ink">
              <p className="font-semibold">
                {bonusMonths.length} of {judgedMonths.length} finished{" "}
                {judgedMonths.length === 1 ? "month" : "months"} reached a
                bonus level.
              </p>
              {bonusMonthsByLevel.length > 0 ? (
                <ul className="mt-1 space-y-0.5 text-muted">
                  {bonusMonthsByLevel.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1120px] border-collapse text-sm">
            <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-5 py-3 font-semibold">Month</th>
                <th className="px-5 py-3 text-right font-semibold">Goal</th>
                <th className="px-5 py-3 text-right font-semibold">Actual</th>
                <th className="px-5 py-3 text-right font-semibold">%</th>
                <th className="px-5 py-3 font-semibold">Bonus level</th>
                <th className="px-5 py-3 text-right font-semibold">
                  Variance
                </th>
                <th className="px-5 py-3 text-right font-semibold">
                  S1P vs internal
                </th>
                <th className="px-5 py-3 font-semibold">Drive for Nine</th>
                <th className="px-5 py-3 font-semibold">Lock</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ bonus, drive, goal, officialDrift, summary }) => {
                const variance = summary.actual - goal.staffGoal;

                return (
                  <tr key={goal.month} className="border-t border-line">
                    <td className="px-5 py-3 font-medium text-ink">
                      {goal.label}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-ink">
                      {money(goal.staffGoal)}
                      {goal.baseStaffGoal !== undefined &&
                      goal.baseStaffGoal !== goal.staffGoal ? (
                        <span className="block text-xs text-muted">
                          original {money(goal.baseStaffGoal)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-ink">
                      {summary.actual ? money(summary.actual) : "-"}
                    </td>
                    <td className="px-5 py-3 text-right font-mono text-ink">
                      {summary.actual ? percent(summary.pctOfGoal, 2) : "-"}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">
                      {bonus.state === "reached" ? (
                        <>
                          <StatusBadge tone="good">
                            {money(bonus.tier.amount)} ·{" "}
                            {bonus.tier.thresholdPct}% level
                          </StatusBadge>
                          {bonus.final ? null : (
                            <span className="ml-2 text-xs text-muted">
                              not final
                            </span>
                          )}
                        </>
                      ) : bonus.state === "missed" ? (
                        <span className="text-muted">
                          {bonus.lowestTier
                            ? `Below ${bonus.lowestTier.thresholdPct}%`
                            : "No tiers set"}
                          {bonus.shortBy !== undefined ? (
                            <span className="block text-xs">
                              {money(bonus.shortBy)} short
                              {bonus.final ? "" : ", not final"}
                            </span>
                          ) : null}
                        </span>
                      ) : bonus.state === "in-progress" ? (
                        <span className="text-muted">In progress</span>
                      ) : (
                        <span className="text-muted">-</span>
                      )}
                    </td>
                    <td
                      className={`px-5 py-3 text-right font-mono ${
                        variance >= 0 ? "text-success" : "text-danger"
                      }`}
                    >
                      {summary.actual ? money(variance) : "-"}
                    </td>
                    <td
                      className="px-5 py-3 text-right font-mono text-muted"
                      title="Official S1P actual minus internally tracked production"
                    >
                      {officialDrift === undefined
                        ? "-"
                        : `${officialDrift >= 0 ? "+" : "-"}${money(
                            Math.abs(officialDrift),
                          )}`}
                    </td>
                    <td className="px-5 py-3">
                      {drive.active ? (
                        <StatusBadge tone={drive.qualified ? "good" : "warning"}>
                          <Trophy
                            className="mr-1 h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          {drive.shortLabel}
                        </StatusBadge>
                      ) : (
                        <span className="text-muted">Not active</span>
                      )}
                    </td>
                    <td className="px-5 py-3">
                      {goal.closed ? (
                        <StatusBadge tone="neutral">
                          <Lock
                            className="mr-1 h-3.5 w-3.5"
                            aria-hidden="true"
                          />
                          Closed
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="good">Open</StatusBadge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
