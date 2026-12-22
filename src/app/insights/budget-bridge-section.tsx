import { BudgetRatesForm } from "@/app/insights/budget-rates-form";
import { MetricCard } from "@/components/metric-card";
import type {
  BridgeMonth,
  BridgeSummary,
  BudgetRates,
} from "@/lib/budget-bridge";
import { money } from "@/lib/format";

export type BridgeRow = BridgeMonth & {
  label: string;
  // The month is still in progress, so these are forecast figures.
  isForecast: boolean;
};

type BudgetBridgeSectionProps = {
  year: string;
  canEdit: boolean;
  rates?: BudgetRates;
  rows: BridgeRow[];
  summary?: BridgeSummary;
  // Full-year goals, for the "days the master budget assumes" counter.
  annualStaffGoal: number;
  annualMasterGoal?: number;
  reference?: { year: number; mth?: number; friday?: number };
};

function signedMoney(value: number) {
  return `${value >= 0 ? "+" : "-"}${money(Math.abs(value))}`;
}

function signedDays(value: number) {
  const rounded = Math.round(value * 10) / 10;

  return `${rounded >= 0 ? "+" : "-"}${Math.abs(rounded).toFixed(1)}`;
}

function toneClass(value: number) {
  return value >= 0 ? "text-success" : "text-danger";
}

function DaysCell({ side }: { side?: { daysDifference: number; daysEffect: number } }) {
  if (!side) {
    return <td className="px-4 py-3 text-right font-mono text-muted">-</td>;
  }

  return (
    <td className={`px-4 py-3 text-right font-mono ${toneClass(side.daysEffect)}`}>
      {signedMoney(side.daysEffect)}
      <span className="block text-xs text-muted">
        {signedDays(side.daysDifference)} days
      </span>
    </td>
  );
}

export function BudgetBridgeSection({
  year,
  canEdit,
  rates,
  rows,
  summary,
  annualStaffGoal,
  annualMasterGoal,
  reference,
}: BudgetBridgeSectionProps) {
  const form = canEdit ? (
    <BudgetRatesForm year={Number(year)} rates={rates} reference={reference} />
  ) : null;

  if (!rates) {
    return (
      <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-ink">Days and productivity</h2>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Once the {year} budget&apos;s production per doctor-day is entered,
          this splits every variance into its two causes: how many doctor-days
          were worked, and how much each one produced.
          {canEdit ? "" : " An admin or office manager can enter the rates."}
        </p>
        {form ? <div className="mt-4">{form}</div> : null}
      </section>
    );
  }

  // How many more doctor-days the master budget assumes than the staff goal
  // over the whole year, at the budget rate.
  const extraDaysMasterAssumes =
    annualMasterGoal !== undefined
      ? (annualMasterGoal - annualStaffGoal) / rates.mth
      : undefined;
  const fridayWeight = rates.friday / rates.mth;

  return (
    <section className="rounded-lg border border-line bg-panel p-5 shadow-sm">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-ink">Days and productivity</h2>
          <p className="max-w-2xl text-sm text-muted">
            Why production is ahead of or behind each budget. Both budgets
            assume {money(rates.mth)} per Monday-Thursday doctor-day and{" "}
            {money(rates.friday)} per Friday; they differ only in how many
            days they count on.
          </p>
        </div>
        {form}
      </div>

      {summary ? (
        <>
          <div className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <MetricCard
              title="Per doctor-day"
              value={money(summary.rate)}
              detail={`${signedMoney(summary.rateEffect)} from productivity against the ${money(
                rates.mth,
              )} budget rate`}
              tone={summary.rateEffect >= 0 ? "good" : "danger"}
            />
            <MetricCard
              title="Days vs staff goal"
              value={`${signedDays(summary.staff.daysDifference)} days`}
              detail={`${signedMoney(summary.staff.daysEffect)} · ${summary.equivalentDays.toFixed(
                1,
              )} worked against ${summary.staff.impliedDays.toFixed(1)} budgeted`}
              tone={summary.staff.daysEffect >= 0 ? "good" : "danger"}
            />
            <MetricCard
              title="Days vs master budget"
              value={
                summary.master
                  ? `${signedDays(summary.master.daysDifference)} days`
                  : "Not entered"
              }
              detail={
                summary.master
                  ? `${signedMoney(summary.master.daysEffect)} · ${summary.master.impliedDays.toFixed(
                      1,
                    )} budgeted`
                  : "Add master goals in Setup"
              }
              tone={
                !summary.master
                  ? "neutral"
                  : summary.master.daysEffect >= 0
                    ? "good"
                    : "danger"
              }
            />
            <MetricCard
              title="Extra days master assumes"
              value={
                extraDaysMasterAssumes !== undefined
                  ? `${extraDaysMasterAssumes.toFixed(0)} this year`
                  : "-"
              }
              detail={
                extraDaysMasterAssumes !== undefined
                  ? `${signedDays(
                      summary.staff.daysDifference,
                    )} so far beyond the staff goal's days`
                  : "Needs master goals for the year"
              }
            />
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead className="bg-background text-left text-xs uppercase tracking-[0.08em] text-muted">
                <tr>
                  <th className="px-4 py-3 font-semibold">Month</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Doctor-days
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Per doctor-day
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Productivity
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Days vs staff
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Days vs master
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.month} className="border-t border-line">
                    <td className="px-4 py-3 font-medium text-ink">
                      {row.label}
                      {row.isForecast ? (
                        <span className="ml-2 text-xs font-normal text-muted">
                          forecast
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink">
                      {row.equivalentDays.toFixed(1)}
                      <span className="block text-xs text-muted">
                        {row.doctorDays.mth} Mon-Thu + {row.doctorDays.friday}{" "}
                        Fri
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-ink">
                      {money(row.rate)}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-mono ${toneClass(
                        row.rateEffect,
                      )}`}
                    >
                      {signedMoney(row.rateEffect)}
                    </td>
                    <DaysCell side={row.staff} />
                    <DaysCell side={row.master} />
                  </tr>
                ))}
                <tr className="border-t-2 border-line font-semibold">
                  <td className="px-4 py-3 text-ink">Total</td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {summary.equivalentDays.toFixed(1)}
                    <span className="block text-xs font-normal text-muted">
                      {summary.doctorDays.mth} Mon-Thu +{" "}
                      {summary.doctorDays.friday} Fri
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-ink">
                    {money(summary.rate)}
                  </td>
                  <td
                    className={`px-4 py-3 text-right font-mono ${toneClass(
                      summary.rateEffect,
                    )}`}
                  >
                    {signedMoney(summary.rateEffect)}
                  </td>
                  <DaysCell side={summary.staff} />
                  <DaysCell side={summary.master} />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-3xl text-xs text-muted">
            Productivity plus days equals the gap to each budget. Doctor-days
            are in Monday-Thursday equivalents: a Friday counts as{" "}
            {fridayWeight.toFixed(2)} of a day, the ratio of the two budget
            rates. Months with no doctor-days on record are left out.
            {summary.master && summary.master.months < summary.months
              ? ` The master total covers the ${summary.master.months} of ${summary.months} months with a master goal.`
              : ""}
          </p>
        </>
      ) : (
        <p className="mt-4 text-sm text-muted">
          No months in {year} have both production and doctor-days on record
          yet.
        </p>
      )}
    </section>
  );
}
