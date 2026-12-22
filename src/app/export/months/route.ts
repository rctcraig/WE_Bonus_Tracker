import { getCurrentProfile } from "@/lib/auth";
import {
  getMonthPlanFromData,
  summarizeMonth,
} from "@/lib/bonus-calculations";
import { toCsv } from "@/lib/csv";
import { getPracticeData } from "@/lib/data";
import { pctOf } from "@/lib/master-budget";
import { canViewMasterGoal } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function GET() {
  const profile = await getCurrentProfile();

  if (!profile) {
    return new Response("Sign in to download exports.", { status: 401 });
  }

  // Any signed-in user can download this file, so the master goal columns are
  // added only for roles allowed to see S1P's board budget.
  const includeMaster = canViewMasterGoal(profile.role);
  const data = await getPracticeData({ includeMasterGoals: includeMaster });
  const csv = toCsv(
    [
      "month",
      "staff_goal",
      "actual",
      "pct_of_goal",
      "variance",
      "entered_days_total",
      "historical_adjusted_actual",
      "official_s1p_actual",
      "closed",
      "profitability_status",
      "close_note",
      ...(includeMaster ? ["master_goal", "pct_of_master_goal"] : []),
    ],
    data.monthlyGoals.map((goal) => {
      const entries = data.productionEntries.filter((entry) =>
        entry.date.startsWith(goal.month),
      );
      const summary = summarizeMonth(
        goal,
        getMonthPlanFromData(data.monthPlans, goal.month),
        entries,
      );

      return [
        goal.month,
        goal.staffGoal,
        summary.actual,
        Number(summary.pctOfGoal.toFixed(2)),
        summary.varianceToGoal,
        entries.length > 0 ? summary.entryTotal : null,
        goal.historicalAdjustedActual,
        goal.officialS1PActual,
        goal.closed,
        goal.profitabilityStatus,
        goal.closeNote,
        ...(includeMaster
          ? [
              goal.masterGoal ?? null,
              typeof goal.masterGoal === "number"
                ? Number(pctOf(summary.actual, goal.masterGoal).toFixed(2))
                : null,
            ]
          : []),
      ];
    }),
  );

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="we-monthly-history.csv"',
    },
  });
}
